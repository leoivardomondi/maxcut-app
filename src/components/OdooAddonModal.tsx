import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Eye,
  EyeOff,
  Lock,
  Plug,
  RefreshCw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { CustomerRecord, OdooAddonSettings } from '../core/types';
import {
  ensureOdooBoardProduct,
  fetchOdooBoardProducts,
  fetchOdooCustomers,
  fetchOdooEdgingProducts,
  normalizeOdooConnection,
  testOdooConnection,
} from '../core/odooClient';
import {
  areBoardsStrictlyCompatible,
  decomposeBoardName,
  matchBoardToOdooPhysicalBoard,
  odooEdgingRollToMaxCutName,
  OdooProductLite,
  parseEdgingAttributes,
} from '../core/odooProductClassifier';
import { OdooDialog } from './OdooDialog';
import { isDesktopHost } from '../core/desktopBridge';
import { DEFAULT_ODOO_ADDON_SETTINGS, hashOdooAdminPassword } from '../core/odooProfile';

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
  const [odooEdgingProducts, setOdooEdgingProducts] = useState<OdooProductLite[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [odooCustomers, setOdooCustomers] = useState<CustomerRecord[] | null>(null);
  const hasPassword = Boolean(savedCfg.adminPasswordHash);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const isLocked = hasPassword && !isUnlocked;
  const hasChanges = JSON.stringify(cfg) !== JSON.stringify(savedCfg);

  useEffect(() => {
    if (!isOpen) return;
    setCfg(savedCfg);
    setProductsLoaded(false);
    setOdooProducts([]);
    setOdooCustomers(null);
  }, [isOpen, savedCfg]);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMsg(null);
    setShowKey(false);
    setIsUnlocked(false);
    setUnlockPassword('');
    setUnlockError('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordMsg(null);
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
  const formatOdooEdging = (product: OdooProductLite): { maxcutName: string; thicknessMm: number; widthMm: number | null } | null => {
    const roll = odooEdgingRollToMaxCutName(product.name);
    if (roll) {
      return { maxcutName: roll.name, thicknessMm: roll.thicknessMm, widthMm: roll.widthMm };
    }
    const parsed = parseEdgingAttributes(product.name);
    if (!parsed.color) return null;
    const colorTitle = parsed.color
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const thicknessMm = parsed.thicknessMm ?? 1;
    const widthSuffix = parsed.widthMm ? ` ${parsed.widthMm}mm` : '';
    return {
      maxcutName: `${colorTitle} ${thicknessMm}mm${widthSuffix}`,
      thicknessMm,
      widthMm: parsed.widthMm,
    };
  };
  const edgingAlreadyPresent = (product: OdooProductLite, library: typeof edgingMaterials) => {
    const formatted = formatOdooEdging(product);
    const parsed = parseEdgingAttributes(product.name);
    const normFormatted = (formatted?.maxcutName || product.name).trim().toLowerCase();
    return library.some((edge) => {
      if (edge.odooProductId === product.id) return true;
      if (edge.name.trim().toLowerCase() === normFormatted) return true;
      const existingParsed = parseEdgingAttributes(edge.name);
      const existingThick = existingParsed.thicknessMm ?? Math.round(edge.thickness * 25.4 * 10) / 10;
      const existingWidth = existingParsed.widthMm ?? null;
      return Boolean(
        parsed.color &&
        existingParsed.color === parsed.color &&
        (parsed.thicknessMm === null || existingThick === parsed.thicknessMm) &&
        (parsed.widthMm ?? null) === existingWidth
      );
    });
  };
  const newBoards = useMemo(
    () =>
      odooProducts
        .filter(product => !boardAlreadyPresent(product, materials))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [odooProducts, materials]
  );
  const newEdging = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ product: OdooProductLite; maxcutName: string; thicknessMm: number; widthMm: number | null }> = [];
    for (const product of odooEdgingProducts) {
      if (edgingAlreadyPresent(product, edgingMaterials)) continue;
      const formatted = formatOdooEdging(product);
      if (!formatted) continue;
      const key = formatted.maxcutName.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ product, ...formatted });
    }
    return out.sort((a, b) => a.maxcutName.localeCompare(b.maxcutName, undefined, { sensitivity: 'base' }));
  }, [odooEdgingProducts, edgingMaterials]);
  const maxcutBoardsToExport = useMemo(() => {
    if (!productsLoaded) return [];
    return materials
      .filter((m) => {
        if (/\(copy\)\s*$/i.test(m.name)) return false;
        if (m.odooProductId && odooProducts.some((p) => p.id === m.odooProductId)) return false;
        const thickMm = m.thickness > 0 ? Math.round(m.thickness * 25.4 * 10) / 10 : null;
        return !matchBoardToOdooPhysicalBoard(m.name, thickMm, odooProducts);
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [materials, odooProducts, productsLoaded]);
  const newCustomers = useMemo(() => {
    const known = new Set(customers.map(customer => customer.odooPartnerId));
    return (odooCustomers || [])
      .filter(customer => !known.has(customer.odooPartnerId))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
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
      const [prods, edgings] = await Promise.all([
        fetchOdooBoardProducts(savedCfg),
        fetchOdooEdgingProducts(savedCfg).catch(() => [] as OdooProductLite[]),
      ]);
      setOdooProducts(prods);
      setOdooEdgingProducts(edgings);
      setProductsLoaded(true);
      setStatusMsg({
        ok: true,
        text: `Scanned ${prods.length} active Goods / Boards and ${edgings.length} edging product(s) from Odoo.`,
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
            needsGrainConfirmation: true,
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

    if (newEdging.length > 0) {
      // Never overwrite existing edging materials — only append unmatched new ones in MaxCut format.
      setEdgingMaterials((prev) => [
        ...prev,
        ...newEdging
          .filter((item) => !edgingAlreadyPresent(item.product, prev))
          .map(({ product: op, maxcutName, thicknessMm, widthMm }) => {
            const costM = op.standard_price ?? 0;
            const priceM = op.list_price ?? costM;
            return {
              id: `edge-odoo-${op.id}`,
              name: maxcutName,
              code: typeof op.default_code === 'string' && op.default_code.trim() ? op.default_code.trim() : maxcutName.slice(0, 12),
              importCode: typeof op.default_code === 'string' ? op.default_code : undefined,
              odooProductId: op.id,
              thickness: thicknessMm / 25.4,
              displayThickness: thicknessMm / 25.4,
              width: (widthMm ?? 22) / 25.4,
              rollLength: 100000 / 25.4,
              costPerMeter: costM,
              pricePerMeter: priceM,
              costPerFoot: costM * 0.3048,
              pricePerFoot: priceM * 0.3048,
              wastagePercent: 10,
              sellMethod: 'linear' as const,
              taxApply1: true,
              color: '#f6f195',
            };
          }),
      ]);
    }

    setStatusMsg({
      ok: true,
      text: `Imported ${newBoards.length} sheet material(s) and ${newEdging.length} new edging material(s) from Odoo (existing edging preserved).`,
    });
  };

  const handleExportBoardsToOdoo = async () => {
    if (!maxcutBoardsToExport.length) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const currentOdooBoards = [...odooProducts];
      let createdCount = 0;
      let linkedCount = 0;
      let createdServices = 0;
      let createdBoms = 0;
      const linkedIds = new Map<string, { productId: number; serviceId?: number }>();

      for (const mat of maxcutBoardsToExport) {
        const res = await ensureOdooBoardProduct(savedCfg, mat, currentOdooBoards);
        linkedIds.set(mat.id, { productId: res.product.id, serviceId: res.serviceProduct?.id });
        if (res.status === 'created') {
          createdCount++;
          currentOdooBoards.push(res.product);
        } else {
          linkedCount++;
        }
        if (res.serviceCreated) createdServices++;
        if (res.bomCreated) createdBoms++;
      }

      setOdooProducts(currentOdooBoards);
      if (linkedIds.size > 0) {
        setMaterials((prev) =>
          prev.map((m) => {
            const link = linkedIds.get(m.id);
            if (!link) return m;
            return {
              ...m,
              odooProductId: link.productId,
              ...(link.serviceId ? { odooServiceProductId: link.serviceId } : {}),
            };
          })
        );
      }
      setStatusMsg({
        ok: true,
        text: `Exported ${createdCount} new board(s)${createdServices ? `, ${createdServices} cutting service(s)` : ''}${createdBoms ? `, ${createdBoms} BoM(s)` : ''} to Odoo${linkedCount > 0 ? ` and linked ${linkedCount} existing match(es)` : ''}.`,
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

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword) {
      setUnlockError('Enter the Odoo Addon password.');
      return;
    }
    const enteredHash = await hashOdooAdminPassword(unlockPassword);
    if (enteredHash === savedCfg.adminPasswordHash) {
      setIsUnlocked(true);
      setUnlockPassword('');
      setUnlockError('');
    } else {
      setUnlockError('Incorrect password. Access denied.');
    }
  };

  const handleSetPassword = async () => {
    setPasswordMsg(null);
    if (newPassword.length < 4) {
      setPasswordMsg({ ok: false, text: 'Password must be at least 4 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ ok: false, text: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    try {
      const hash = await hashOdooAdminPassword(newPassword);
      const nextCfg = { ...cfg, adminPasswordHash: hash };
      await saveOdooAddon(nextCfg);
      setCfg(nextCfg);
      setIsUnlocked(true);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({ ok: true, text: 'Odoo Addon password protection enabled. Settings will require this password on next open.' });
    } catch (error) {
      setPasswordMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePassword = async () => {
    setBusy(true);
    setPasswordMsg(null);
    try {
      const { adminPasswordHash: _removed, ...rest } = cfg;
      await saveOdooAddon(rest);
      setCfg(rest);
      setPasswordMsg({ ok: true, text: 'Odoo Addon password protection removed.' });
    } catch (error) {
      setPasswordMsg({ ok: false, text: error instanceof Error ? error.message : String(error) });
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

  if (isLocked) {
    return (
      <OdooDialog
        title="Odoo Addon — Protected"
        icon={<Lock className="size-3.5 text-[#714B67]" />}
        onClose={onClose}
        sizeClassName="w-[440px] max-w-[94vw]"
      >
        <div className="mc-odoo-banner">
          <h2>Odoo Addon Locked</h2>
        </div>
        <form onSubmit={(e) => void handleUnlock(e)} className="p-4 space-y-3 text-[12px]">
          <div className="flex items-start gap-2.5 text-[#333]">
            <ShieldCheck className="w-5 h-5 text-[#714B67] shrink-0 mt-0.5" />
            <p className="leading-snug">
              Odoo API credentials, enable/disable controls, and sync settings are password-protected. Enter the admin password to view or edit.
            </p>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#333]">Admin Password</label>
            <input
              type="password"
              autoFocus
              value={unlockPassword}
              onChange={(e) => {
                setUnlockPassword(e.target.value);
                setUnlockError('');
              }}
              placeholder="Enter password…"
              className="w-full h-[28px] border border-[#7f9db9] bg-white px-2 text-[12px] focus:border-[#714B67] outline-none"
            />
          </div>
          {unlockError && (
            <p role="alert" className="text-[11.5px] text-[#991b1b] font-medium">
              {unlockError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#d8d8d8]">
            <button
              type="button"
              onClick={onClose}
              className="mc-odoo-button min-w-[74px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-[26px] px-3.5 rounded-[3px] border border-[#5a3952] bg-[#714B67] hover:bg-[#5f3d56] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              Unlock
            </button>
          </div>
        </form>
      </OdooDialog>
    );
  }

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
            ['products', 'Board Sync (2-Way)'],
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

            <fieldset disabled={busy || odooProfileLoading} className="min-w-0 space-y-2 border border-[#b8b8b8] p-2.5">
              <legend className="px-1 flex items-center gap-1">
                <Lock className="w-3 h-3 text-[#714B67]" />
                Admin Password Protection
              </legend>
              <p className="text-[11px] text-[#444]">
                {hasPassword
                  ? 'Password protection is active. Anyone opening Odoo Addon settings must enter the password to view, disable, or edit.'
                  : 'Set a password to prevent unauthorized users from viewing API keys, disabling the addon, or changing Odoo settings.'}
              </p>
              <div className="grid grid-cols-12 items-center gap-2">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={hasPassword ? 'New password (min 4 chars)' : 'Set password (min 4 chars)'}
                  className="col-span-4 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm password"
                  className="col-span-4 h-[23px] border border-[#7f9db9] px-2 text-[11.5px] bg-white"
                />
                <div className="col-span-4 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !newPassword}
                    onClick={() => void handleSetPassword()}
                    className="h-[24px] px-2.5 rounded-[2px] border border-[#5a3952] bg-[#714B67] hover:bg-[#5f3d56] disabled:bg-[#c3b1bf] disabled:border-[#b39fae] text-white text-[11px] font-medium cursor-pointer"
                  >
                    {hasPassword ? 'Change' : 'Set Password'}
                  </button>
                  {hasPassword && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemovePassword()}
                      className="mc-odoo-button text-[#991b1b]"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {passwordMsg && (
                <p className={`text-[11px] ${passwordMsg.ok ? 'text-[#166534]' : 'text-[#991b1b]'}`}>
                  {passwordMsg.text}
                </p>
              )}
            </fieldset>
          </>
        )}

        {activeTab === 'products' && (
          <section className="mc-odoo-panel flex flex-col gap-2" aria-label="Two-way board sync">
            <div className="mc-odoo-panel-heading flex flex-wrap items-center justify-between gap-2">
              <span>2-Way Sheet Board Sync (MaxCut ↔ Odoo Goods / Boards)</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={busy || !savedCfg.serverUrl || !savedCfg.apiKey} onClick={handleScanProducts} className="mc-odoo-button">
                  <RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Scan Odoo Boards
                </button>
                <button
                  type="button"
                  disabled={busy || !maxcutBoardsToExport.length}
                  onClick={() => void handleExportBoardsToOdoo()}
                  className="mc-odoo-button mc-odoo-button-primary"
                >
                  <CloudUpload className="size-3.5" />
                  Export to Odoo ({maxcutBoardsToExport.length})
                </button>
                <button
                  type="button"
                  disabled={busy || (!newBoards.length && !newEdging.length)}
                  onClick={handleImportProductsFromOdoo}
                  className="mc-odoo-button"
                >
                  <CloudDownload className="size-3.5" />
                  Import from Odoo ({newBoards.length + newEdging.length})
                </button>
              </div>
            </div>
            <p className="mx-2 text-[11px] text-[#444]">
              Boards created or duplicated in MaxCut are checked against Odoo by <strong>color/name, substrate, and thickness</strong> before creation. Boards imported from Odoo will prompt for <strong>grain direction</strong> before use in a job.
            </p>
            <div className="mx-2 mb-2 grid grid-cols-2 gap-2">
              <div className="border border-[#adadad] bg-white flex flex-col max-h-[245px]">
                <div className="px-2 py-1 text-[11px] font-semibold bg-[#f0f0f0] border-b border-[#adadad]">
                  MaxCut → Odoo (Not yet in Odoo: {maxcutBoardsToExport.length})
                </div>
                <div className="overflow-auto flex-1">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <tbody>
                      {maxcutBoardsToExport.map((mat) => (
                        <tr key={mat.id} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                          <td className="px-2 py-1">{mat.name}</td>
                          <td className="px-2 py-1 text-right text-[#555] whitespace-nowrap">
                            {Math.round(mat.thickness * 25.4 * 10) / 10} mm · {mat.hasGrain ? 'Grain' : 'No Grain'}
                          </td>
                        </tr>
                      ))}
                      {!maxcutBoardsToExport.length && (
                        <tr>
                          <td colSpan={2} className="px-2 py-5 text-center text-[#555]">
                            {productsLoaded ? 'All MaxCut boards already exist in Odoo.' : 'Click Scan Odoo Boards to compare.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border border-[#adadad] bg-white flex flex-col max-h-[245px]">
                <div className="px-2 py-1 text-[11px] font-semibold bg-[#f0f0f0] border-b border-[#adadad]">
                  Odoo → MaxCut (New: {newBoards.length} boards, {newEdging.length} edging)
                </div>
                <div className="overflow-auto flex-1">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <tbody>
                      {newBoards.map((product) => (
                        <tr key={`board-${product.id}`} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                          <td className="px-2 py-1">{product.name}</td>
                          <td className="px-2 py-1 text-right text-[#555] whitespace-nowrap">{product.default_code || 'Board'}</td>
                        </tr>
                      ))}
                      {newEdging.map((item) => (
                        <tr key={`edge-${item.product.id}`} className="border-b border-[#ebebeb] hover:bg-[#e5f1fb]">
                          <td className="px-2 py-1">{item.maxcutName}</td>
                          <td className="px-2 py-1 text-right text-[#555] whitespace-nowrap">Edging</td>
                        </tr>
                      ))}
                      {!newBoards.length && !newEdging.length && (
                        <tr>
                          <td colSpan={2} className="px-2 py-5 text-center text-[#555]">
                            {productsLoaded ? 'No new boards or edging to import from Odoo.' : 'Click Scan Odoo Boards to compare.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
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
