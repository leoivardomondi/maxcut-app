import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
  Unlink,
  WifiOff,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { computeJobCosting } from '../core/costingEngine';
import { formatCurrency } from '../core/currency';
import { formatDimension } from '../core/units';
import { auditOdooQuantities, QuantityAuditResult, QuantityRequirement } from '../core/odooQuantityAudit';
import {
  createOdooQuotation,
  fetchOdooProducts,
  fetchOdooOrderLinkDetails,
  OdooOrderLinePayload,
  OdooQuotationCustomer,
  OdooSaleOrderRecord,
  postOdooJobSummary,
  searchOdooQuotationCustomers,
  searchOdooSaleOrders,
} from '../core/odooClient';
import {
  formatOdooAutoSaveJobName,
  matchBoardToOdooCuttingService,
  matchBoardToOdooPhysicalBoard,
  matchEdgingToOdooService,
  matchOdooServiceByName,
  normalizeOdooText,
  OdooProductLite,
} from '../core/odooProductClassifier';
import { DEFAULT_ODOO_ADDON_SETTINGS } from '../core/odooProfile';
import { buildJobSummaryPdfBase64 } from '../core/jobSummaryPdf';
import { buildJobLayoutPdfBase64 } from '../core/jobLayoutPdf';
import {
  enqueueOdooOfflineAction,
  flushOdooOfflineQueue,
  isLikelyOfflineError,
  loadCachedOdooProducts,
  loadOdooOfflineQueue,
  removeOdooOfflineAction,
  saveCachedOdooProducts,
  type QueuedOdooAction,
} from '../core/odooOfflineQueue';
import { OdooDialog } from './OdooDialog';

interface SendToOdooModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenOdooSettings: () => void;
  onAutoSaveNamedJob?: (suggestedName: string) => void;
}

interface PreviewLine {
  key: string;
  selected: boolean;
  category: 'Panels' | 'Board' | 'Cutting' | 'Edging' | 'Grooving' | 'Hardware' | 'Labour';
  section?: 'BOARDS' | 'CUTTING+EDGING+GROOVING';
  maxcutLabel: string;
  qty: number;
  uomLabel: string;
  unitPrice: number;
  matchedProduct: OdooProductLite | null;
}

