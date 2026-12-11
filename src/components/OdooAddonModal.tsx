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
import { OdooAddonSettings } from '../core/types';
import {
  fetchOdooProducts,
  normalizeOdooConnection,
  testOdooConnection,
} from '../core/odooClient';
import {
  areBoardsStrictlyCompatible,
  classifyOdooProduct,
  decomposeBoardName,
  odooEdgingRollToMaxCutName,
  OdooProductLite,
  parseEdgingAttributes,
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
    edgingMaterials,
    setEdgingMaterials,
  } = useProjectStore();

  const savedCfg = settings.odooAddon ?? DEFAULT_ODOO_ADDON_SETTINGS;
  const [cfg, setCfg] = useState<OdooAddonSettings>(savedCfg);

  const [activeTab, setActiveTab] = useState<'addon' | 'products'>('addon');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [odooProducts, setOdooProducts] = useState<OdooProductLite[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const hasChanges = JSON.stringify(cfg) !== JSON.stringify(savedCfg);

  useEffect(() => {
    if (!isOpen) return;
    setCfg(savedCfg);
    setProductsLoaded(false);
    setOdooProducts([]);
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

  // Preview new catalog entries without changing Odoo or MaxCut.
  const productDiff = useMemo(() => {
    if (!productsLoaded) {
      return {
        newBoardsFromOdoo: [] as OdooProductLite[],
        newEdgingFromOdoo: [] as Array<{ product: OdooProductLite; maxcutName: string; thicknessMm: number }>,
      };
    }

    const physicalOdooBoards = odooProducts.filter(
      (p) => p.type !== 'service' && classifyOdooProduct(p.name, p.categ_id ? p.categ_id[1] : '') === 'physical_board'
    );
    const odooEdgingRolls = odooProducts.filter(
      (p) => p.type !== 'service' && classifyOdooProduct(p.name, p.categ_id ? p.categ_id[1] : '') === 'edging_roll'
    );

    const newBoardsFromOdoo = physicalOdooBoards.filter((op) => {
      const opAttrs = decomposeBoardName(op.name);
      return !materials.some(
        (m) =>
          m.odooProductId === op.id ||
          areBoardsStrictlyCompatible(decomposeBoardName(m.name), opAttrs)
      );
    });

    const newEdgingFromOdoo = odooEdgingRolls
      .map((op) => {
        const converted = odooEdgingRollToMaxCutName(op.name);
        if (!converted) return null;
        const opAttrs = parseEdgingAttributes(op.name);
        const exists = edgingMaterials.some((em) => {
          if (em.odooProductId === op.id) return true;
          const emAttrs = parseEdgingAttributes(em.name);
          return emAttrs.color === opAttrs.color && emAttrs.widthMm === opAttrs.widthMm && emAttrs.thicknessMm === opAttrs.thicknessMm;
        });
        if (exists) return null;
        return { product: op, maxcutName: converted.name, thicknessMm: converted.thicknessMm };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return { newBoardsFromOdoo, newEdgingFromOdoo };
  }, [odooProducts, materials, edgingMaterials, productsLoaded]);
  const productsToImport = productDiff.newBoardsFromOdoo.length + productDiff.newEdgingFromOdoo.length;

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
      const prods = await fetchOdooProducts(savedCfg);
      setOdooProducts(prods);
      setProductsLoaded(true);
      setStatusMsg({
        ok: true,
        text: `Scanned ${prods.length} active products from Odoo.`,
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
    const addedSheets = productDiff.newBoardsFromOdoo.length;
    const addedEdging = productDiff.newEdgingFromOdoo.length;

    if (productDiff.newBoardsFromOdoo.length > 0) {
      setMaterials((prev) => [
        ...prev,
        ...productDiff.newBoardsFromOdoo.map((op) => {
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

    if (productDiff.newEdgingFromOdoo.length > 0) {
      setEdgingMaterials((prev) => [
        ...prev,
        ...productDiff.newEdgingFromOdoo.map((item) => {
          return {
            id: `edge-odoo-${item.product.id}`,
            name: item.maxcutName,
            code:
              typeof item.product.default_code === 'string'
                ? item.product.default_code
                : item.maxcutName.slice(0, 14),
            importCode:
              typeof item.product.default_code === 'string'
                ? item.product.default_code
                : undefined,
            odooProductId: item.product.id,
            thickness: item.thicknessMm / 25.4,
            displayThickness: item.thicknessMm / 25.4,
            rollLength: 15000 / 25.4,
            costPerFoot: (item.product.standard_price ?? 0) * 0.3048,
            costPerMeter: item.product.standard_price ?? 0,
            pricePerMeter: item.product.list_price ?? 0,
            wastagePercent: 5,
            color: '#d4a373',
          };
        }),
      ]);
    }

    setStatusMsg({
      ok: true,
      text: `Imported ${addedSheets} sheet material(s) and ${addedEdging} edging material(s) from Odoo.`,
    });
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
            ['products', 'Product Import'],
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
                  Include <strong>Optimised Panels</strong> count-only line (price 0) when sending to Odoo
                </span>
              </label>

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
                  Scan Odoo Products
                </button>
                <button
                  type="button"
                  disabled={busy || !productsToImport}
                  onClick={handleImportProductsFromOdoo}
                  className="mc-odoo-button mc-odoo-button-primary"
                >
                  <CloudDownload className="size-3.5" />
                  Import All ({productsToImport})
                </button>
              </div>
            </div>
            <p className="m-2 text-[#444]">Import new sheet materials and edging rolls from Odoo into MaxCut.</p>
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
                  {productDiff.newBoardsFromOdoo.map((product) => (
                    <tr key={product.id} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                      <td className="px-2 py-1">{product.name}</td>
                      <td className="px-2 py-1">Sheet Material</td>
                      <td className="px-2 py-1">{product.default_code || '—'}</td>
                    </tr>
                  ))}
                  {productDiff.newEdgingFromOdoo.map(({ product, maxcutName }) => (
                    <tr key={product.id} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                      <td className="px-2 py-1">{maxcutName}</td>
                      <td className="px-2 py-1">Edging Roll</td>
                      <td className="px-2 py-1">{product.default_code || '—'}</td>
                    </tr>
                  ))}
                  {!productsToImport && (
                    <tr>
                      <td colSpan={3} className="px-2 py-6 text-center text-[#555]">
                    {productsLoaded ? 'No new boards or edging rolls to import.' : !savedCfg.apiKey || !savedCfg.serverUrl
                      ? 'Save an Odoo connection before scanning products.' : 'Scan Odoo Products to preview the import.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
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
