import type { OdooOrderLinePayload, OdooPdfAttachment, OdooSaleOrderRecord } from './odooClient';
import { createOdooQuotation, ensureOdooBoardProduct, ensureOdooCustomer, postOdooJobSummary } from './odooClient';
import type { OdooProductLite } from './odooProductClassifier';
import type { CustomerRecord, OdooAddonSettings, SheetMaterial } from './types';

const QUEUE_STORAGE_KEY = 'maxcut_odoo_offline_queue_v1';
const PRODUCTS_CACHE_KEY = 'maxcut_odoo_products_cache_v1';

export type QueuedOdooAction =
  | {
      id: string;
      kind: 'create_draft_quotation';
      createdAt: string;
      jobLabel: string;
      partnerId: number;
      partnerName: string;
      clientOrderRef?: string;
      lines: OdooOrderLinePayload[];
      autoSummaryLines?: string[];
      autoSummaryAttachment?: OdooPdfAttachment;
      autoSummaryAttachments?: OdooPdfAttachment[];
      autoSummaryMention?: string;
      lastError?: string;
    }
  | {
      id: string;
      kind: 'send_job_summary';
      createdAt: string;
      jobLabel: string;
      link: { orderId: number; orderName: string };
      summaryLines: string[];
      attachment?: OdooPdfAttachment;
      attachments?: OdooPdfAttachment[];
      mentionUserName?: string;
      lastError?: string;
    }
  | {
      id: string;
      kind: 'create_board_product';
      createdAt: string;
      jobLabel: string;
      materialId: string;
      material: Pick<SheetMaterial, 'name' | 'code' | 'importCode' | 'thickness' | 'costPerSheet' | 'pricePerSheet'>;
      lastError?: string;
    }
  | {
      id: string;
      kind: 'create_customer';
      createdAt: string;
      jobLabel: string;
      customerId: string;
      customer: Pick<
        CustomerRecord,
        'name' | 'email' | 'phone' | 'cell' | 'address' | 'deliveryAddress1' | 'deliveryAddress2' | 'areaName' | 'areaCode' | 'taxRegistrationNo'
      >;
      lastError?: string;
    };

export function isLikelyOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    /failed to fetch|networkerror|network request failed|err_internet_disconnected|err_name_not_resolved|enotfound|etimedout|econnrefused|econnreset|no such host|remote name could not be resolved|unable to connect|socket|timeout|offline/.test(
      msg
    )
  );
}

export function loadOdooOfflineQueue(): QueuedOdooAction[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOdooAction[]) : [];
  } catch {
    return [];
  }
}

export function saveOdooOfflineQueue(items: QueuedOdooAction[]): void {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors.
  }
}

export function enqueueOdooOfflineAction(action: QueuedOdooAction): QueuedOdooAction[] {
  const next = [...loadOdooOfflineQueue(), action];
  saveOdooOfflineQueue(next);
  return next;
}

export function removeOdooOfflineAction(id: string): QueuedOdooAction[] {
  const next = loadOdooOfflineQueue().filter((item) => item.id !== id);
  saveOdooOfflineQueue(next);
  return next;
}

export function loadCachedOdooProducts(): OdooProductLite[] {
  try {
    const raw = localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OdooProductLite[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedOdooProducts(products: OdooProductLite[]): void {
  try {
    localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(products));
  } catch {
    // Ignore storage quota errors.
  }
}

export interface FlushOdooQueueResult {
  remaining: QueuedOdooAction[];
  completedCount: number;
  createdOrders: OdooSaleOrderRecord[];
  syncedBoards: Array<{ materialId: string; productId: number; serviceProductId?: number }>;
  syncedCustomers: Array<{ customerId: string; partnerId: number }>;
  errors: string[];
}

export async function flushOdooOfflineQueue(
  cfg: OdooAddonSettings
): Promise<FlushOdooQueueResult> {
  const queue = loadOdooOfflineQueue();
  if (!queue.length) {
    return { remaining: [], completedCount: 0, createdOrders: [], syncedBoards: [], syncedCustomers: [], errors: [] };
  }

  const remaining: QueuedOdooAction[] = [];
  const createdOrders: OdooSaleOrderRecord[] = [];
  const syncedBoards: Array<{ materialId: string; productId: number; serviceProductId?: number }> = [];
  const syncedCustomers: Array<{ customerId: string; partnerId: number }> = [];
  const errors: string[] = [];
  let completedCount = 0;

  for (const item of queue) {
    try {
      if (item.kind === 'create_draft_quotation') {
        const so = await createOdooQuotation(cfg, {
          partnerId: item.partnerId,
          clientOrderRef: item.clientOrderRef,
          lines: item.lines,
        });
        if (item.autoSummaryLines?.length || item.autoSummaryAttachments?.length || item.autoSummaryAttachment) {
          try {
            const safeOrderName = so.name.replace(/[^\w.-]+/g, '_');
            const rawAtts = item.autoSummaryAttachments?.length
              ? item.autoSummaryAttachments
              : item.autoSummaryAttachment
                ? [item.autoSummaryAttachment]
                : [];
            const renamedAtts = rawAtts.map((att) => ({
              ...att,
              filename: att.filename.startsWith('Job Layout')
                ? `Job Layout - ${safeOrderName}.pdf`
                : `Job Summary - ${safeOrderName}.pdf`,
            }));
            await postOdooJobSummary(
              cfg,
              { orderId: so.id, orderName: so.name },
              item.autoSummaryLines ?? [],
              renamedAtts,
              { mentionUserName: item.autoSummaryMention, replaceLastLog: true }
            );
          } catch {
            // Keep the created quotation even if chatter summary needs a manual retry.
          }
        }
        createdOrders.push(so);
        completedCount++;
      } else if (item.kind === 'send_job_summary') {
        const atts = item.attachments?.length ? item.attachments : item.attachment;
        await postOdooJobSummary(cfg, item.link, item.summaryLines, atts, {
          mentionUserName: item.mentionUserName,
          replaceLastLog: true,
        });
        completedCount++;
      } else if (item.kind === 'create_board_product') {
        const res = await ensureOdooBoardProduct(cfg, item.material);
        syncedBoards.push({
          materialId: item.materialId,
          productId: res.product.id,
          serviceProductId: res.serviceProduct?.id,
        });
        completedCount++;
      } else if (item.kind === 'create_customer') {
        const res = await ensureOdooCustomer(cfg, item.customer);
        syncedCustomers.push({
          customerId: item.customerId,
          partnerId: res.partnerId,
        });
        completedCount++;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${item.jobLabel}: ${msg}`);
      remaining.push({ ...item, lastError: msg });
    }
  }

  saveOdooOfflineQueue(remaining);
  return { remaining, completedCount, createdOrders, syncedBoards, syncedCustomers, errors };
}
