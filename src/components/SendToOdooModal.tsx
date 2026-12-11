import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { computeJobCosting } from '../core/costingEngine';
import { formatCurrency } from '../core/currency';
import { auditOdooQuantities, QuantityAuditResult, QuantityRequirement } from '../core/odooQuantityAudit';
import {
  createOdooQuotation,
  fetchOdooProducts,
  fetchOdooQuotationTemplates,
  OdooOrderLinePayload,
  OdooQuotationCustomer,
  OdooQuotationTemplate,
  OdooSaleOrderRecord,
  pushOdooOrderLines,
  searchOdooQuotationCustomers,
  searchOdooSaleOrders,
} from '../core/odooClient';
import {
  formatOdooAutoSaveJobName,
  matchBoardToOdooCuttingService,
  matchEdgingToOdooService,
  matchOdooServiceByName,
  normalizeOdooText,
  OdooProductLite,
} from '../core/odooProductClassifier';
import { DEFAULT_ODOO_ADDON_SETTINGS } from '../core/odooProfile';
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
  category: 'Cutting' | 'Edging' | 'Grooving' | 'Panels' | 'Hardware' | 'Labour';
  maxcutLabel: string;
  qty: number;
  uomLabel: string;
  unitPrice: number;
  matchedProduct: OdooProductLite | null;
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
    edgingMaterials,
    jobDetails,
    setJobDetails,
    settings,
    setSettings,
    optimizationResult,
    isOptimizationStale,
    isOptimizing,
  } = useProjectStore();

  const cfg = {
    ...DEFAULT_ODOO_ADDON_SETTINGS,
    ...(settings.odooAddon || {}),
  };

  const [orderSearch, setOrderSearch] = useState('');
  const [orders, setOrders] = useState<OdooSaleOrderRecord[]>([]);
  const [odooProducts, setOdooProducts] = useState<OdooProductLite[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [replaceSyncedLines, setReplaceSyncedLines] = useState(true);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<OdooQuotationCustomer[] | null>(null);
  const [customerError, setCustomerError] = useState<string>();
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const customerRequest = useRef(0);
  const [templates, setTemplates] = useState<OdooQuotationTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateError, setTemplateError] = useState<string>();
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [deselectedKeys, setDeselectedKeys] = useState<Record<string, boolean>>({});
  const [quantityAudit, setQuantityAudit] = useState<{ key: string; result?: QuantityAuditResult; error?: string } | null>(null);
  const [checkingQuantities, setCheckingQuantities] = useState(false);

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
      add({
        kind: 'board', name: stat.materialName, quantity: stat.physicalSheets,
        productId: material?.odooProductId, thicknessMm: toMillimetres(material?.thickness),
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
  }, [costing.materialUtilization, materials, edgingMaterials, optimizationResult.edgingTotalsByMaterial]);

  useEffect(() => {
    setCustomerSearch('');
    setCustomerResults(null);
    setCustomerError(undefined);
    setSelectedPartnerId('');
    setSearchingCustomers(false);
    return () => { customerRequest.current++; };
  }, [isOpen, cfg.serverUrl, cfg.apiKey, cfg.database, cfg.apiMode, cfg.username]);

  useEffect(() => {
    setTemplates([]);
    setSelectedTemplateId('');
    setTemplateError(undefined);
    if (!isOpen || !cfg.serverUrl || !cfg.apiKey) {
      setLoadingTemplates(false);
      return;
    }
    let active = true;
    setLoadingTemplates(true);
    void fetchOdooQuotationTemplates(cfg).then((rows) => {
      if (!active) return;
      setTemplates(rows);
      if (rows.length === 1) setSelectedTemplateId(String(rows[0].id));
    }).catch((error) => {
      if (active) setTemplateError(error instanceof Error ? error.message : String(error));
    }).finally(() => {
      if (active) setLoadingTemplates(false);
    });
    return () => { active = false; };
  }, [isOpen, cfg.serverUrl, cfg.apiKey, cfg.database, cfg.apiMode, cfg.username]);

  useEffect(() => {
    if (!isOpen) return;
    setStatus(null);
    setQuantityAudit(null);
    if (!cfg.serverUrl || !cfg.apiKey) return;
    let active = true;
    (async () => {
      setBusy(true);
      try {
        const [prods, soList] = await Promise.all([
          fetchOdooProducts(cfg),
          searchOdooSaleOrders(cfg, jobDetails.odooLink?.orderName || jobDetails.customerName || ''),
        ]);
        if (!active) return;
        setOdooProducts(prods);
        setOrders(soList);
      } catch (err) {
        if (!active) return;
        setStatus({
          ok: false,
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Build preview order lines from MaxCut Job Summary following exact Odoo mapping spec
  const previewLines = useMemo<PreviewLine[]>(() => {
    const out: PreviewLine[] = [];

    // 1. Sheet Materials -> Cutting <Board Name> (qty = physical sheets)
    for (const stat of costing.materialUtilization) {
      if (stat.physicalSheets <= 0) continue;
      const mat = materials.find((m) => m.id === stat.materialId);
      const matched =
        (mat?.odooServiceProductId
          ? odooProducts.find((p) => p.id === mat.odooServiceProductId) ?? null
          : null) ?? matchBoardToOdooCuttingService(stat.materialName, odooProducts);
      const price = matched?.list_price ?? mat?.pricePerSheet ?? 0;
      const key = `cut-${stat.materialId}`;
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Cutting',
        maxcutLabel: `Cutting ${stat.materialName}`,
        qty: stat.physicalSheets,
        uomLabel: 'Sheets',
        unitPrice: price,
        matchedProduct: matched,
      });
    }

    // 2. Edging Materials -> Edge Banding Service <Color> (mm / 1000 = metres)
    for (const ed of Object.values(optimizationResult.edgingTotalsByMaterial)) {
      const totalFeet = ed.withWastageFeet || ed.rawFeet || 0;
      const meters = Number((totalFeet * 0.3048).toFixed(2));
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
        maxcutLabel: ed.name,
        qty: meters,
        uomLabel: 'm',
        unitPrice: price,
        matchedProduct: matched,
      });
    }

    // 3. Total Groove Length -> Grooving 6mm (metres)
    if (costing.totalGrooveMeters > 0) {
      const svcName = cfg.groovingServiceName || 'Grooving 6mm';
      const matched = matchOdooServiceByName(svcName, odooProducts);
      const key = 'grooving-total';
      out.push({
        key,
        selected: !deselectedKeys[key],
        category: 'Grooving',
        maxcutLabel: `${svcName} (${costing.totalGrooveCount} groove${costing.totalGrooveCount === 1 ? '' : 's'})`,
        qty: Number(costing.totalGrooveMeters.toFixed(2)),
        uomLabel: 'm',
        unitPrice: matched?.list_price ?? cfg.groovingPricePerMeter ?? 0,
        matchedProduct: matched,
      });
    }

    // 4. Optimised Panels (count-only, KES 0)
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

    // 5. Hardware & Labour lines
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

  if (!isOpen) return null;

  const linkedOrder = jobDetails.odooLink;
  const auditKey = JSON.stringify([cfg.serverUrl, cfg.database, linkedOrder?.orderId, linkedOrder?.orderName, quantityRequirements]);
  const audit = !isOptimizationStale && !isOptimizing && quantityAudit?.key === auditKey ? quantityAudit : null;
  const canCheckQuantities = Boolean(linkedOrder && cfg.enabled && cfg.serverUrl && cfg.apiKey &&
    quantityRequirements.length && !isOptimizationStale && !isOptimizing && !optimizationResult.unplacedParts.length);
  const isConfirmedOrder = Boolean(
    linkedOrder?.orderState &&
      linkedOrder.orderState !== 'draft' &&
      linkedOrder.orderState !== 'sent'
  );

  const handleCheckQuantities = async () => {
    if (!canCheckQuantities || !linkedOrder || checkingQuantities || busy) return;
    setCheckingQuantities(true);
    setQuantityAudit(null);
    try {
      const result = await auditOdooQuantities(cfg, linkedOrder, quantityRequirements);
      setQuantityAudit({ key: auditKey, result });
    } catch (error) {
      setQuantityAudit({ key: auditKey, error: error instanceof Error ? error.message : String(error) });
    } finally {
      setCheckingQuantities(false);
    }
  };

  const applyOrderLink = (so: OdooSaleOrderRecord) => {
    if (busy) return;
    const partnerName = Array.isArray(so.partner_id) ? so.partner_id[1] : jobDetails.customerName;
    const partnerId = Array.isArray(so.partner_id) ? so.partner_id[0] : undefined;
    const createdAt = jobDetails.createdAt || new Date().toISOString();
    const autoName = formatOdooAutoSaveJobName(partnerName || 'Customer', createdAt, so.name);

    setJobDetails((prev) => ({
      ...prev,
      createdAt,
      customerName: partnerName || prev.customerName,
      quoteNumber: so.name,
      ...(cfg.autoSaveJobWithOdooName
        ? { jobName: autoName, jobCode: autoName }
        : {}),
      odooLink: {
        orderId: so.id,
        orderName: so.name,
        orderState: so.state,
        partnerId,
        partnerName,
        syncedLineIds:
          prev.odooLink?.orderId === so.id ? prev.odooLink.syncedLineIds : undefined,
        templateName: so.templateName || (prev.odooLink?.orderId === so.id ? prev.odooLink.templateName : undefined),
      },
    }));

    if (cfg.autoSaveJobWithOdooName) {
      setSettings((s) => ({
        ...s,
        projectTitle: autoName,
        customerName: partnerName || s.customerName,
      }));
      onAutoSaveNamedJob?.(autoName);
    }

    setStatus({
      ok: true,
      text: `Linked job to Odoo ${so.name} (${partnerName || 'Customer'}).${
        cfg.autoSaveJobWithOdooName ? ` Job auto-named: "${autoName}"` : ''
      }`,
    });
  };

  const handleSearchOrders = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await searchOdooSaleOrders(cfg, orderSearch);
      setOrders(res);
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraftQuotation = async () => {
    const customer = customerResults?.find(({ id }) => String(id) === selectedPartnerId);
    if (!customer) {
      setStatus({ ok: false, text: 'Search and select an Odoo customer to create a draft quotation.' });
      return;
    }
    const template = templates.find(({ id }) => String(id) === selectedTemplateId);
    if (!template) {
      setStatus({ ok: false, text: 'Select the Odoo quotation template to use.' });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const so = await createOdooQuotation(cfg, {
        partnerId: customer.id,
        template,
        clientOrderRef: jobDetails.jobCode || jobDetails.jobName || undefined,
      });
      setOrders((prev) => [so, ...prev]);
      applyOrderLink(so);
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSearchCustomers = async () => {
    if (searchingCustomers || busy || !cfg.serverUrl || !cfg.apiKey || customerSearch.trim().length < 2) return;
    const requestId = ++customerRequest.current;
    setSearchingCustomers(true);
    setSelectedPartnerId('');
    setCustomerResults(null);
    setCustomerError(undefined);
    try {
      const results = await searchOdooQuotationCustomers(cfg, customerSearch);
      if (customerRequest.current !== requestId) return;
      setCustomerResults(results);
      if (results.length === 1) setSelectedPartnerId(String(results[0].id));
    } catch (error) {
      if (customerRequest.current === requestId) setCustomerError(error instanceof Error ? error.message : String(error));
    } finally {
      if (customerRequest.current === requestId) setSearchingCustomers(false);
    }
  };

  const handleSendLines = async () => {
    if (!linkedOrder) {
      setStatus({ ok: false, text: 'Link or create an Odoo Quotation / Sales Order first.' });
      return;
    }
    const chosen = previewLines.filter((l) => l.selected);
    if (chosen.length === 0) {
      setStatus({ ok: false, text: 'Select at least one order line to send to Odoo.' });
      return;
    }
    if (chosen.some((line) => !line.matchedProduct)) {
      setStatus({ ok: false, text: 'Match products in Odoo or deselect unmatched lines before sending.' });
      return;
    }
    setBusy(true);
    setStatus(null);
    setQuantityAudit(null);
    try {
      const payloads: OdooOrderLinePayload[] = chosen.map((l) => ({
        product_id: l.matchedProduct?.id,
        name: l.matchedProduct ? l.matchedProduct.name : l.maxcutLabel,
        product_uom_qty: l.qty,
        price_unit: l.unitPrice,
      }));

      const { createdLineIds } = await pushOdooOrderLines(cfg, {
        orderId: linkedOrder.orderId,
        lines: payloads,
        replaceLineIds: replaceSyncedLines ? linkedOrder.syncedLineIds : undefined,
        templateSection: linkedOrder.templateName ? { knownMaxCutLineIds: linkedOrder.syncedLineIds || [] } : undefined,
      });

      const nowIso = new Date().toISOString();
      setJobDetails((prev) => ({
        ...prev,
        status: 'Quoted',
        odooLink: prev.odooLink?.orderId === linkedOrder.orderId
          ? {
              ...prev.odooLink,
              lastSyncedAt: nowIso,
              syncedLineIds: replaceSyncedLines
                ? createdLineIds
                : [...(prev.odooLink.syncedLineIds || []), ...createdLineIds],
            }
          : prev.odooLink,
      }));

      if (cfg.autoSaveJobWithOdooName) {
        const autoName = formatOdooAutoSaveJobName(
          linkedOrder.partnerName || jobDetails.customerName || 'Customer',
          jobDetails.createdAt || nowIso,
          linkedOrder.orderName
        );
        onAutoSaveNamedJob?.(autoName);
      }

      setStatus({
        ok: true,
        text: `Sent ${chosen.length} order line(s) to Odoo ${linkedOrder.orderName} successfully!`,
      });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <OdooDialog
      title="Send to Odoo"
      icon={<Send className="size-3.5 text-[#005a9e]" />}
      onClose={onClose}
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
          <button
            type="button"
            onClick={onOpenOdooSettings}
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

        {isConfirmedOrder && (
          <div className="px-3 py-1.5 bg-[#fef2f2] border border-[#dc2626] text-[#991b1b] rounded-[3px] text-[11px] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Warning: <strong>{linkedOrder?.orderName}</strong> has state <strong>{linkedOrder?.orderState}</strong>. Adding lines to confirmed orders may be restricted by Odoo permissions.
            </span>
          </div>
        )}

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
                placeholder="Search SO# or customer..."
                className="w-[190px] h-[22px] border border-[#7f9db9] px-2 text-[11px]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleSearchOrders}
                className="mc-odoo-button"
              >
                <Search className="w-3 h-3" />
                Search
              </button>
            </div>
          </div>

          <div className="grid gap-2 p-2 sm:grid-cols-12 sm:items-center">
            <div className="max-h-[105px] overflow-y-auto border border-[#adadad] bg-white sm:col-span-7">
              {orders.length === 0 ? (
                <div className="text-[11px] text-[#777] text-center py-4">
                  No Odoo orders loaded. Click Search or create a new draft quotation.
                </div>
              ) : (
                <table className="w-full text-[11px] border-collapse">
                  <tbody>
                    {orders.map((so) => {
                      const isLinked = linkedOrder?.orderId === so.id;
                      return (
                        <tr
                          key={so.id}
                          onClick={() => applyOrderLink(so)}
                          className={`border-b border-[#efefef] cursor-pointer ${
                            isLinked ? 'bg-[#cde8ff] font-semibold' : 'hover:bg-[#e5f1fb]'
                          }`}
                        >
                          <td className="px-2 py-1 w-[84px] text-[#005a9e]">{so.name}</td>
                          <td className="px-2 py-1 truncate">
                            {Array.isArray(so.partner_id) ? so.partner_id[1] : '—'}
                          </td>
                          <td className="px-2 py-1 w-[62px] text-right uppercase text-[10px] text-[#555]">
                            {so.state}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="space-y-1.5 border border-[#c5c5c5] p-2 sm:col-span-5">
              <div className="text-[11px] font-semibold text-[#333]">
                Or Create New Draft Quotation
              </div>
              <div className="flex gap-1.5">
                <input
                  aria-label="Odoo customer name"
                  value={customerSearch}
                  onChange={(event) => {
                    setCustomerSearch(event.target.value);
                    setSelectedPartnerId('');
                    setCustomerResults(null);
                    setCustomerError(undefined);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void handleSearchCustomers();
                    }
                  }}
                  placeholder="Customer name in Odoo"
                  disabled={searchingCustomers || busy}
                  className="min-w-0 flex-1 border border-[#7f9db9] bg-white px-1.5 text-[11px]"
                />
                <button
                  type="button"
                  disabled={searchingCustomers || busy || !cfg.serverUrl || !cfg.apiKey || customerSearch.trim().length < 2}
                  onClick={() => void handleSearchCustomers()}
                  className="mc-odoo-button"
                >
                  {searchingCustomers ? 'Searching…' : 'Find Customer'}
                </button>
              </div>
              {customerError && <p role="alert" className="text-[11px] text-[#991b1b]">{customerError}</p>}
              <select
                aria-label="Odoo customer"
                value={selectedPartnerId}
                onChange={(e) => setSelectedPartnerId(e.target.value)}
                disabled={!customerResults?.length || searchingCustomers || busy}
                className="w-full h-[22px] border border-[#7f9db9] bg-white px-1.5 text-[11px]"
              >
                <option value="">{customerResults?.length === 0 ? 'No matching customers' : 'Select an Odoo customer…'}</option>
                {customerResults?.map((customer) => (
                  <option key={customer.id} value={String(customer.id)}>
                    {customer.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Quotation template"
                value={selectedTemplateId}
                onChange={(event) => setSelectedTemplateId(event.target.value)}
                disabled={loadingTemplates || busy || !templates.length}
                className="w-full h-[23px] border border-[#7f9db9] bg-white px-1.5 text-[11px]"
              >
                <option value="">{loadingTemplates ? 'Loading quotation templates…' : 'Select a quotation template…'}</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
              {templateError && <p className="text-[11px] text-[#991b1b]">Could not load quotation templates: {templateError}</p>}
              {!loadingTemplates && !templateError && !templates.length && cfg.serverUrl && cfg.apiKey && (
                <p className="text-[11px] text-[#555]">No quotation templates are available. Create the draft in Odoo and link it here.</p>
              )}
              <button
                type="button"
                disabled={busy || checkingQuantities || searchingCustomers || !selectedPartnerId || !selectedTemplateId || loadingTemplates}
                onClick={handleCreateDraftQuotation}
                className="mc-odoo-button w-full"
              >
                <Plus className="w-3 h-3" />
                Create Draft Quotation & Link
              </button>
            </div>
          </div>
        </div>

        <section className="mc-odoo-panel text-[11px]" aria-label="Odoo quantity audit">
          <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-[12px]">Quantity Audit</div>
              <p className="text-[#555]">
                {isOptimizationStale || optimizationResult.unplacedParts.length
                  ? 'Complete the current sheet optimization before checking quantities.'
                  : 'Checks sheets on confirmed POs and edging on the linked SO. Verified board results are logged on eligible POs.'}
              </p>
            </div>
            <button
              type="button"
              disabled={!canCheckQuantities || busy || checkingQuantities}
              onClick={handleCheckQuantities}
              className="mc-odoo-button"
            >
              {checkingQuantities ? 'Checking quantities…' : 'Check Quantities'}
            </button>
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
                        <td className="px-2 py-1">{row.kind === 'board' ? 'Purchase orders' : 'Sales order'}</td>
                        <td className="px-2 py-1">{format(row.quantity)}</td>
                        <td className="px-2 py-1">{row.ordered === null ? '—' : format(row.ordered)}</td>
                        <td className="px-2 py-1">{row.difference === null ? '—' : `${row.difference > 0 ? '+' : ''}${format(row.difference)}`}</td>
                        <td className={`px-2 py-1 ${row.result === 'pass' ? 'text-[#166534]' : 'text-[#991b1b]'}`}>
                          {label}{row.issue && ` · ${row.issue}`}
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: Order Lines Preview */}
        <div className="mc-odoo-panel">
          <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[12px]">
              Order Lines to Send ({previewLines.filter((l) => l.selected).length} selected)
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              {costing.totalGrooveMeters > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#f0fdf4] border border-[#86efac] text-[#166534] font-medium">
                  Total Grooving: {costing.totalGrooveMeters.toFixed(2)} m
                </span>
              )}
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceSyncedLines}
                  onChange={(e) => setReplaceSyncedLines(e.target.checked)}
                />
                <span>Replace previously synced lines</span>
              </label>
            </div>
          </div>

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
                  previewLines.map((line) => (
                    <tr key={line.key} className="border-b border-[#efefef] hover:bg-[#f9fafb]">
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="mc-odoo-footer justify-between">
        <div className="text-[11px] text-[#555]">
          {linkedOrder?.lastSyncedAt
            ? `Last pushed: ${new Date(linkedOrder.lastSyncedAt).toLocaleString()}`
            : 'Not yet pushed to Odoo'}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="mc-odoo-button min-w-[76px]"
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy || checkingQuantities || !linkedOrder || !cfg.serverUrl || !cfg.apiKey || previewLines.filter((l) => l.selected).length === 0 || previewLines.some((l) => l.selected && !l.matchedProduct)}
            onClick={handleSendLines}
            className="mc-odoo-button mc-odoo-button-primary min-w-[100px]"
          >
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            Send to Odoo
          </button>
        </div>
      </div>
    </OdooDialog>
  );
};
