import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  Eye,
  EyeOff,
  Plug,
  RefreshCw,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { CustomerRecord, OdooAddonSettings } from '../core/types';
import {
  fetchOdooBoardProducts,
  fetchOdooCustomers,
  fetchOdooQuotationTemplates,
  OdooQuotationTemplate,
  normalizeOdooConnection,
  testOdooConnection,
} from '../core/odooClient';
import {
  areBoardsStrictlyCompatible,
  decomposeBoardName,
  OdooProductLite,
} from '../core/odooProductClassifier';
import { OdooDialog } from './OdooDialog';
import { isDesktopHost } from '../core/desktopBridge';
import { DEFAULT_ODOO_ADDON_SETTINGS } from '../core/odooProfile';

interface OdooAddonModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OdooAddonModal: React.FC<OdooAddonModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    settings,
    saveOdooAddon,
    odooProfileLoading,
    odooProfileError,
    materials,
    setMaterials,
    customers,
    setCustomers,
  } = useProjectStore();

  const savedCfg = settings.odooAddon ?? DEFAULT_ODOO_ADDON_SETTINGS;
  const [cfg, setCfg] = useState<OdooAddonSettings>(savedCfg);

  const [activeTab, setActiveTab] = useState<'addon' | 'products' | 'customers'>('addon');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [odooProducts, setOdooProducts] = useState<OdooProductLite[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [odooCustomers, setOdooCustomers] = useState<CustomerRecord[] | null>(null);
  const [templates, setTemplates] = useState<OdooQuotationTemplate[]>([]);
  const hasChanges = JSON.stringify(cfg) !== JSON.stringify(savedCfg);

  useEffect(() => {
    if (!isOpen) return;
    setCfg(savedCfg);
    setProductsLoaded(false);
    setOdooProducts([]);
    setOdooCustomers(null);
    setTemplates([]);
  }, [isOpen, savedCfg]);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMsg(null);
    setShowKey(false);
  }, [isOpen]);

  const updateCfg = (patch: Partial<OdooAddonSettings>) => {
    setCfg((previous) => ({ ...previous, ...patch }));
    setStatusMsg(null);
  };

  const boardAlreadyPresent = (product: OdooProductLite, library: typeof materials) => {
    const attrs = decomposeBoardName(product.name);
    return library.some(material => material.odooProductId === product.id ||
      areBoardsStrictlyCompatible(decomposeBoardName(material.name), attrs));
  };
  const newBoards = useMemo(() => odooProducts.filter(product => !boardAlreadyPresent(product, materials)),
    [odooProducts, materials]);
  const newCustomers = useMemo(() => {
    const known = new Set(customers.map(customer => customer.odooPartnerId));
    return (odooCustomers || []).filter(customer => !known.has(customer.odooPartnerId));
  }, [odooCustomers, customers]);

  if (!isOpen) return null;

  const handleSaveConnection = async () => {
    if (busy || odooProfileLoading) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const connection = cfg.serverUrl.trim() ? normalizeOdooConnection(cfg) : { serverUrl: '', database: cfg.database.trim() };
      await saveOdooAddon({ ...cfg, ...connection, username: cfg.username.trim(), apiKey: cfg.apiKey.trim() });
      setStatusMsg({ ok: true, text: isDesktopHost()
        ? 'Odoo connection and job options saved on this computer.'
        : 'Odoo settings saved in this browser. Use the Windows app to keep the API key after restarting.' });
    } catch (error) {
      setStatusMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleTestConnection = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const connection = normalizeOdooConnection(cfg);
      if (connection.serverUrl !== cfg.serverUrl || connection.database !== cfg.database) updateCfg(connection);
      const res = await testOdooConnection({ ...cfg, ...connection });
      setStatusMsg({ ok: res.ok, text: res.message });
    } catch (error) {
      setStatusMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleScanProducts = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const prods = await fetchOdooBoardProducts(savedCfg);
      setOdooProducts(prods);
      setProductsLoaded(true);
      setStatusMsg({
        ok: true,
        text: `Scanned ${prods.length} active Goods / Boards products from Odoo.`,
      });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleImportProductsFromOdoo = () => {
    if (newBoards.length > 0) {
      setMaterials((prev) => [
        ...prev,
        ...newBoards.filter(op => !boardAlreadyPresent(op, prev)).map((op) => {
          const attrs = decomposeBoardName(op.name);
          const thickMm = attrs.thicknessMm ?? 18;
          return {
            id: `mat-odoo-${op.id}`,
            name: op.name.trim(),
            code: typeof op.default_code === 'string' ? op.default_code : op.name.slice(0, 14),
            importCode: typeof op.default_code === 'string' ? op.default_code : undefined,
            odooProductId: op.id,
            length: 2440 / 25.4,
            width: 1220 / 25.4,
            thickness: thickMm / 25.4,
            hasGrain: true,
            kerf: 4 / 25.4,
            trimTop: 0,
            trimBottom: 0,
            trimLeft: 0,
            trimRight: 0,
            costPerSheet: op.standard_price ?? 0,
            pricePerSheet: op.list_price ?? 0,
            color: '#e6be8a',
          };
        }),
      ]);
    }

    setStatusMsg({ ok: true, text: `Imported ${newBoards.length} sheet material(s) from Goods / Boards.` });
  };

  const handleScanCustomers = async () => {
    setBusy(true);
    setStatusMsg(null);
    setOdooCustomers(null);
    try {
      const rows = await fetchOdooCustomers(savedCfg);
      setOdooCustomers(rows);
      setStatusMsg({ ok: true, text: `Found ${rows.length} active Odoo customer(s).` });
    } catch (error) {
      setStatusMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleImportCustomers = () => {
    setCustomers(current => {
      const partnerIds = new Set(current.map(customer => customer.odooPartnerId));
      const localIds = new Set(current.map(customer => customer.id));
      return [...current, ...newCustomers.filter(customer => !partnerIds.has(customer.odooPartnerId) && !localIds.has(customer.id))];
    });
    setStatusMsg({ ok: true, text: `Imported ${newCustomers.length} customer(s) into the MaxCut customer library.` });
  };

  const handleLoadTemplates = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const rows = await fetchOdooQuotationTemplates(cfg);
      setTemplates(rows);
      if (!rows.length) setStatusMsg({ ok: false, text: 'No quotation templates are available in Odoo.' });
    } catch (error) {
      setStatusMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <OdooDialog
      title="Odoo Addon"
      icon={<Plug className="size-3.5 text-[#005a9e]" />}
      onClose={onClose}
      sizeClassName="w-[clamp(660px,56vw,920px)] h-[clamp(500px,74vh,720px)]"
    >
      <div className="mc-odoo-banner">
        <h2>Odoo Online v20</h2>
        <label className="flex items-center gap-2 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={cfg.enabled}
            disabled={busy || odooProfileLoading}
            onChange={(e) => updateCfg({ enabled: e.target.checked })}
            className="size-3.5 accent-[#0078d7]"
          />
          <span className="font-semibold text-[11.5px]">
            {cfg.enabled ? 'Addon Enabled' : 'Enable Addon'}
          </span>
        </label>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-0.5 px-2 pt-1 border-b border-[#adadad] shrink-0">
        {(
          [
            ['addon', 'Connection & Job Options'],
            ['products', 'Board Import'],
            ['customers', 'Customer Import'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`px-3 py-1.5 text-[11.5px] border-t border-l border-r rounded-t-[3px] -mb-px cursor-pointer ${
              activeTab === id
                ? 'bg-[#f0f0f0] border-[#999] font-semibold text-[#111]'
                : 'bg-[#dcdcdc] border-[#bdbdbd] text-[#444] hover:bg-[#e5e5e5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
      {odooProfileError && !statusMsg && (
        <p role="alert" className="border border-[#dc2626] bg-[#fef2f2] p-2 text-[#991b1b]">{odooProfileError}</p>
      )}
        {statusMsg && (
          <div
            className={`px-3 py-2 rounded-[3px] border text-[11.5px] flex items-center gap-2 ${
              statusMsg.ok
                ? 'bg-[#f0fdf4] border-[#16a34a] text-[#14532d]'
                : 'bg-[#fef2f2] border-[#dc2626] text-[#991b1b]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg.text}</span>
          </div>
        )}

        {activeTab === 'addon' && (
          <>
          <fieldset disabled={busy || odooProfileLoading} className="min-w-0 space-y-2.5 border border-[#b8b8b8] p-2.5">
              <legend className="px-1">Connection</legend>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right text-[11px]">Odoo Server URL</label>
                <input
                  type="text"
                  value={cfg.serverUrl}
                  onChange={(e) => updateCfg({ serverUrl: e.target.value })}
                  placeholder="https://yourcompany.odoo.com"
                  className="col-span-9 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right text-[11px]">Database Name</label>
                <input
                  type="text"
                  value={cfg.database}
                  onChange={(e) => updateCfg({ database: e.target.value })}
                  placeholder={cfg.apiMode === 'json2' ? 'Optional for Odoo Online' : 'Enter the Odoo database name'}
                  className="col-span-9 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right text-[11px]">User Email</label>
                <input
                  type="text"
                  value={cfg.username}
                  onChange={(e) => updateCfg({ username: e.target.value })}
                  placeholder="sales@yourcompany.com"
                  className="col-span-9 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right text-[11px]">Odoo API Key</label>
                <div className="col-span-9 flex items-center gap-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={cfg.apiKey}
                    onChange={(e) => updateCfg({ apiKey: e.target.value })}
                    placeholder="Generated in Odoo → My Profile → Account Security"
                    className="flex-1 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="mc-odoo-button"
                    title={showKey ? 'Hide API Key' : 'Show API Key'}
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-3 text-right text-[11px]">API Protocol</label>
                <div className="col-span-9 flex items-center justify-between gap-2">
                  <select
                    value={cfg.apiMode}
                    onChange={(e) => updateCfg({ apiMode: e.target.value as 'json2' | 'jsonrpc' })}
                    className="h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                  >
                    <option value="json2">Odoo Online v20 JSON-2 (/json/2 — Recommended)</option>
                    <option value="jsonrpc">Legacy JSON-RPC (/jsonrpc)</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleTestConnection}
                    className="mc-odoo-button"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Test Connection
                  </button>
                </div>
              </div>
            </fieldset>

          <fieldset disabled={busy || odooProfileLoading} className="min-w-0 space-y-2.5 border border-[#b8b8b8] p-2.5">
              <legend className="px-1">Job Options</legend>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.autoSaveJobWithOdooName}
                  onChange={(e) => updateCfg({ autoSaveJobWithOdooName: e.target.checked })}
                />
                <span className="text-[11.5px]">
                  Auto-name & save job as <strong>Customer Name - 5th August - SO Number</strong> when linked to an Odoo Quotation
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.includeOptimisedPanelsLine}
                  onChange={(e) => updateCfg({ includeOptimisedPanelsLine: e.target.checked })}
                />
                <span className="text-[11.5px]">
                  Include <strong>Optimised Panels</strong> count-only line (price 0) in new draft quotations
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="odoo-default-template">Default quotation template</label>
                <select id="odoo-default-template" value={cfg.defaultQuotationTemplateId || ''}
                  onChange={event => updateCfg({ defaultQuotationTemplateId: Number(event.target.value) || undefined })}
                  className="mc-odoo-button">
                  <option value="">Use the Odoo default</option>
                  {cfg.defaultQuotationTemplateId && !templates.some(t => t.id === cfg.defaultQuotationTemplateId) && (
                    <option value={cfg.defaultQuotationTemplateId}>Saved template #{cfg.defaultQuotationTemplateId}</option>
                  )}
                  {templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
                </select>
                <button type="button" className="mc-odoo-button" disabled={!cfg.serverUrl || !cfg.apiKey}
                  onClick={() => void handleLoadTemplates()}>Load Quotation Templates</button>
              </div>

              <div className="grid grid-cols-12 items-center gap-2 pt-1">
                <label className="col-span-3 text-right text-[11px]">Grooving Service Name</label>
                <input
                  type="text"
                  value={cfg.groovingServiceName}
                  onChange={(e) => updateCfg({ groovingServiceName: e.target.value })}
                  className="col-span-3 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
                <label className="col-span-2 text-right text-[11px]">Cost / m</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={cfg.groovingCostPerMeter}
                  onChange={(e) =>
                    updateCfg({ groovingCostPerMeter: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="col-span-1 h-[23px] border border-[#7f9db9] px-1.5 text-[11.5px] bg-white"
                />
                <label className="col-span-2 text-right text-[11px]">Price / m</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={cfg.groovingPricePerMeter}
                  onChange={(e) =>
                    updateCfg({ groovingPricePerMeter: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="col-span-1 h-[23px] border border-[#7f9db9] px-1.5 text-[11.5px] bg-white"
                />
              </div>
            </fieldset>
          </>
        )}

        {activeTab === 'products' && (
          <section className="mc-odoo-panel flex flex-col" aria-label="Product import">
            <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
              <span>Products from Odoo</span>
              <div className="flex items-center gap-2">
              <button type="button" disabled={busy || !savedCfg.serverUrl || !savedCfg.apiKey} onClick={handleScanProducts} className="mc-odoo-button">
                  <RefreshCw className="size-3.5" />
                  Scan Odoo Boards
                </button>
                <button
                  type="button"
                  disabled={busy || !newBoards.length}
                  onClick={handleImportProductsFromOdoo}
                  className="mc-odoo-button mc-odoo-button-primary"
                >
                  <CloudDownload className="size-3.5" />
                  Import All ({newBoards.length})
                </button>
              </div>
            </div>
            <p className="m-2 text-[#444]">Import sheet materials from Goods / Boards.</p>
            <div className="mx-2 mb-2 max-h-[265px] overflow-auto border border-[#adadad] bg-white">
              <table className="w-full border-collapse text-left text-[11.5px]">
                <thead className="sticky top-0 border-b border-[#adadad] bg-[#f0f0f0]">
                  <tr>
                    <th scope="col" className="px-2 py-1 font-normal">Product Name</th>
                    <th scope="col" className="w-[130px] px-2 py-1 font-normal">Material Type</th>
                    <th scope="col" className="w-[130px] px-2 py-1 font-normal">Internal Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {newBoards.map((product) => (
                    <tr key={product.id} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                      <td className="px-2 py-1">{product.name}</td>
                      <td className="px-2 py-1">Sheet Material</td>
                      <td className="px-2 py-1">{product.default_code || '—'}</td>
                    </tr>
                  ))}
                  {!newBoards.length && (
                    <tr>
                      <td colSpan={3} className="px-2 py-6 text-center text-[#555]">
                    {productsLoaded ? 'No new boards to import.' : !savedCfg.apiKey || !savedCfg.serverUrl
                      ? 'Save an Odoo connection before scanning products.' : 'Scan Odoo Boards to preview the import.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {activeTab === 'customers' && (
          <section className="mc-odoo-panel" aria-label="Customer import">
            <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
              <span>Customers from Odoo</span>
              <div className="flex gap-2">
                <button type="button" disabled={busy || !savedCfg.serverUrl || !savedCfg.apiKey}
                  onClick={() => void handleScanCustomers()} className="mc-odoo-button">Scan Odoo Customers</button>
                <button type="button" disabled={busy || !newCustomers.length} onClick={handleImportCustomers}
                  className="mc-odoo-button mc-odoo-button-primary">Import Customers ({newCustomers.length})</button>
              </div>
            </div>
            <p className="m-2 text-[#444]">{odooCustomers ? `${newCustomers.length} new customers to import.` : 'Scan the saved Odoo connection to preview customers.'}</p>
            {newCustomers.length > 0 && <ul className="m-2 max-h-[265px] overflow-auto border bg-white">
              {newCustomers.slice(0, 50).map(customer => <li key={customer.id} className="border-b px-2 py-1">{customer.name}</li>)}
              {newCustomers.length > 50 && <li className="px-2 py-1">+ {newCustomers.length - 50} more</li>}
            </ul>}
          </section>
        )}
      </div>

      <div className="mc-odoo-footer justify-end">
        <span className="mr-auto text-[11px] text-[#555]">
          {odooProfileLoading ? 'Loading saved connection…' : hasChanges ? 'Unsaved changes' : ''}
        </span>
        <button
          type="button"
          onClick={() => void handleSaveConnection()}
          disabled={busy || odooProfileLoading}
          className="mc-odoo-button mc-odoo-button-primary"
        >
          Save Connection
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="mc-odoo-button min-w-[76px]"
        >
          Close
        </button>
      </div>
    </OdooDialog>
  );
};
