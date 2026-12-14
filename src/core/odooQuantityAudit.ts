import { odooAvailableFields, odooSearchRead, odooSearchReadAll, postOdooPurchaseOrderNote } from './odooClient';
import {
  areBoardsStrictlyCompatible,
  classifyOdooProduct,
  decomposeBoardName,
  normalizeOdooText,
  OdooProductLite,
  parseEdgingAttributes,
  stripCuttingPrefix,
} from './odooProductClassifier';
import { OdooAddonSettings, OdooJobLink } from './types';

type Relation = [number, string] | false;
type MaterialKind = 'board' | 'edging';

export interface QuantityRequirement {
  kind: MaterialKind;
  name: string;
  quantity: number;
  productId?: number;
  thicknessMm?: number;
  widthMm?: number;
  /** Wastage % of the last layout for this board material (must be > 50% for the 1-sheet offcut exception). */
  lastLayoutWastePercent?: number;
}

export interface QuantityAuditRow extends QuantityRequirement {
  ordered: number | null;
  difference: number | null;
  result: 'pass' | 'short' | 'excess' | 'unverified';
  offcutException?: boolean;
  source?: string;
  issue?: string;
}

export interface QuantityAuditResult {
  orderName: string;
  orderState?: string;
  purchaseOrders: string[];
  rows: QuantityAuditRow[];
  purchaseOrderNotes: Array<{ order: string; status: 'posted' | 'existing' | 'failed'; error?: string }>;
}

async function recordPurchaseOrderNotes(
  cfg: OdooAddonSettings, salesOrderName: string, orders: PurchaseOrder[], boards: QuantityAuditRow[]
): Promise<QuantityAuditResult['purchaseOrderNotes']> {
  if (!boards.length || boards.some((row) => row.ordered === null)) return [];
  const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const normalizedBody = (body: string) => body.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const format = (number: number) => number.toLocaleString('en', { maximumFractionDigits: 6, useGrouping: false });
  const summary = boards.map((row) => {
    const result = row.offcutException
      ? 'Match (1-sheet offcut exception)'
      : row.result === 'pass'
        ? 'Match'
        : row.result === 'short'
          ? 'Shortage'
          : 'Excess';
    const adjustment = row.offcutException
      ? ` (1-sheet offcut allowed — last layout ${(row.lastLayoutWastePercent ?? 0).toFixed(1)}% wastage)`
      : row.difference
        ? ` (${result.toLowerCase()} of ${format(Math.abs(row.difference))} sheets)`
        : '';
    return `<li>${escapeHtml(row.name)}: ${format(row.quantity)} sheets required, ${format(row.ordered ?? 0)} sheets ordered${adjustment}.</li>`;
  }).join('');
  const matched = boards.every((row) => row.result === 'pass');
  const title = matched ? 'Procurement Match Confirmed' : 'Job Summary Procurement Mismatch Alert';
  const subject = `From MaxCut | Board quantity audit | ${salesOrderName}`;
  const names = orders.map((po) => po.name).join(', ');
  const notes: QuantityAuditResult['purchaseOrderNotes'] = [];
  for (const po of orders) {
    // The Reconciler excludes this PO series from procurement audit notes.
    if (po.name.startsWith('VA/')) continue;
    const body = `<p><strong>${title}</strong></p>` +
      `<p>Purchase Order <strong>${escapeHtml(po.name)}</strong> · Job Summary for Sales Order <strong>${escapeHtml(salesOrderName)}</strong>.</p>` +
      `<p>Board quantities are the combined totals from linked confirmed POs: ${escapeHtml(names)}.</p>` +
      `<ul>${summary}</ul>` +
      (matched ? '' : '<p>Please provide written clarification or correct the quantities before approving or releasing the Purchase Order.</p>') +
      '<p><em>From MaxCut</em></p>';
    try {
      const [latest] = await odooSearchRead<{ body: string }>(cfg, 'mail.message', [
        ['model', '=', 'purchase.order'], ['res_id', '=', po.id], ['subject', '=', subject],
      ], ['body'], 1, 'id desc');
      if (latest && normalizedBody(latest.body) === normalizedBody(body)) {
        notes.push({ order: po.name, status: 'existing' });
      } else {
        await postOdooPurchaseOrderNote(cfg, po.id, subject, body);
        notes.push({ order: po.name, status: 'posted' });
      }
    } catch (error) {
      notes.push({ order: po.name, status: 'failed', error: error instanceof Error ? error.message : String(error) });
    }
  }
  return notes;
}