function formatOdooListDate(raw?: string): string {
  if (!raw) return '';
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function getOdooStatusBadge(so: OdooSaleOrderRecord): { label: string; className: string } {
  if (so.locked) return { label: 'Locked', className: 'bg-[#6c757d] text-white' };
  switch (so.state) {
    case 'draft':
      return { label: 'Quotation', className: 'bg-[#17a2b8] text-white' };
    case 'sent':
      return { label: 'Quotation Sent', className: 'bg-[#0d6efd] text-white' };
    case 'sale':
    case 'done':
      return { label: 'Sales Order', className: 'bg-[#28a745] text-white' };
    case 'cancel':
      return { label: 'Cancelled', className: 'bg-[#6c757d] text-white' };
    default:
      return { label: so.state || 'Draft', className: 'bg-[#6c757d] text-white' };
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_COLORS = ['#714B67', '#017E84', '#2E7D32', '#C62828', '#1565C0', '#AD1457', '#EF6C00'];
function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export const SendToOdooModal: React.FC<SendToOdooModalProps> = ({
  isOpen,
  onClose,
  onOpenOdooSettings,
  onAutoSaveNamedJob,
}) => {
  const {
    panels,
    edgingItems,
    hardware,
    labour,
    groups,
    materials,
    setMaterials,
    edgingMaterials,
    customers,
    setCustomers,
    jobDetails,
    setJobDetails,
    settings,
    setSettings,
    unit,
    optimizationResult,
    isOptimizationStale,
    isOptimizing,
  } = useProjectStore();

  const cfg = useMemo(() => ({ ...DEFAULT_ODOO_ADDON_SETTINGS, ...settings.odooAddon }), [settings.odooAddon]);
  const linkedOrder = jobDetails.odooLink;
  const configured = Boolean(cfg.enabled && cfg.serverUrl && cfg.apiKey);
  const jobCustomer = jobDetails.customerName?.trim() || jobDetails.contactPerson?.trim() || '';

  const [orderSearch, setOrderSearch] = useState('');
  const [orders, setOrders] = useState<OdooSaleOrderRecord[]>([]);
  const [odooProducts, setOdooProducts] = useState<OdooProductLite[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [searchingOrders, setSearchingOrders] = useState(false);
  const orderRequest = useRef(0);
  const writeInFlight = useRef(false);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [catalogError, setCatalogError] = useState<string>();
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [selectedPartnerName, setSelectedPartnerName] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<OdooQuotationCustomer[]>([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [highlightedCustomerIdx, setHighlightedCustomerIdx] = useState(0);
  const [customerError, setCustomerError] = useState<string>();
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const customerRequest = useRef(0);
  const customerBoxRef = useRef<HTMLDivElement>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [offlineQueue, setOfflineQueue] = useState<QueuedOdooAction[]>(() => loadOdooOfflineQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncQueueRef = useRef<() => Promise<void>>(async () => {});
  const [deselectedKeys, setDeselectedKeys] = useState<Record<string, boolean>>({});
  const [quantityAudit, setQuantityAudit] = useState<{ key: string; result?: QuantityAuditResult; error?: string } | null>(null);
  const [checkingQuantities, setCheckingQuantities] = useState(false);
  const [allowOffcutException, setAllowOffcutException] = useState(true);

  const costing = useMemo(
    () =>
      computeJobCosting({
        panels,
        edgingItems,
        hardware,
        labour,
        groups,
        materials,
        edgingMaterials,
        jobDetails,
        settings,
        optimizationResult,
      }),
    [
      panels,
      edgingItems,
      hardware,
      labour,
      groups,
      materials,
      edgingMaterials,
      jobDetails,
      settings,
      optimizationResult,
    ]
  );

  const quantityRequirements = useMemo(() => {
    const requirements = new Map<string, QuantityRequirement>();
    const add = (item: QuantityRequirement) => {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) return;
      const key = JSON.stringify([item.kind, normalizeOdooText(item.name), item.productId, item.thicknessMm, item.widthMm]);
      const existing = requirements.get(key);
      if (existing) existing.quantity += item.quantity;
      else requirements.set(key, item);
    };
    const toMillimetres = (inches?: number) => inches ? Number((inches * 25.4).toFixed(4)) : undefined;
    for (const stat of costing.materialUtilization) {
      const material = materials.find((item) => item.id === stat.materialId);
      const matSheets = optimizationResult.sheets.filter((s) => s.materialId === stat.materialId);
      const lastSheet = matSheets.length > 0 ? matSheets[matSheets.length - 1] : undefined;
      const lastLayoutWastePercent =
        lastSheet && lastSheet.totalSheetAreaSqIn > 0
          ? Number(Math.max(0, 100 - (lastSheet.usedAreaSqIn / lastSheet.totalSheetAreaSqIn) * 100).toFixed(2))
          : 0;
      add({
        kind: 'board', name: stat.materialName, quantity: stat.physicalSheets,
        productId: material?.odooProductId, thicknessMm: toMillimetres(material?.thickness),
        lastLayoutWastePercent,
      });
    }
    for (const stat of Object.values(optimizationResult.edgingTotalsByMaterial)) {
      const material = edgingMaterials.find((item) => item.id === stat.edgingId);
      const width = toMillimetres(material?.width);
      add({
        kind: 'edging', name: stat.name, quantity: (stat.withWastageFeet || stat.rawFeet) * 0.3048,
        productId: material?.odooServiceProductId,
        thicknessMm: toMillimetres(material?.displayThickness || material?.thickness),
        widthMm: width === 22 ? undefined : width,
      });
    }
    return [...requirements.values()];
  }, [costing.materialUtilization, materials, edgingMaterials, optimizationResult.edgingTotalsByMaterial, optimizationResult.sheets]);

  // Track browser online/offline state and auto-flush queued Odoo actions when internet returns
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Close customer type-ahead dropdown on outside click
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (customerBoxRef.current && !customerBoxRef.current.contains(e.target as Node)) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  // Local imported Odoo contacts matching the current search text (instant, works offline too)
  const localCustomerMatches = useMemo<OdooQuotationCustomer[]>(() => {
    const q = customerSearch.trim().toLowerCase();
    const synced = customers
      .filter((c) => typeof c.odooPartnerId === 'number' && c.odooPartnerId > 0)
      .map((c) => ({ id: c.odooPartnerId!, name: c.name }));
    if (!q) return synced.slice(0, 15);
    return synced.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 20);
  }, [customers, customerSearch]);

  // Combined deduplicated type-ahead suggestions (local instant + remote live Odoo)
  const combinedCustomerSuggestions = useMemo<OdooQuotationCustomer[]>(() => {
    const map = new Map<number, OdooQuotationCustomer>();
    for (const c of localCustomerMatches) map.set(c.id, c);
    for (const c of customerResults) map.set(c.id, c);
    return [...map.values()];
  }, [localCustomerMatches, customerResults]);

  useEffect(() => {
    setCustomerSearch(jobCustomer);
    setCustomerResults([]);
    setCustomerError(undefined);
    setCustomerDropdownOpen(false);
    const exactLocal = customers.find(
      (c) =>
        typeof c.odooPartnerId === 'number' &&
        c.odooPartnerId > 0 &&
        c.name.trim().toLowerCase() === jobCustomer.trim().toLowerCase()
    );
    setSelectedPartnerId(exactLocal?.odooPartnerId ? String(exactLocal.odooPartnerId) : '');
    setSelectedPartnerName(exactLocal?.name || '');
    setSearchingCustomers(false);
    setOfflineQueue(loadOdooOfflineQueue());
    return () => { customerRequest.current++; };
  }, [isOpen, jobCustomer, customers, cfg.serverUrl, cfg.apiKey, cfg.database, cfg.apiMode, cfg.username]);

  // Live debounced Odoo customer search as the user types
  useEffect(() => {
    if (!isOpen || linkedOrder || !configured || !isOnline) return;
    const q = customerSearch.trim();
    if (q.length < 2) {
      setCustomerResults([]);
      setSearchingCustomers(false);
      return;
    }
    const requestId = ++customerRequest.current;
    const timer = window.setTimeout(() => {
      setSearchingCustomers(true);
      setCustomerError(undefined);
      void searchOdooQuotationCustomers(cfg, q)
        .then((results) => {
          if (customerRequest.current !== requestId) return;
          setCustomerResults(results);
        })
        .catch((error) => {
          if (customerRequest.current !== requestId) return;
          if (!isLikelyOfflineError(error)) {
            setCustomerError(error instanceof Error ? error.message : String(error));
          }
        })
        .finally(() => {
          if (customerRequest.current === requestId) setSearchingCustomers(false);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, linkedOrder, configured, isOnline, cfg, customerSearch]);

  useEffect(() => {
    setCatalogError(undefined);
    const load = isOpen && configured && !linkedOrder;
    const cached = loadCachedOdooProducts();
    if (cached.length) setOdooProducts(cached);
    else setOdooProducts([]);
    setLoadingProducts(Boolean(load && isOnline));
    if (!load || !isOnline) return;
    let active = true;
    void fetchOdooProducts(cfg).then(products => {
      if (!active) return;
      setOdooProducts(products);
      saveCachedOdooProducts(products);
    }).catch(error => {
      if (!active) return;
      if (isLikelyOfflineError(error) && cached.length > 0) {
        setCatalogError('Offline — using cached Odoo product catalog. Actions will be queued until internet returns.');
      } else {
        setCatalogError(error instanceof Error ? error.message : String(error));
      }
    }).finally(() => {
      if (active) setLoadingProducts(false);
    });
    return () => { active = false; };
  }, [isOpen, configured, cfg, linkedOrder, isOnline]);

  useEffect(() => {
    if (!isOpen) return;
    setStatus(null);
    setOrderSearch('');
    setQuantityAudit(null);
    setDeselectedKeys({});
  }, [isOpen, cfg]);

  useEffect(() => {
    setOrders([]);
    setSearchingOrders(false);
    if (!isOpen || !configured || !jobCustomer) return;
    const requestId = ++orderRequest.current;
    setSearchingOrders(true);
    void searchOdooSaleOrders(cfg, jobCustomer, 'customer').then(rows => {
      if (orderRequest.current === requestId) setOrders(rows);
    }).catch(error => {
      if (orderRequest.current === requestId) setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }).finally(() => {
      if (orderRequest.current === requestId) setSearchingOrders(false);
    });
    return () => { orderRequest.current++; };
  }, [isOpen, configured, cfg, jobCustomer]);

  // Build preview order lines in Odoo quotation order:
  // 1. Optimised Panels (top line before any section)
  // 2. Section: BOARDS -> Physical board products
  // 3. Section: CUTTING+EDGING+GROOVING -> Cutting, Edge Banding, Grooving services
  // 4. Hardware & Labour (if any)
  const previewLines = useMemo<PreviewLine[]>(() => {
    const out: PreviewLine[] = [];

    // 1. Optimised Panels (count-only, KES 0 — appears at very top before sections)
    if (cfg.includeOptimisedPanelsLine && costing.totalEnabledPanelCount > 0) {
      const matched = matchOdooServiceByName('Optimised Panels', odooProducts);
      const key = 'optimised-panels';
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Panels',
        maxcutLabel: 'Optimised Panels',
        qty: costing.totalEnabledPanelCount,
        uomLabel: 'Panels',
        unitPrice: 0,
        matchedProduct: matched,
      });
    }

    // 2. BOARDS section -> Physical Board products (qty = physical sheets)
    for (const stat of costing.materialUtilization) {
      if (stat.physicalSheets <= 0) continue;
      const mat = materials.find((m) => m.id === stat.materialId);
      const thicknessMm = mat && mat.thickness > 0 ? Math.round(mat.thickness * 25.4 * 10) / 10 : null;
      const matched =
        (mat?.odooProductId
          ? odooProducts.find((p) => p.id === mat.odooProductId) ?? null
          : null) ?? matchBoardToOdooPhysicalBoard(stat.materialName, thicknessMm, odooProducts);
      const price = matched?.list_price ?? mat?.pricePerSheet ?? 0;
      const key = `board-${stat.materialId}`;
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Board',
        section: 'BOARDS',
        maxcutLabel: stat.materialName,
        qty: stat.physicalSheets,
        uomLabel: 'Sheets',
        unitPrice: price,
        matchedProduct: matched,
      });
    }

    // 3a. CUTTING+EDGING+GROOVING section -> Cutting <Board Name> (qty = physical sheets)
    for (const stat of costing.materialUtilization) {
      if (stat.physicalSheets <= 0) continue;
      const mat = materials.find((m) => m.id === stat.materialId);
      const matched =
        (mat?.odooServiceProductId
          ? odooProducts.find((p) => p.id === mat.odooServiceProductId) ?? null
          : null) ?? matchBoardToOdooCuttingService(stat.materialName, odooProducts);
      const price = matched?.list_price ?? mat?.cuttingPricePerSheet ?? 0;
      const key = `cut-${stat.materialId}`;
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Cutting',
        section: 'CUTTING+EDGING+GROOVING',
        maxcutLabel: `Cutting ${stat.materialName}`,
        qty: stat.physicalSheets,
        uomLabel: 'Sheets',
        unitPrice: price,
        matchedProduct: matched,
      });
    }

    // 3b. CUTTING+EDGING+GROOVING section -> Edge Banding Service <Color> (rounded up to nearest whole metre so never less than required)
    for (const ed of Object.values(optimizationResult.edgingTotalsByMaterial)) {
      const totalFeet = ed.withWastageFeet || ed.rawFeet || 0;
      const rawMeters = Number((totalFeet * 0.3048).toFixed(4));
      const meters = rawMeters > 0 ? Math.ceil(rawMeters) : 0;
      if (meters <= 0) continue;
      const em = edgingMaterials.find((m) => m.id === ed.edgingId);
      const matched =
        (em?.odooServiceProductId
          ? odooProducts.find((p) => p.id === em.odooServiceProductId) ?? null
          : null) ?? matchEdgingToOdooService(ed.name, odooProducts);
      const price = matched?.list_price ?? em?.pricePerMeter ?? 0;
      const key = `edge-${ed.edgingId}`;
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Edging',
        section: 'CUTTING+EDGING+GROOVING',
        maxcutLabel: ed.name,
        qty: meters,
        uomLabel: 'm',
        unitPrice: price,
        matchedProduct: matched,
      });
    }

    // 3c. CUTTING+EDGING+GROOVING section -> Grooving (rounded up to nearest whole metre)
    if (costing.totalGrooveMeters > 0) {
      const svcName = cfg.groovingServiceName || 'Grooving 6mm';
      const matched = matchOdooServiceByName(svcName, odooProducts);
      const key = 'grooving-total';
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Grooving',
        section: 'CUTTING+EDGING+GROOVING',
        maxcutLabel: `${svcName} (${costing.totalGrooveCount} groove${costing.totalGrooveCount === 1 ? '' : 's'})`,
        qty: Math.ceil(Number(costing.totalGrooveMeters.toFixed(4))),
        uomLabel: 'm',
        unitPrice: matched?.list_price ?? cfg.groovingPricePerMeter ?? 0,
        matchedProduct: matched,
      });
    }

    // 4. Hardware & Labour lines
    for (const line of costing.lines) {
      if (line.category !== 'hardware' && line.category !== 'labour') continue;
      const normName = normalizeOdooText(line.name);
      const matched =
        odooProducts.find((p) => normalizeOdooText(p.name) === normName) ?? null;
      const key = `extra-${line.id}`;
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: line.category === 'hardware' ? 'Hardware' : 'Labour',
        maxcutLabel: line.name,
        qty: Number(line.units.toFixed(2)),
        uomLabel: line.unitDescription,
        unitPrice: matched?.list_price ?? line.unitPrice,
        matchedProduct: matched,
      });
    }

    return out;
  }, [
    costing,
    materials,
    edgingMaterials,
    optimizationResult.edgingTotalsByMaterial,
    odooProducts,
    cfg.groovingServiceName,
    cfg.groovingPricePerMeter,
    cfg.includeOptimisedPanelsLine,
    deselectedKeys,
  ]);

  // Auto-flush queued offline actions whenever internet comes back
  useEffect(() => {
    if (!isOnline || !configured) return;
    if (loadOdooOfflineQueue().length > 0) {
      void syncQueueRef.current();
    }
  }, [isOnline, isOpen, configured]);

  if (!isOpen) return null;

  const auditKey = JSON.stringify([cfg.serverUrl, cfg.database, linkedOrder?.orderId, linkedOrder?.orderName, quantityRequirements, allowOffcutException]);
  const audit = !isOptimizationStale && !isOptimizing && quantityAudit?.key === auditKey ? quantityAudit : null;
  const canCheckQuantities = Boolean(linkedOrder && cfg.enabled && cfg.serverUrl && cfg.apiKey &&
    quantityRequirements.length && !isOptimizationStale && !isOptimizing && !optimizationResult.unplacedParts.length);
  const currentOrder = orders.find(order => order.id === linkedOrder?.orderId && order.name === linkedOrder.orderName);
  const blockedOrder = Boolean(currentOrder && currentOrder.state === 'cancel');
  const ready = !isOptimizing && (!panels.length || (!isOptimizationStale && !optimizationResult.unplacedParts.length));
  const chosen = previewLines.filter(line => line.selected);
  const canCreate = !linkedOrder && configured && ready && !loadingProducts && (!catalogError || odooProducts.length > 0) && chosen.length > 0 &&
    chosen.every(line => line.matchedProduct && line.qty > 0);
  const canSendSummary = Boolean(linkedOrder && configured && ready && !blockedOrder &&
    (previewLines.length || costing.totalEnabledPanelCount));

  const handleCheckQuantities = async () => {
    if (!canCheckQuantities || !linkedOrder || checkingQuantities || busy) return;
    setCheckingQuantities(true);
    setQuantityAudit(null);
    try {
      const result = await auditOdooQuantities(cfg, linkedOrder, quantityRequirements, {
        allowOffcut: allowOffcutException,
      });
      setQuantityAudit({ key: auditKey, result });
    } catch (error) {
      setQuantityAudit({ key: auditKey, error: error instanceof Error ? error.message : String(error) });
    } finally {
      setCheckingQuantities(false);
    }
  };

  const applyOrderLink = (so: OdooSaleOrderRecord, invoiceNumber: string | undefined, refresh = false) => {
    const partnerName = Array.isArray(so.partner_id) ? so.partner_id[1] : jobDetails.customerName;
    const partnerId = Array.isArray(so.partner_id) ? so.partner_id[0] : undefined;
    const createdAt = jobDetails.createdAt || new Date().toISOString();
    const autoName = formatOdooAutoSaveJobName(partnerName || 'Customer', createdAt, so.name);
    const rename = !refresh;
    const shouldAutoSave = cfg.autoSaveJobWithOdooName && !refresh;

    setJobDetails(prev => {
      const prior = prev.odooLink?.orderId === so.id && prev.odooLink.orderName === so.name ? prev.odooLink : undefined;
      // Keep a manually entered number on the first link if Odoo has no invoice yet.
      const localInvoice = prev.odooLink && !prior ? '' : prev.invoiceNumber;
      return {
        ...prev,
        createdAt,
        customerName: partnerName || prev.customerName,
        quoteNumber: so.name,
        invoiceNumber: invoiceNumber === '' && !prev.odooLink ? localInvoice : invoiceNumber ?? localInvoice,
        ...(rename ? { jobName: autoName } : {}),
        odooLink: {
          ...prior,
          orderId: so.id,
          orderName: so.name,
          orderState: so.state,
          partnerId,
          partnerName,
          templateName: so.templateName || prior?.templateName,
        },
      };
    });
    if (rename || (partnerName && partnerName !== settings.customerName)) {
      setSettings(s => ({ ...s, ...(rename ? { projectTitle: autoName } : {}), customerName: partnerName || s.customerName }));
    }
    if (shouldAutoSave) onAutoSaveNamedJob?.(autoName);
  };

  const handleUnlinkOrder = () => {
    if (!linkedOrder || busy || checkingQuantities || writeInFlight.current) return;
    const prevName = linkedOrder.orderName;
    setJobDetails((prev) => ({ ...prev, odooLink: undefined }));
    setQuantityAudit(null);
    setStatus({
      ok: true,
      text: `Unlinked ${prevName}. You can now link another order or create a new draft quotation.`,
    });
  };

  const handleLinkOrder = async (link: { orderId: number; orderName: string }, refresh = false) => {
    if (!configured || writeInFlight.current) return;
    if (linkedOrder && !refresh && linkedOrder.orderId !== link.orderId) {
      setStatus({
        ok: false,
        text: `Unlink ${linkedOrder.orderName} before linking another order.`,
      });
      return;
    }
    writeInFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const { order, invoiceNumber } = await fetchOdooOrderLinkDetails(cfg, link);
      setOrders(previous => [order, ...previous.filter(candidate => candidate.id !== order.id)]);
      applyOrderLink(order, invoiceNumber, refresh);
      const invoiceStatus = invoiceNumber === undefined ? ' Invoice number could not be read from Odoo.'
        : invoiceNumber ? ` Invoice: ${invoiceNumber}.` : ' This order has no posted customer invoice.';
      setStatus({ ok: true, text: `${refresh ? 'Refreshed details from' : 'Linked job to'} Odoo ${order.name}.${invoiceStatus}` });
    } catch (error) {
      setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  };

  const handleSearchOrders = async () => {
    if (!configured || busy || !orderSearch.trim()) return;
    const requestId = ++orderRequest.current;
    setSearchingOrders(true);
    setStatus(null);
    try {
      const results = await searchOdooSaleOrders(cfg, orderSearch, 'number');
      if (orderRequest.current === requestId) setOrders(results);
    } catch (error) {
      if (orderRequest.current === requestId) setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      if (orderRequest.current === requestId) setSearchingOrders(false);
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (!configured || syncingQueue || writeInFlight.current || !loadOdooOfflineQueue().length) return;
    setSyncingQueue(true);
    try {
      const res = await flushOdooOfflineQueue(cfg);
      setOfflineQueue(res.remaining);
      if (res.syncedBoards.length > 0) {
        const byMatId = new Map(res.syncedBoards.map((b) => [b.materialId, b]));
        setMaterials((prev) =>
          prev.map((m) => {
            const link = byMatId.get(m.id);
            if (!link) return m;
            return {
              ...m,
              odooProductId: link.productId,
              ...(link.serviceProductId ? { odooServiceProductId: link.serviceProductId } : {}),
            };
          })
        );
      }
      if (res.syncedCustomers.length > 0) {
        const byCustId = new Map(res.syncedCustomers.map((c) => [c.customerId, c.partnerId]));
        setCustomers((prev) =>
          prev.map((c) => (byCustId.has(c.id) ? { ...c, odooPartnerId: byCustId.get(c.id) } : c))
        );
      }
      if (res.createdOrders.length > 0) {
        setOrders((prev) => [...res.createdOrders, ...prev]);
        if (!linkedOrder) {
          applyOrderLink(res.createdOrders[0], '');
        }
      }
      if (res.completedCount > 0) {
        setStatus({
          ok: true,
          text: `Synced ${res.completedCount} queued Odoo action(s)${res.remaining.length ? ` (${res.remaining.length} still pending)` : ''}.`,
        });
      } else if (res.errors.length > 0) {
        setStatus({ ok: false, text: `Could not sync queued actions yet: ${res.errors[0]}` });
      }
    } finally {
      setSyncingQueue(false);
    }
  };
  syncQueueRef.current = handleSyncOfflineQueue;

  // Build authentic MaxCut Reports -> "Job Summary" text + PDF payload
  const buildReportsJobSummaryPayload = (orderName: string, partnerName?: string) => {
    const jobLabel = jobDetails.jobCode || jobDetails.jobName || orderName || 'MaxCut Job';
    const sheets = optimizationResult.sheets;
    const jobCutLenIn = sheets.reduce(
      (sum, s) =>
        sum +
        s.repeatCount * s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0),
      0
    );
    const jobWastagePct = optimizationResult.totalPhysicalSheets
      ? Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0))
      : 0;

    // Group sheet summaries by material (matching ReportPrintModal -> Job Summary)
    const matGroups = new Map<
      string,
      {
        name: string;
        hasGrain: boolean;
        thickness: number;
        length: number;
        width: number;
        panels: number;
        sheetsCount: number;
        cutLenIn: number;
        usedSqIn: number;
        totalSqIn: number;
      }
    >();
    for (const s of sheets) {
      const mat = materials.find((m) => m.id === s.materialId);
      const sCut = s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
      const cur = matGroups.get(s.materialId) || {
        name: s.materialName,
        hasGrain: Boolean(mat?.hasGrain),
        thickness: mat?.thickness ?? 18 / 25.4,
        length: s.sheetLength,
        width: s.sheetWidth,
        panels: 0,
        sheetsCount: 0,
        cutLenIn: 0,
        usedSqIn: 0,
        totalSqIn: 0,
      };
      cur.panels += s.parts.length * s.repeatCount;
      cur.sheetsCount += s.repeatCount;
      cur.cutLenIn += sCut * s.repeatCount;
      cur.usedSqIn += s.usedAreaSqIn * s.repeatCount;
      cur.totalSqIn += s.totalSheetAreaSqIn * s.repeatCount;
      matGroups.set(s.materialId, cur);
    }

    const edgingList = Object.values(optimizationResult.edgingTotalsByMaterial).filter(
      (e) => (e.withWastageFeet || e.rawFeet || 0) > 0
    );

    // Internal Odoo chatter lognote code: count physical boards with 1 panel and < 4% wastage
    const rectangleCount = sheets.reduce((sum, s) => {
      if (s.parts.length !== 1) return sum;
      const wastePct =
        s.totalSheetAreaSqIn > 0
          ? Math.max(0, 100 - (s.usedAreaSqIn / s.totalSheetAreaSqIn) * 100)
          : Math.max(0, 100 - (s.yieldPercent || 0));
      return wastePct < 4 ? sum + (s.repeatCount || 1) : sum;
    }, 0);
    const rectangleCode =
      rectangleCount > 0
        ? `${rectangleCount} ${rectangleCount === 1 ? 'RECTANGLE' : 'RECTANGLES'}`
        : undefined;

    const summaryLines = [
      `Job Summary - ${jobLabel}`,
      ...(partnerName ? [`Client Name : ${partnerName}`] : []),
      ...(jobDetails.jobReference ? [`Job Reference : ${jobDetails.jobReference}`] : []),
      `Optimized Sheets : ${optimizationResult.totalPhysicalSheets} · Total Panels : ${optimizationResult.totalPartsPlaced || costing.totalEnabledPanelCount} · Unique Layouts : ${sheets.length}`,
      `Job Wastage : ${jobWastagePct.toFixed(2)} % · Job Cut Length : ${formatDimension(jobCutLenIn, unit, true)}`,
      ...(costing.totalGrooveInches > 0
        ? [`Total Grooving : ${formatDimension(costing.totalGrooveInches, unit, true)} (${costing.totalGrooveMeters.toFixed(2)} m)`]
        : []),
      ...(costing.totalHoleCount > 0 ? [`Total Holes : ${costing.totalHoleCount}`] : []),
      ...Array.from(matGroups.values()).map((mg) => {
        const wPct = mg.totalSqIn > 0 ? Math.max(0, 100 - (mg.usedSqIn / mg.totalSqIn) * 100) : 0;
        return `${mg.name} : ${mg.sheetsCount} sheet(s) · ${mg.panels} panels · Wastage ${wPct.toFixed(2)}%`;
      }),
      ...edgingList.map((ed) => {
        const meters = Number(((ed.withWastageFeet || ed.rawFeet || 0) * 0.3048).toFixed(2));
        return `${ed.name} : ${formatDimension((ed.withWastageFeet || ed.rawFeet) * 12, unit, true)} (${meters} m)`;
      }),
      ...(rectangleCode ? [rectangleCode] : []),
    ];

    const pdfBase64 = buildJobSummaryPdfBase64({
      jobName: jobLabel,
      jobReference: jobDetails.jobReference || settings.companyProfile?.companyName || undefined,
      customerName: partnerName || jobDetails.customerName || undefined,
      dateRequired: jobDetails.dateRequired ? new Date(jobDetails.dateRequired).toLocaleDateString() : undefined,
      phone: jobDetails.phone || undefined,
      faxNo: jobDetails.faxNo || undefined,
      cell: jobDetails.cell || undefined,
      orderName,
      totalPanels: optimizationResult.totalPartsPlaced || costing.totalEnabledPanelCount,
      totalSheets: optimizationResult.totalPhysicalSheets,
      uniqueLayouts: sheets.length,
      overallWastePercent: jobWastagePct,
      jobCutLengthLabel: formatDimension(jobCutLenIn, unit, true),
      sheets: Array.from(matGroups.values()).map((mg) => {
        const wastePct = mg.totalSqIn > 0 ? Math.max(0, 100 - (mg.usedSqIn / mg.totalSqIn) * 100) : 0;
        return {
          materialName: mg.name,
          hasGrain: mg.hasGrain,
          thicknessLabel: formatDimension(mg.thickness, unit, true),
          sheetLengthLabel: formatDimension(mg.length, unit, true),
          sheetWidthLabel: formatDimension(mg.width, unit, true),
          panels: mg.panels,
          sheets: mg.sheetsCount,
          cutLengthLabel: formatDimension(mg.cutLenIn, unit, true),
          wastePercent: wastePct,
          areaSqM: mg.usedSqIn * 0.00064516,
        };
      }),
      edging: edgingList.map((ed) => {
        const em = edgingMaterials.find((m) => m.id === ed.edgingId);
        const lenIn = (ed.withWastageFeet || ed.rawFeet) * 12;
        const requiredMeters = Number(((ed.withWastageFeet || ed.rawFeet || 0) * 0.3048).toFixed(3));
        return {
          name: ed.name,
          thicknessLabel: formatDimension(em?.thickness ?? 1 / 25.4, unit, true),
          lengthLabel: formatDimension(lenIn, unit, true),
          rollLengthLabel: formatDimension(em?.rollLength ?? 15000 / 25.4, unit, true),
          requiredMeters,
          roundedMeters: requiredMeters > 0 ? Math.ceil(Number(requiredMeters.toFixed(4))) : 0,
        };
      }),
      totalGrooveLabel: costing.totalGrooveInches > 0 ? formatDimension(costing.totalGrooveInches, unit, true) : undefined,
      totalGrooveMeters: costing.totalGrooveMeters,
      totalGrooveCount: costing.totalGrooveCount,
      totalHoleCount: costing.totalHoleCount,
    });

    const safeOrderName = (orderName || jobLabel).replace(/[^\w.-]+/g, '_');
    const summaryAttachment = {
      filename: `Job Summary - ${safeOrderName}.pdf`,
      base64: pdfBase64,
      mimetype: 'application/pdf',
    };
    const attachments = [summaryAttachment];
    // Automatically attach the Job Layout PDF when >= 1 near-full single-panel board ("RECTANGLE") exists
    if (rectangleCount >= 1 && sheets.length > 0) {
      const layoutPdfBase64 = buildJobLayoutPdfBase64({
        jobName: jobLabel,
        customerName: partnerName || jobDetails.customerName || undefined,
        orderName,
        sheets,
      });
      attachments.push({
        filename: `Job Layout - ${safeOrderName}.pdf`,
        base64: layoutPdfBase64,
        mimetype: 'application/pdf',
      });
    }
    return {
      summaryLines,
      attachment: summaryAttachment,
      attachments,
      rectangleCount,
      mentionUserName: rectangleCount >= 1 ? 'Leoivard' : undefined,
    };
  };

  const handleCreateDraftQuotation = async () => {
    const customer =
      combinedCustomerSuggestions.find(({ id }) => String(id) === selectedPartnerId) ||
      (selectedPartnerId && selectedPartnerName
        ? { id: Number(selectedPartnerId), name: selectedPartnerName }
        : undefined);
    if (!canCreate || !customer || writeInFlight.current) return;
    const toPayload = (line: PreviewLine): OdooOrderLinePayload => ({
      product_id: line.matchedProduct!.id,
      name: line.matchedProduct!.name,
      product_uom_qty: line.qty,
      price_unit: line.unitPrice,
    });
    const panelLines = chosen.filter((l) => l.category === 'Panels');
    const boardLines = chosen.filter((l) => l.category === 'Board');
    const serviceLines = chosen.filter(
      (l) => l.category === 'Cutting' || l.category === 'Edging' || l.category === 'Grooving'
    );
    const otherLines = chosen.filter((l) => l.category === 'Hardware' || l.category === 'Labour');
    const lines: OdooOrderLinePayload[] = [
      ...panelLines.map(toPayload),
      ...(boardLines.length
        ? [
            { display_type: 'line_section' as const, name: 'BOARDS', product_uom_qty: 0 },
            ...boardLines.map(toPayload),
          ]
        : []),
      ...(serviceLines.length
        ? [
            { display_type: 'line_section' as const, name: 'CUTTING+EDGING+GROOVING', product_uom_qty: 0 },
            ...serviceLines.map(toPayload),
          ]
        : []),
      ...otherLines.map(toPayload),
    ];
    const jobLabel = jobDetails.jobCode || jobDetails.jobName || customer.name;
    const queueDraft = () => {
      const autoSummary = buildReportsJobSummaryPayload(jobLabel, customer.name);
      const next = enqueueOdooOfflineAction({
        id: `odoo-draft-${Date.now()}`,
        kind: 'create_draft_quotation',
        createdAt: new Date().toISOString(),
        jobLabel,
        partnerId: customer.id,
        partnerName: customer.name,
        clientOrderRef: jobDetails.jobCode || jobDetails.jobName || undefined,
        lines,
        autoSummaryLines: autoSummary.summaryLines,
        autoSummaryAttachment: autoSummary.attachment,
        autoSummaryAttachments: autoSummary.attachments,
        autoSummaryMention: autoSummary.mentionUserName,
      });
      setOfflineQueue(next);
      setStatus({
        ok: true,
        text: `No internet connection — saved draft quotation + Job Summary for "${customer.name}". Will send automatically once internet returns.`,
      });
    };

    if (!isOnline) {
      queueDraft();
      return;
    }

    writeInFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const so = await createOdooQuotation(cfg, {
        partnerId: customer.id,
        clientOrderRef: jobDetails.jobCode || jobDetails.jobName || undefined,
        lines,
      });
      setOrders(previous => [so, ...previous]);
      applyOrderLink(so, '');
      // Automatically send the authentic Reports-format Job Summary (text + PDF, plus Job Layout PDF if >= 1 RECTANGLE)
      let summaryNote = '';
      try {
        const autoPayload = buildReportsJobSummaryPayload(so.name, customer.name);
        await postOdooJobSummary(
          cfg,
          { orderId: so.id, orderName: so.name },
          autoPayload.summaryLines,
          autoPayload.attachments,
          autoPayload.mentionUserName
        );
        setJobDetails((prev) =>
          prev.odooLink?.orderId === so.id
            ? { ...prev, odooLink: { ...prev.odooLink, lastSyncedAt: new Date().toISOString() } }
            : prev
        );
        const fileNames = autoPayload.attachments.map((a) => a.filename).join(' + ');
        summaryNote = ` and sent ${fileNames}`;
      } catch (summaryErr) {
        summaryNote = ` (draft linked, but auto Job Summary failed: ${summaryErr instanceof Error ? summaryErr.message : String(summaryErr)})`;
      }
      setStatus({ ok: true, text: `Created draft ${so.name} with ${chosen.length} MaxCut line(s)${summaryNote}.` });
    } catch (error) {
      if (isLikelyOfflineError(error)) {
        queueDraft();
      } else {
        setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  };

  const handleSendSummary = async () => {
    if (!canSendSummary || !linkedOrder || writeInFlight.current) return;
    const jobLabel = jobDetails.jobCode || jobDetails.jobName || 'MaxCut job';
    const { summaryLines: summary, attachment, attachments, mentionUserName } = buildReportsJobSummaryPayload(
      linkedOrder.orderName,
      linkedOrder.partnerName || jobDetails.customerName || undefined
    );
    const pdfNames = attachments.map((a) => a.filename).join(' + ');
    const queueSummary = () => {
      const next = enqueueOdooOfflineAction({
        id: `odoo-summary-${Date.now()}`,
        kind: 'send_job_summary',
        createdAt: new Date().toISOString(),
        jobLabel,
        link: { orderId: linkedOrder.orderId, orderName: linkedOrder.orderName },
        summaryLines: summary,
        attachment,
        attachments,
        mentionUserName,
      });
      setOfflineQueue(next);
      setStatus({
        ok: true,
        text: `No internet connection — saved Job Summary (text + ${pdfNames}) for ${linkedOrder.orderName}. It will be sent automatically once internet returns.`,
      });
    };

    if (!isOnline) {
      queueSummary();
      return;
    }

    writeInFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const order = await postOdooJobSummary(cfg, linkedOrder, summary, attachments, mentionUserName);
      setJobDetails(previous => previous.odooLink?.orderId === order.id
        ? { ...previous, odooLink: { ...previous.odooLink, orderState: order.state, lastSyncedAt: new Date().toISOString() } }
        : previous);
      setStatus({ ok: true, text: `Posted the job summary (text + ${pdfNames}) to ${order.name}.` });
    } catch (error) {
      if (isLikelyOfflineError(error)) {
        queueSummary();
      } else {
        setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <OdooDialog
      title="Send to Odoo"
      icon={<Send className="size-3.5 text-[#005a9e]" />}
      onClose={() => { if (!writeInFlight.current) onClose(); }}
      sizeClassName="w-[clamp(720px,64vw,1060px)] h-[clamp(520px,78vh,780px)]"
    >
      <div className="mc-odoo-banner">
        <h2>Send Job Summary</h2>
        <div className="flex flex-wrap items-center gap-3">
          {linkedOrder && (
            <div className="text-[11px]">
              <strong>{linkedOrder.orderName}</strong> ({linkedOrder.orderState || 'draft'})
              <div className="max-w-[220px] truncate text-[#444]">{linkedOrder.partnerName || jobDetails.customerName}</div>
              {linkedOrder.templateName && <div className="text-[#444]">Template: {linkedOrder.templateName}</div>}
            </div>
          )}
          {linkedOrder && (
            <button type="button" onClick={() => void handleLinkOrder(linkedOrder, true)}
              disabled={!configured || busy || checkingQuantities} className="mc-odoo-button">
              <RefreshCw className="w-3 h-3" /> Refresh Order Details
            </button>
          )}
          {linkedOrder && (
            <button
              type="button"
              onClick={handleUnlinkOrder}
              disabled={busy || checkingQuantities}
              className="mc-odoo-button"
              title={`Unlink ${linkedOrder.orderName} before linking another order`}
            >
              <Unlink className="w-3 h-3" /> Unlink
            </button>
          )}
          <button
            type="button"
            onClick={onOpenOdooSettings}
            disabled={busy}
            className="mc-odoo-button"
          >
            <Settings className="w-3 h-3" />
            Odoo Settings
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {(!cfg.serverUrl || !cfg.apiKey) && (
          <div className="px-3 py-2 bg-[#fffbeb] border border-[#d97706] text-[#92400e] rounded-[3px] flex items-center justify-between">
            <span>Odoo Server URL and API Key are not configured yet.</span>
            <button
              type="button"
              onClick={onOpenOdooSettings}
              className="mc-odoo-button"
            >
              Configure Odoo API
            </button>
          </div>
        )}

        {status && (
          <div
            className={`px-3 py-2 rounded-[3px] border text-[11.5px] flex items-center gap-2 ${
              status.ok
                ? 'bg-[#f0fdf4] border-[#16a34a] text-[#14532d]'
                : 'bg-[#fef2f2] border-[#dc2626] text-[#991b1b]'
            }`}
          >
            {status.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        {(!isOnline || offlineQueue.length > 0) && (
          <div className="px-3 py-2 bg-[#f7f2f6] border border-[#714B67] text-[#3d2336] rounded-[3px] space-y-1.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold flex items-center gap-1.5">
                {!isOnline ? <WifiOff className="w-3.5 h-3.5 text-[#714B67]" /> : <Clock className="w-3.5 h-3.5 text-[#714B67]" />}
                {!isOnline
                  ? 'Offline Mode — actions will be saved and sent automatically when internet returns'
                  : `${offlineQueue.length} queued Odoo action(s) waiting to sync`}
              </span>
              {offlineQueue.length > 0 && isOnline && (
                <button
                  type="button"
                  disabled={syncingQueue || busy}
                  onClick={() => void handleSyncOfflineQueue()}
                  className="px-2.5 py-0.5 rounded-[2px] bg-[#714B67] hover:bg-[#5f3d56] text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {syncingQueue ? 'Syncing…' : 'Sync Now'}
                </button>
              )}
            </div>
            {offlineQueue.length > 0 && (
              <div className="space-y-1 border-t border-[#d9c7d5] pt-1">
                {offlineQueue.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="truncate">
                      {item.kind === 'create_draft_quotation'
                        ? `Create Draft Quotation for ${item.partnerName} (${item.jobLabel})`
                        : item.kind === 'create_board_product'
                          ? `Create Board in Odoo: ${item.material.name} (Board + Cutting + BoM)`
                          : item.kind === 'create_customer'
                            ? `Create Customer in Odoo: ${item.customer.name}`
                            : `Send Job Summary (text + PDF) to ${item.link.orderName}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOfflineQueue(removeOdooOfflineAction(item.id))}
                      title="Remove from queue"
                      className="text-[#8a2d42] hover:text-[#5c1626] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {blockedOrder && <p className="border border-[#bc5860] bg-[#fef2f2] p-2 text-[#991b1b]">
          {linkedOrder?.orderName} is cancelled. To refresh its status, search for the order number again.
        </p>}

        {/* Step 1: Link or Create Quotation */}
        <div className="mc-odoo-panel">
          <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[12px] flex items-center gap-1.5">
              <Link2 className="size-3.5 text-[#005a9e]" />
              Link Quotation or Sales Order
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearchOrders();
                }}
                aria-label="Sales order number"
                placeholder="Sales order number"
                className="w-[190px] h-[22px] border border-[#7f9db9] px-2 text-[11px]"
              />
              <button
                type="button"
                disabled={busy || !configured || !orderSearch.trim()}
                onClick={handleSearchOrders}
                className="mc-odoo-button"
              >
                <Search className="w-3 h-3" />
                Search
              </button>
            </div>
          </div>

          <div className="grid gap-2 p-2 sm:grid-cols-12 sm:items-start">
            <div className={`max-h-[176px] overflow-auto border border-[#d0d5dd] rounded-[3px] bg-white ${linkedOrder ? 'sm:col-span-12' : 'sm:col-span-8'}`}>
              <div className="px-2.5 py-1 bg-[#f8f9fa] border-b border-[#e5e7eb] text-[10.5px] text-[#555] flex items-center justify-between">
                <span>{jobCustomer ? `Customer: ${jobCustomer}` : 'Quotations & Sales Orders'}</span>
                {orders.length > 0 && <span className="text-[#777]">{orders.length} record{orders.length === 1 ? '' : 's'}</span>}
              </div>
              {orders.length === 0 ? (
                <div className="text-[11px] text-[#777] text-center py-5">
                  {searchingOrders ? 'Looking up Odoo orders…' : jobCustomer
                    ? `No results. Search by sales order number.` : 'Enter a sales order number or set the job customer to see candidates.'}
                </div>
              ) : (
                <table className="w-full text-[11.5px] border-collapse">
                  <tbody>
                    {orders.map((so) => {
                      const isLinked = linkedOrder?.orderId === so.id;
                      const partnerName = Array.isArray(so.partner_id) ? so.partner_id[1] : '—';
                      const salesperson = Array.isArray(so.user_id) ? so.user_id[1] : '';
                      const companyName = Array.isArray(so.company_id) ? so.company_id[1] : '';
                      const dateLabel = formatOdooListDate(so.create_date || so.date_order);
                      const badge = getOdooStatusBadge(so);
                      const amountStr =
                        typeof so.amount_total === 'number' && Number.isFinite(so.amount_total)
                          ? `${so.amount_total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${
                              Array.isArray(so.currency_id) && so.currency_id[1] === 'KES'
                                ? 'KSh'
                                : Array.isArray(so.currency_id)
                                  ? so.currency_id[1]
                                  : settings.currencySymbol || 'KSh'
                            }`
                          : '';
                      return (
                        <tr
                          key={so.id}
                          className={`border-b border-[#e5e7eb] transition-colors ${
                            isLinked ? 'bg-[#e8f4fd]' : 'hover:bg-[#f6f8fa]'
                          }`}
                        >
                          <td className="px-2.5 py-1.5 whitespace-nowrap font-bold text-[#111]">
                            {so.name}
                          </td>
                          {dateLabel && (
                            <td className="px-2 py-1.5 whitespace-nowrap text-[#374151] text-[11px]">
                              {dateLabel}
                            </td>
                          )}
                          <td className="px-2 py-1.5 max-w-[140px] truncate text-[#111]" title={partnerName}>
                            {partnerName}
                          </td>
                          {salesperson && (
                            <td className="px-2 py-1.5 whitespace-nowrap text-[#374151] text-[11px]">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-[3px] text-white text-[9px] font-bold shrink-0"
                                  style={{ backgroundColor: getAvatarColor(salesperson) }}
                                >
                                  {getInitials(salesperson)}
                                </span>
                                <span className="max-w-[110px] truncate" title={salesperson}>{salesperson}</span>
                              </span>
                            </td>
                          )}
                          {linkedOrder && companyName && (
                            <td className="px-2 py-1.5 max-w-[130px] truncate text-[#4b5563] text-[11px]" title={companyName}>
                              {companyName}
                            </td>
                          )}
                          {amountStr && (
                            <td className="px-2 py-1.5 whitespace-nowrap text-right font-semibold text-[#111] tabular-nums">
                              {amountStr}
                            </td>
                          )}
                          <td className="px-2 py-1.5 whitespace-nowrap text-center">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold leading-tight ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap text-right">
                            {isLinked ? (
                              <button
                                type="button"
                                className="mc-odoo-button"
                                disabled={busy || checkingQuantities}
                                onClick={handleUnlinkOrder}
                                title={`Unlink ${so.name}`}
                              >
                                <Unlink className="w-3 h-3" /> Unlink
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="mc-odoo-button"
                                disabled={busy || checkingQuantities || Boolean(linkedOrder)}
                                title={linkedOrder ? `Unlink ${linkedOrder.orderName} before linking another order` : `Link ${so.name}`}
                                onClick={() => void handleLinkOrder({ orderId: so.id, orderName: so.name })}
                              >
                                Link
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {!linkedOrder && <div className="space-y-2 border border-[#c5c5c5] p-2 sm:col-span-4">
              <div className="text-[11px] font-semibold text-[#333]">
                Or Create New Draft Quotation
              </div>
              <div ref={customerBoxRef} className="relative">
                <input
                  aria-label="Odoo customer name"
                  value={customerSearch}
                  onFocus={() => setCustomerDropdownOpen(true)}
                  onChange={(event) => {
                    const val = event.target.value;
                    setCustomerSearch(val);
                    setSelectedPartnerId('');
                    setSelectedPartnerName('');
                    setCustomerError(undefined);
                    setHighlightedCustomerIdx(0);
                    setCustomerDropdownOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (!customerDropdownOpen && (event.key === 'ArrowDown' || event.key === 'Enter')) {
                      setCustomerDropdownOpen(true);
                      return;
                    }
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      setHighlightedCustomerIdx((i) =>
                        combinedCustomerSuggestions.length ? (i + 1) % combinedCustomerSuggestions.length : 0
                      );
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      setHighlightedCustomerIdx((i) =>
                        combinedCustomerSuggestions.length
                          ? (i - 1 + combinedCustomerSuggestions.length) % combinedCustomerSuggestions.length
                          : 0
                      );
                    } else if (event.key === 'Enter' && customerDropdownOpen && combinedCustomerSuggestions[highlightedCustomerIdx]) {
                      event.preventDefault();
                      const chosenCust = combinedCustomerSuggestions[highlightedCustomerIdx];
                      setSelectedPartnerId(String(chosenCust.id));
                      setSelectedPartnerName(chosenCust.name);
                      setCustomerSearch(chosenCust.name);
                      setCustomerDropdownOpen(false);
                    } else if (event.key === 'Escape') {
                      setCustomerDropdownOpen(false);
                    }
                  }}
                  placeholder="Type customer name…"
                  disabled={busy}
                  className="w-full h-[25px] border border-[#7f9db9] bg-white px-2 text-[11.5px] focus:border-[#714B67] outline-none"
                />
                {searchingCustomers && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#714B67]">
                    …
                  </span>
                )}
                {customerDropdownOpen && (
                  <div className="absolute left-0 right-0 top-[26px] z-30 max-h-[150px] overflow-y-auto border border-[#714B67] bg-white shadow-lg">
                    {combinedCustomerSuggestions.length === 0 ? (
                      <div className="px-2 py-1.5 text-[11px] text-[#666] italic">
                        {searchingCustomers
                          ? 'Searching Odoo customers…'
                          : customerSearch.trim().length < 2
                            ? 'Type at least 2 characters to search…'
                            : 'No matching customers found'}
                      </div>
                    ) : (
                      combinedCustomerSuggestions.map((customer, idx) => {
                        const isSelected = String(customer.id) === selectedPartnerId;
                        const isHighlighted = idx === highlightedCustomerIdx;
                        return (
                          <button
                            key={customer.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setSelectedPartnerId(String(customer.id));
                              setSelectedPartnerName(customer.name);
                              setCustomerSearch(customer.name);
                              setCustomerDropdownOpen(false);
                            }}
                            onMouseEnter={() => setHighlightedCustomerIdx(idx)}
                            className={`w-full text-left px-2 py-1 text-[11.5px] cursor-pointer flex items-center justify-between ${
                              isHighlighted
                                ? 'bg-[#714B67] text-white'
                                : isSelected
                                  ? 'bg-[#f2e8f0] text-[#3d2336] font-semibold'
                                  : 'text-[#111] hover:bg-[#f2e8f0]'
                            }`}
                          >
                            <span className="truncate">{customer.name}</span>
                            {isSelected && <span className="text-[10px] ml-1 shrink-0">✓</span>}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
              {customerError && <p role="alert" className="text-[11px] text-[#991b1b]">{customerError}</p>}
              <button
                type="button"
                disabled={busy || !selectedPartnerId || !canCreate}
                onClick={handleCreateDraftQuotation}
                className="w-full h-[28px] px-3 rounded-[3px] border border-[#5a3952] bg-[#714B67] hover:bg-[#5f3d56] active:bg-[#4e3247] disabled:bg-[#c3b1bf] disabled:border-[#b39fae] disabled:cursor-default text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                {!isOnline ? 'Save Draft Quotation (Offline)' : 'Create Draft Quotation & Link'}
              </button>
            </div>}
          </div>
        </div>

        <section className="mc-odoo-panel text-[11px]" aria-label="Odoo quantity audit">
          <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-[12px]">Quantity Audit</div>
              <p className="text-[#555]">
                {isOptimizationStale || optimizationResult.unplacedParts.length
                  ? 'Complete the current sheet optimization before checking quantities.'
                  : 'Checks boards on confirmed POs (when SO has Boards), Cutting Services on the SO (when no Boards lines exist), and edging on the linked SO.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-[11px] text-[#333] cursor-pointer select-none" title="Allows -1 sheet on confirmed POs when required >= 2 sheets and the last layout has > 50% wastage">
                <input
                  type="checkbox"
                  checked={allowOffcutException}
                  onChange={(e) => setAllowOffcutException(e.target.checked)}
                  className="accent-[#714B67]"
                />
                <span>Allow 1-sheet offcut (&gt;50% last-layout waste)</span>
              </label>
              <button
                type="button"
                disabled={!canCheckQuantities || busy || checkingQuantities}
                onClick={handleCheckQuantities}
                className="mc-odoo-button"
              >
                {checkingQuantities ? 'Checking quantities…' : 'Check Quantities'}
              </button>
            </div>
          </div>
          {audit?.error && <p role="alert" className="p-2 text-[#991b1b]">{audit.error}</p>}
          {audit?.result && (
            <div role="status" className="space-y-1.5 p-2">
              <p>
                {audit.result.orderName}
                {audit.result.purchaseOrders.length > 0 && ` · POs: ${audit.result.purchaseOrders.join(', ')}`}
              </p>
              {audit.result.purchaseOrderNotes.map((note) => (
                <p key={note.order} className={note.status === 'failed' ? 'text-[#991b1b]' : 'text-[#555]'}>
                  {note.order}: {note.status === 'posted' ? 'From MaxCut note posted' : note.status === 'existing'
                    ? 'From MaxCut note already current' : `Could not post note: ${note.error}`}
                </p>
              ))}
              <div className="max-h-[180px] overflow-auto border border-[#adadad] bg-white">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 bg-[#f3f3f3] text-left">
                    <tr>{['Material', 'Source', 'Required', 'Odoo quantity', 'Difference', 'Result'].map((label) => (
                      <th key={label} scope="col" className="px-2 py-1">{label}</th>
                    ))}</tr>
                  </thead>
                  <tbody>{audit.result.rows.map((row, index) => {
                    const unit = row.kind === 'board' ? 'sheets' : 'm';
                    const format = (quantity: number) => `${quantity.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${unit}`;
                    const label = { pass: 'Pass', short: 'Shortage', excess: 'Excess', unverified: 'Unverified' }[row.result];
                    return (
                      <tr key={index} className="border-t border-[#efefef]">
                        <td className="px-2 py-1">{row.name}</td>
                        <td className="px-2 py-1">{row.source || (row.kind === 'board' ? 'Purchase orders' : 'Sales order')}</td>
                        <td className="px-2 py-1">{format(row.quantity)}</td>
                        <td className="px-2 py-1">{row.ordered === null ? '—' : format(row.ordered)}</td>
                        <td className="px-2 py-1">{row.difference === null ? '—' : `${row.difference > 0 ? '+' : ''}${format(row.difference)}`}</td>
                        <td className={`px-2 py-1 ${row.result === 'pass' ? 'text-[#166534]' : 'text-[#991b1b]'}`}>
                          {row.offcutException
                            ? `Pass (1-sheet offcut · ${(row.lastLayoutWastePercent ?? 0).toFixed(1)}% waste)`
                            : `${label}${row.issue ? ` · ${row.issue}` : ''}`}
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {!ready && <p className="text-[#944300]">Complete the current optimisation before sending a summary or creating a quotation.</p>}
        {linkedOrder ? <p className="px-2 py-1 text-[#555]">The summary is posted to the order chatter. Edit order lines in Odoo.</p> : (
        <div className="mc-odoo-panel">
          <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[12px]">
              New Quotation Lines ({chosen.length} selected)
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              {costing.totalGrooveMeters > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#f0fdf4] border border-[#86efac] text-[#166534] font-medium">
                  Total Grooving: {costing.totalGrooveMeters.toFixed(2)} m
                </span>
              )}
            </div>
          </div>

          {loadingProducts && <p className="px-2 py-1 text-[#555]">Loading Odoo products…</p>}
          {catalogError && <p role="alert" className="px-2 py-1 text-[#991b1b]">{catalogError}</p>}
          <div className="m-2 max-h-[220px] overflow-auto border border-[#adadad] bg-white">
            <table className="w-full text-[11px] border-collapse">
              <thead className="bg-[#f3f3f3] sticky top-0 border-b border-[#d4d4d4]">
                <tr>
                  <th className="w-[26px] px-1.5 py-1 text-center">✓</th>
                  <th className="text-left px-2 py-1 font-semibold w-[78px]">Type</th>
                  <th className="text-left px-2 py-1 font-semibold">MaxCut Summary Item</th>
                  <th className="text-left px-2 py-1 font-semibold">Matched Odoo Product</th>
                  <th className="text-right px-2 py-1 font-semibold w-[80px]">Qty</th>
                  <th className="text-right px-2 py-1 font-semibold w-[96px]">Unit Price</th>
                </tr>
              </thead>
              <tbody>
                {previewLines.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-6 text-[#777]">
                      No optimized sheets, edging, or grooving items in this job yet.
                    </td>
                  </tr>
                ) : (
                  previewLines.map((line, index) => {
                    const prevSection = index > 0 ? previewLines[index - 1].section : undefined;
                    const showSectionHeader = line.section && line.section !== prevSection;
                    return (
                      <React.Fragment key={line.key}>
                        {showSectionHeader && (
                          <tr className="bg-[#eef1f5] border-y border-[#cfd6df]">
                            <td colSpan={6} className="px-2 py-1 font-bold text-[11px] text-[#1f2937] tracking-wide">
                              {line.section}
                            </td>
                          </tr>
                        )}
                        <tr className="border-b border-[#efefef] hover:bg-[#f9fafb]">
                          <td className="px-1.5 py-1 text-center">
                            <input
                              type="checkbox"
                              checked={line.selected}
                              onChange={() =>
                                setDeselectedKeys((prev) => ({
                                  ...prev,
                                  [line.key]: !prev[line.key],
                                }))
                              }
                            />
                          </td>
                          <td className="px-2 py-1 font-medium text-[#444]">{line.category}</td>
                          <td className="px-2 py-1">{line.maxcutLabel}</td>
                          <td className="px-2 py-1">
                            {line.matchedProduct ? (
                              <span className="text-[#15803d] font-medium">
                                {line.matchedProduct.name} (#{line.matchedProduct.id})
                              </span>
                            ) : (
                              <span className="text-[#b45309]">
                                Unmatched — deselect or sync the product first
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {line.qty} {line.uomLabel}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {formatCurrency(line.unitPrice, settings)}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>)}
      </div>

      {/* Footer */}
      <div className="mc-odoo-footer justify-between">
        <div className="text-[11px] text-[#555]">
          {linkedOrder?.lastSyncedAt
            ? `Last sent: ${new Date(linkedOrder.lastSyncedAt).toLocaleString()}`
            : ''}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="mc-odoo-button min-w-[76px]"
          >
            Close
          </button>
          {linkedOrder && <button
            type="button"
            disabled={busy || checkingQuantities || !canSendSummary}
            onClick={handleSendSummary}
            className="h-[26px] px-3 rounded-[3px] border border-[#5a3952] bg-[#714B67] hover:bg-[#5f3d56] active:bg-[#4e3247] disabled:bg-[#c3b1bf] disabled:border-[#b39fae] disabled:cursor-default text-white text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition min-w-[120px]"
          >
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {!isOnline ? 'Queue Job Summary (Offline)' : 'Send Job Summary'}
          </button>}
        </div>
      </div>
    </OdooDialog>
  );
};