interface OrderLine {
  id: number;
  product_id: Relation;
  display_type: string | false;
  product_qty?: number;
  product_uom_qty?: number;
  uom_id?: Relation;
  product_uom_id?: Relation;
  product_uom?: Relation;
}

interface Unit {
  id: number;
  name: string;
  relative_factor?: number;
  relative_uom_id?: Relation;
}

interface PurchaseOrder {
  id: number;
  name: string;
  origin: string | false;
}

function containsReference(origin: string | false, reference: string): boolean {
  if (!origin) return false;
  const escaped = reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\w/-])${escaped}($|[^\\w/-])`, 'i').test(origin);
}

async function findPurchaseOrders(cfg: OdooAddonSettings, order: { id: number; name: string; company_id: Relation }) {
  const companyDomain = order.company_id ? [['company_id', '=', order.company_id[0]]] : [];
  let manufacturingOrders: string[] = [];
  try {
    const model = 'mrp.production';
    const fields = await odooAvailableFields(cfg, model, ['sale_line_id']);
    const hasSaleLine = fields.has('sale_line_id');
    const source = ['origin', 'ilike', order.name];
    const records = await odooSearchReadAll<{ name: string; origin: string | false; sale_line_id?: Relation }>(
      cfg, model,
      [...companyDomain, ...(hasSaleLine ? ['|', source, ['sale_line_id.order_id', '=', order.id]] : [source])],
      ['name', 'origin', ...(hasSaleLine ? ['sale_line_id'] : [])]
    );
    // The server-side substring search only supplies candidates. Fetch linked
    // sale line IDs to distinguish references such as S02182 and S021820.
    const links = records.flatMap((row) => row.sale_line_id ? [row.sale_line_id[0]] : []);
    const linkedLines = links.length ? await odooSearchReadAll<{ id: number }>(
      cfg, 'sale.order.line', [['id', 'in', links], ['order_id', '=', order.id]], ['id']
    ) : [];
    const linkedIds = new Set(linkedLines.map((row) => row.id));
    manufacturingOrders = records.filter((row) => containsReference(row.origin, order.name) ||
      (row.sale_line_id && linkedIds.has(row.sale_line_id[0]))).map((row) => row.name);
  } catch (error) {
    // Databases without Manufacturing only have direct SO references.
    if (!(error instanceof Error) || !/mrp\.production/i.test(error.message) ||
        !/not found|does not exist|unknown model/i.test(error.message)) throw error;
  }
  const references = [...new Set([order.name, ...manufacturingOrders])];
  const orders = new Map<number, PurchaseOrder>();
  for (let start = 0; start < references.length; start += 40) {
    const batch = references.slice(start, start + 40);
    const matches = await odooSearchReadAll<PurchaseOrder>(cfg, 'purchase.order', [
      ['state', 'in', ['purchase', 'done']], ...companyDomain,
      ...Array(batch.length - 1).fill('|'), ...batch.map((ref) => ['origin', 'ilike', ref]),
    ], ['id', 'name', 'origin']);
    for (const po of matches) {
      if (batch.some((ref) => containsReference(po.origin, ref))) orders.set(po.id, po);
    }
  }
  return [...orders.values()];
}

function unitMultiplier(kind: MaterialKind, relation: Relation, units: Map<number, Unit>): number | undefined {
  if (!relation) return undefined;
  let [id, name] = relation;
  let multiplier = 1;
  const visited = new Set<number>();
  while (!visited.has(id)) {
    visited.add(id);
    const unit = units.get(id);
    const label = normalizeOdooText(unit?.name || name).replace(/\.$/, '');
    if (kind === 'board' && /^(units?|sheets?|panels?|pcs?|pieces?)$/.test(label)) return multiplier;
    if (kind === 'edging') {
      if (/^(m|mtrs?|meters?|metres?)$/.test(label)) return multiplier;
      if (/^(cm|centimeters?|centimetres?)$/.test(label)) return multiplier * 0.01;
      if (/^(mm|millimeters?|millimetres?)$/.test(label)) return multiplier * 0.001;
      if (/^(ft|foot|feet)$/.test(label)) return multiplier * 0.3048;
      if (/^(in|inch|inches)$/.test(label)) return multiplier * 0.0254;
    }
    if (!unit?.relative_uom_id || !unit.relative_factor || unit.relative_factor <= 0) break;
    multiplier *= unit.relative_factor;
    [id, name] = unit.relative_uom_id;
  }
  return undefined;
}

function productMatch(
  requirement: QuantityRequirement,
  product: OdooProductLite,
  boardMatchMode: 'physical_board' | 'cutting_service' = 'physical_board'
): number {
  const category = product.categ_id ? product.categ_id[1] : '';
  const role = classifyOdooProduct(product.name, category);
  if (requirement.kind === 'board') {
    if (boardMatchMode === 'cutting_service') {
      if (role !== 'cutting_service') return 0;
      const need = decomposeBoardName(requirement.name);
      const candidate = decomposeBoardName(stripCuttingPrefix(product.name));
      if (need.thicknessMm === null) need.thicknessMm = requirement.thicknessMm ?? null;
      if (!areBoardsStrictlyCompatible(need, candidate)) return 0;
      return candidate.normalized === need.normalized ? 2 : 1;
    }
    if (product.type === 'service' || (role !== 'physical_board' && role !== 'other')) return 0;
    const need = decomposeBoardName(requirement.name);
    const candidate = decomposeBoardName(product.name);
    if (/\b(?:services?|grooving|drilling|hinges?|edging|edge band|cutting)\b/.test(candidate.normalized)) return 0;
    if (need.thicknessMm === null) need.thicknessMm = requirement.thicknessMm ?? null;
    if (!areBoardsStrictlyCompatible(need, candidate)) return 0;
    if (requirement.productId === product.id) return 3;
    if (candidate.normalized === need.normalized) return 2;
    return role === 'physical_board' ? 1 : 0;
  }
  if (role !== 'edging_service') return 0;
  const need = parseEdgingAttributes(requirement.name);
  const candidate = parseEdgingAttributes(product.name);
  const thickness = need.thicknessMm ?? requirement.thicknessMm;
  const width = need.widthMm ?? requirement.widthMm ?? null;
  if (!need.color || need.color !== candidate.color || width !== candidate.widthMm ||
      (thickness !== undefined && candidate.thicknessMm !== null && thickness !== candidate.thicknessMm)) return 0;
  if (requirement.productId === product.id) return 3;
  return thickness !== undefined && thickness === candidate.thicknessMm ? 2 : 1;
}

async function readOrderQuantities(
  cfg: OdooAddonSettings,
  kind: MaterialKind,
  requirements: QuantityRequirement[],
  orderIds: number[],
  lineModel: 'purchase.order.line' | 'sale.order.line' = kind === 'board' ? 'purchase.order.line' : 'sale.order.line',
  sourceLabel?: string,
  allowOffcut = false,
  boardMatchMode: 'physical_board' | 'cutting_service' = 'physical_board'
): Promise<QuantityAuditRow[]> {
  const totals = requirements.map(() => 0);
  const issues = new Map<number, string>();
  const qtyField = lineModel === 'purchase.order.line' ? 'product_qty' : 'product_uom_qty';
  if (orderIds.length) {
    const options = ['uom_id', 'product_uom_id', 'product_uom'];
    const fields = await odooAvailableFields(cfg, lineModel, options);
    const uomField = options.find((field) => fields.has(field));
    if (!uomField) throw new Error('Odoo did not expose the order line units.');
    const lines = await odooSearchReadAll<OrderLine>(cfg, lineModel, [
      ['order_id', 'in', orderIds], ['display_type', '=', false], ['product_id', '!=', false],
    ], ['id', 'product_id', 'display_type', uomField, qtyField]);
    const productIds = [...new Set(lines.flatMap((line) => line.product_id ? [line.product_id[0]] : []))];
    const products = productIds.length ? await odooSearchReadAll<OdooProductLite>(cfg, 'product.product', [
      ['id', 'in', productIds], ['active', 'in', [true, false]],
    ], ['id', 'name', 'type', 'categ_id']) : [];
    const productsById = new Map(products.map((product) => [product.id, product]));
    if (productsById.size !== productIds.length) throw new Error('Some Odoo order products could not be read.');

    const sourceUnits = new Set<number>();
    const matchedLines: Array<{ index: number; unit: Relation; quantity?: number }> = [];
    for (const line of lines) {
      if (line.display_type || !line.product_id) continue;
      const product = productsById.get(line.product_id[0])!;
      const scores = requirements.map((requirement) => productMatch(requirement, product, boardMatchMode));
      const best = Math.max(0, ...scores);
      if (!best) continue;
      const matching = scores.flatMap((score, index) => score === best ? [index] : []);
      if (matching.length > 1) {
        for (const index of matching) issues.set(index, `Ambiguous product match: ${product.name}`);
        continue;
      }
      const unit = line.uom_id || line.product_uom_id || line.product_uom || false;
      if (unit && unitMultiplier(kind, unit, new Map()) === undefined) sourceUnits.add(unit[0]);
      matchedLines.push({
        index: matching[0],
        unit,
        quantity: lineModel === 'purchase.order.line' ? line.product_qty : line.product_uom_qty,
      });
    }

    const units = new Map<number, Unit>();
    if (sourceUnits.size) {
      const available = await odooAvailableFields(cfg, 'uom.uom', ['relative_uom_id', 'relative_factor']);
      if (available.size === 2) {
        let ids = [...sourceUnits];
        while (ids.length) {
          const rows = await odooSearchReadAll<Unit>(cfg, 'uom.uom', [
            ['id', 'in', ids], ['active', 'in', [true, false]],
          ], ['id', 'name', 'relative_uom_id', 'relative_factor']);
          for (const unit of rows) units.set(unit.id, unit);
          ids = [...new Set(rows.flatMap((unit) => unit.relative_uom_id && !units.has(unit.relative_uom_id[0])
            ? [unit.relative_uom_id[0]] : []))];
        }
      }
    }
    for (const { index, unit, quantity } of matchedLines) {
      const multiplier = unitMultiplier(kind, unit, units);
      if (multiplier === undefined || quantity === undefined || !Number.isFinite(quantity)) {
        issues.set(index, `Cannot verify quantity in ${unit ? unit[1] : 'an unspecified unit'}.`);
      } else {
        totals[index] += quantity * multiplier;
      }
    }
  }

  return requirements.map((requirement, index) => {
    const issue = issues.get(index);
    if (issue) return { ...requirement, ordered: null, difference: null, result: 'unverified', source: sourceLabel, issue };
    const ordered = totals[index];
    const delta = ordered - requirement.quantity;
    const difference = Math.abs(delta) < 1e-9 ? 0 : delta;
    // 1-Sheet Offcut Exception: allowed ONLY when allowOffcut is active, requiredSheets >= 2,
    // ordered == requiredSheets - 1, no substrate mismatch, AND last layout wastage > 50%.
    const qualifiesForOffcut =
      allowOffcut &&
      kind === 'board' &&
      requirement.quantity >= 2 &&
      Math.abs(difference - -1) < 1e-9 &&
      (requirement.lastLayoutWastePercent ?? 0) > 50;
    const result = qualifiesForOffcut
      ? 'pass'
      : difference < 0
        ? 'short'
        : kind === 'board' && difference > 0
          ? 'excess'
          : 'pass';
    return {
      ...requirement,
      ordered,
      difference,
      result,
      ...(qualifiesForOffcut ? { offcutException: true } : {}),
      source: sourceLabel,
    };
  });
}

async function salesOrderHasBoardsCategoryLines(cfg: OdooAddonSettings, orderId: number): Promise<boolean> {
  const lines = await odooSearchReadAll<{ id: number; product_id: Relation; display_type: string | false }>(
    cfg, 'sale.order.line',
    [['order_id', '=', orderId], ['display_type', '=', false], ['product_id', '!=', false]],
    ['id', 'product_id', 'display_type']
  );
  const productIds = [...new Set(lines.flatMap((line) => line.product_id ? [line.product_id[0]] : []))];
  if (!productIds.length) return false;
  const products = await odooSearchReadAll<OdooProductLite>(
    cfg, 'product.product',
    [['id', 'in', productIds], ['active', 'in', [true, false]]],
    ['id', 'name', 'type', 'categ_id']
  );
  return products.some((product) => {
    if (product.type === 'service') return false;
    const category = product.categ_id ? product.categ_id[1] : '';
    return classifyOdooProduct(product.name, category) === 'physical_board';
  });
}

export interface OdooPrintGuardResult {
  orderName: string;
  orderState: string;
  isConfirmed: boolean;
  hasPurchaseOrder: boolean;
}

const PRINT_GUARD_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const printGuardCache = new Map<string, { result: OdooPrintGuardResult; expiresAt: number }>();
const printGuardInFlight = new Map<string, Promise<OdooPrintGuardResult>>();

function printGuardCacheKey(cfg: OdooAddonSettings, link: OdooJobLink): string {
  return `${cfg.serverUrl}|${cfg.database}|${link.orderId}|${link.orderName}`;
}

export function getCachedOdooPrintGuard(
  cfg: OdooAddonSettings,
  link: OdooJobLink
): OdooPrintGuardResult | null {
  const entry = printGuardCache.get(printGuardCacheKey(cfg, link));
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry.result;
}

export function prefetchOdooPrintGuard(cfg: OdooAddonSettings, link: OdooJobLink): void {
  if (getCachedOdooPrintGuard(cfg, link)) return;
  void checkOdooOrderPrintGuard(cfg, link).catch(() => {});
}

/**
 * Fast, cached live check before printing Job Layout or Labels on an Odoo-linked job:
 * - Queries sale.order + direct purchase.order in parallel (1 round-trip fast path)
 * - Caches result for 2 minutes and deduplicates in-flight prefetches so clicking Print is instant.
 */
export async function checkOdooOrderPrintGuard(
  cfg: OdooAddonSettings,
  link: OdooJobLink,
  forceRefresh = false
): Promise<OdooPrintGuardResult> {
  const key = printGuardCacheKey(cfg, link);
  if (!forceRefresh) {
    const cached = getCachedOdooPrintGuard(cfg, link);
    if (cached) return cached;
    const running = printGuardInFlight.get(key);
    if (running) return running;
  }

  const task = (async (): Promise<OdooPrintGuardResult> => {
    // Fast path: fetch sale.order and direct confirmed POs referencing orderName in parallel (1 round-trip!)
    const [orders, directPos] = await Promise.all([
      odooSearchRead<{ id: number; name: string; state?: string; company_id: Relation }>(
        cfg,
        'sale.order',
        [['id', '=', link.orderId]],
        ['id', 'name', 'state', 'company_id'],
        1
      ),
      odooSearchRead<PurchaseOrder>(
        cfg,
        'purchase.order',
        [['state', 'in', ['purchase', 'done']], ['origin', 'ilike', link.orderName]],
        ['id', 'name', 'origin'],
        10
      ).catch(() => [] as PurchaseOrder[]),
    ]);

    const order = orders[0];
    if (!order) {
      const fallbackState = link.orderState || 'draft';
      return {
        orderName: link.orderName,
        orderState: fallbackState,
        isConfirmed: fallbackState === 'sale' || fallbackState === 'done',
        hasPurchaseOrder: false,
      };
    }

    const state = order.state || 'draft';
    const isConfirmed = state === 'sale' || state === 'done';
    if (!isConfirmed) {
      return {
        orderName: order.name,
        orderState: state,
        isConfirmed: false,
        hasPurchaseOrder: false,
      };
    }

    // Check if any direct PO matches the exact SO reference (avoids MO lookups completely!)
    if (directPos.some((po) => containsReference(po.origin, order.name))) {
      return {
        orderName: order.name,
        orderState: state,
        isConfirmed: true,
        hasPurchaseOrder: true,
      };
    }

    // Fallback: check POs linked indirectly via Manufacturing Orders
    const purchaseOrders = await findPurchaseOrders(cfg, order);
    return {
      orderName: order.name,
      orderState: state,
      isConfirmed: true,
      hasPurchaseOrder: purchaseOrders.length > 0,
    };
  })();

  printGuardInFlight.set(key, task);
  try {
    const result = await task;
    printGuardCache.set(key, { result, expiresAt: Date.now() + PRINT_GUARD_CACHE_TTL_MS });
    return result;
  } finally {
    printGuardInFlight.delete(key);
  }
}

export async function auditOdooQuantities(
  cfg: OdooAddonSettings,
  link: OdooJobLink,
  requirements: QuantityRequirement[],
  options?: { allowOffcut?: boolean }
): Promise<QuantityAuditResult> {
  const allowOffcut = Boolean(options?.allowOffcut);
  const [order] = await odooSearchReadAll<{ id: number; name: string; state?: string; company_id: Relation }>(
    cfg, 'sale.order', [['id', '=', link.orderId]], ['id', 'name', 'state', 'company_id']
  );
  if (!order || order.name !== link.orderName) throw new Error('The linked Sales Order could not be verified. Link it again.');
  const isConfirmed = order.state === 'sale' || order.state === 'done';
  const boardRequirements = requirements.filter((row) => row.kind === 'board');
  const edgingRequirements = requirements.filter((row) => row.kind === 'edging');
  let purchaseOrders: PurchaseOrder[] = [];
  let checkedPurchaseOrders = false;
  const boardAudit = async (): Promise<QuantityAuditRow[]> => {
    if (!boardRequirements.length) return [];
    const hasBoardsOnSo = await salesOrderHasBoardsCategoryLines(cfg, order.id);
    // If the Sales Order is still a draft/sent quotation, do NOT check Purchase Orders —
    // verify against draft SO board lines (or Cutting Services if no Boards lines exist).
    if (!isConfirmed) {
      return readOrderQuantities(
        cfg,
        'board',
        boardRequirements,
        [order.id],
        'sale.order.line',
        hasBoardsOnSo ? 'Sales order (draft)' : 'Sales order (draft cutting)',
        false,
        hasBoardsOnSo ? 'physical_board' : 'cutting_service'
      );
    }
    // When confirmed, only check Purchase Orders if the Sales Order lines contain
    // physical boards from the Boards category (Goods / Boards).
    // If there are no Boards lines on the SO, no PO is expected — check Cutting Services on the SO instead.
    if (!hasBoardsOnSo) {
      return readOrderQuantities(
        cfg,
        'board',
        boardRequirements,
        [order.id],
        'sale.order.line',
        'Sales order (cutting)',
        false,
        'cutting_service'
      );
    }
    checkedPurchaseOrders = true;
    purchaseOrders = await findPurchaseOrders(cfg, order);
    return readOrderQuantities(
      cfg, 'board', boardRequirements, purchaseOrders.map((po) => po.id), 'purchase.order.line', 'Purchase orders', allowOffcut, 'physical_board'
    );
  };
  const [boards, edging] = await Promise.allSettled([
    boardAudit(),
    edgingRequirements.length
      ? readOrderQuantities(cfg, 'edging', edgingRequirements, [order.id], 'sale.order.line', 'Sales order')
      : [],
  ]);
  const rowsFor = (result: PromiseSettledResult<QuantityAuditRow[]>, items: QuantityRequirement[]): QuantityAuditRow[] => {
    if (result.status === 'fulfilled') return result.value;
    const issue = result.reason instanceof Error ? result.reason.message : String(result.reason);
    return items.map((item) => ({ ...item, ordered: null, difference: null, result: 'unverified', issue }));
  };
  const boardRows = rowsFor(boards, boardRequirements);
  const purchaseOrderNotes = checkedPurchaseOrders && order.company_id && order.company_id[0] !== 3
    ? await recordPurchaseOrderNotes(cfg, order.name, purchaseOrders, boardRows)
    : [];
  return {
    orderName: order.name,
    orderState: order.state,
    purchaseOrders: purchaseOrders.map((po) => po.name),
    rows: [...boardRows, ...rowsFor(edging, edgingRequirements)],
    purchaseOrderNotes,
  };
}
