import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  FileSpreadsheet,
  MinusCircle,
  PlusCircle,
  Trash2,
  X,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';
import { parseCurrencyInput } from '../core/currency';
import {
  EdgingMaterial,
  HardwareCatalogItem,
  LabourCalcMode,
  LabourCatalogItem,
  SheetMaterial,
  SheetSubSize,
} from '../core/types';
import { ExportCsvModal } from './ExportCsvModal';
import { ImportCsvModal } from './ImportCsvModal';
import { MaxCutMessageBox, MaxCutMessageIcon } from './MaxCutMessageBox';
import { exportMaterialsToCsv, importEdgingFromCsv, importMaterialsFromCsv } from '../core/maxcutCsv';
import { ensureOdooBoardProduct } from '../core/odooClient';
import {
  enqueueOdooOfflineAction,
  isLikelyOfflineError,
  loadCachedOdooProducts,
  saveCachedOdooProducts,
} from '../core/odooOfflineQueue';

export type MaterialDialogSection = 'sheets' | 'edging' | 'hardware' | 'labour' | 'settings';

interface MaterialsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: MaterialDialogSection;
  initialSheetMaterialId?: string;
}

const EdgingRollIcon: React.FC = () => (
  <span className="inline-block w-2.5 h-3.5 rounded-full border border-[#333] bg-gradient-to-b from-white to-[#bdbdbd] shrink-0" />
);

const SheetPanelIcon: React.FC<{ color?: string }> = ({ color = '#b84a00' }) => (
  <span
    className="inline-block w-3 h-3.5 rounded-[1px] border border-[#111] shrink-0"
    style={{ backgroundColor: color }}
  />
);

const HardwareIcon: React.FC = () => (
  <span className="inline-block w-3 h-3 rounded-full border border-[#475569] bg-gradient-to-b from-[#e2e8f0] to-[#94a3b8] shrink-0" />
);

const LabourIcon: React.FC = () => (
  <span className="inline-block w-3 h-3 rounded-[2px] border border-[#1d4ed8] bg-[#bfdbfe] shrink-0" />
);

export const MaterialsDialog: React.FC<MaterialsDialogProps> = ({
  isOpen,
  onClose,
  initialSection = 'sheets',
  initialSheetMaterialId,
}) => {
  const {
    unit,
    settings,
    panels,
    materials,
    setMaterials,
    edgingMaterials,
    setEdgingMaterials,
    hardwareCatalog,
    setHardwareCatalog,
    labourCatalog,
    setLabourCatalog,
  } = useProjectStore();

  const normalizedInitial: 'sheets' | 'edging' | 'hardware' | 'labour' =
    initialSection === 'settings' ? 'sheets' : initialSection;

  const [section, setSection] = useState<'sheets' | 'edging' | 'hardware' | 'labour'>(normalizedInitial);
  const [selectedId, setSelectedId] = useState<string>('');
  const [filterText, setFilterText] = useState('');
  const [importExportMenuOpen, setImportExportMenuOpen] = useState(false);
  const [exportCsvOpen, setExportCsvOpen] = useState(false);
  const [importCsvOpen, setImportCsvOpen] = useState(false);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'add' | 'edit'>('edit');
  const [editingTargetId, setEditingTargetId] = useState<string>('');
  const openedSheetMaterialRef = useRef<string>();
  const duplicatedSheetIdsRef = useRef<Set<string>>(new Set());
  const [odooSyncNotice, setOdooSyncNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [sortCol, setSortCol] = useState<'code' | 'name' | 'metric' | null>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [colWidths, setColWidths] = useState<{ code: number; name: number; metric: number }>({
    code: 112,
    name: 360,
    metric: 112,
  });

  const startColResize = (col: 'code' | 'name' | 'metric', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[col];
    const onMove = (mv: MouseEvent) => {
      const next = Math.max(48, startW + (mv.clientX - startX));
      setColWidths((prev) => ({ ...prev, [col]: next }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSortClick = (col: 'code' | 'name' | 'metric') => {
    if (sortCol !== col) {
      setSortCol(col);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
    }
  };

  const renderSortArrow = (col: 'code' | 'name' | 'metric') => {
    if (sortCol !== col) return null;
    return (
      <span className="ml-1 text-[9px] text-[#666]">
        {sortDir === 'asc' ? '▼' : '▲'}
      </span>
    );
  };

  // Shared fields
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    message: string;
    icon: MaxCutMessageIcon;
    targetSection: 'sheets' | 'edging' | 'hardware' | 'labour';
    targetId?: string;
    deleteAll?: boolean;
    step?: 1 | 2;
    confirmLabel?: string;
    cancelLabel?: string;
  } | null>(null);
  const [editName, setEditName] = useState('');
  const [editShortName, setEditShortName] = useState('');
  const [editImportCode, setEditImportCode] = useState('');
  const [editMaterialTag, setEditMaterialTag] = useState('');
  const [editSupplier, setEditSupplier] = useState('');
  const [editProductUrl, setEditProductUrl] = useState('');
  const [editReportTags, setEditReportTags] = useState<string[]>([]);
  const [addingTag, setAddingTag] = useState(false);
  const [newTagText, setNewTagText] = useState('');
  const [editColor, setEditColor] = useState('#b84a00');
  const [editTax1, setEditTax1] = useState(true);
  const [editTax2, setEditTax2] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [previewImageDataUrl, setPreviewImageDataUrl] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Sheet fields
  const [editSheetLengthText, setEditSheetLengthText] = useState('2440 mm');
  const [editSheetWidthText, setEditSheetWidthText] = useState('1220 mm');
  const [editSheetThicknessText, setEditSheetThicknessText] = useState('18 mm');
  const [editSheetKerfText, setEditSheetKerfText] = useState('3.5 mm');
  const [editOverrideKerf, setEditOverrideKerf] = useState(false);
  const [editOverrideTrim, setEditOverrideTrim] = useState(false);
  const [editTrimTopText, setEditTrimTopText] = useState('0 mm');
  const [editTrimBottomText, setEditTrimBottomText] = useState('0 mm');
  const [editTrimLeftText, setEditTrimLeftText] = useState('0 mm');
  const [editTrimRightText, setEditTrimRightText] = useState('0 mm');
  const [editSheetHasGrain, setEditSheetHasGrain] = useState(true);
  const [editChargePerMeter, setEditChargePerMeter] = useState(true);
  const [editCuttingCostPerMeter, setEditCuttingCostPerMeter] = useState('0');
  const [editCuttingPricePerMeter, setEditCuttingPricePerMeter] = useState('0');
  const [editChargePerSheet, setEditChargePerSheet] = useState(false);
  const [editCuttingCostPerSheet, setEditCuttingCostPerSheet] = useState('0');
  const [editCuttingPricePerSheet, setEditCuttingPricePerSheet] = useState('0');
  const [editChargePerCut, setEditChargePerCut] = useState(false);
  const [editCuttingCostPerCut, setEditCuttingCostPerCut] = useState('0');
  const [editCuttingPricePerCut, setEditCuttingPricePerCut] = useState('0');
  const [editExcludeTrimFromCutting, setEditExcludeTrimFromCutting] = useState(false);
  const [editSubSizes, setEditSubSizes] = useState<SheetSubSize[]>([]);
  const [selectedSubSizeId, setSelectedSubSizeId] = useState<string>('');
  const [subSizeEditorOpen, setSubSizeEditorOpen] = useState(false);
  const [editSubSizeMethod, setEditSubSizeMethod] = useState<'last_sheet_only' | 'minimize_wastage'>('last_sheet_only');
  const [newSubLen, setNewSubLen] = useState('1220 mm');
  const [newSubWid, setNewSubWid] = useState('1220 mm');
  const [newSubQty, setNewSubQty] = useState('');

  // Edging fields
  const [editRollLengthText, setEditRollLengthText] = useState('150000 mm');
  const [editEdgingWidthText, setEditEdgingWidthText] = useState('22 mm');
  const [editOptThicknessText, setEditOptThicknessText] = useState('1 mm');
  const [editDispThicknessText, setEditDispThicknessText] = useState('1 mm');
  const [editWastagePerEdging, setEditWastagePerEdging] = useState(0);
  const [editApplyEdgingCharge, setEditApplyEdgingCharge] = useState(false);
  const [editMachiningCost, setEditMachiningCost] = useState('0');
  const [editMachiningPrice, setEditMachiningPrice] = useState('0');

  // Hardware & Labour fields
  const [editUnitDescription, setEditUnitDescription] = useState('each');
  const [editLabourCalcMode, setEditLabourCalcMode] = useState<LabourCalcMode>('per_hour');

  // Pricing fields
  const [editCostPerUnit, setEditCostPerUnit] = useState('0');
  const [editPricePerUnit, setEditPricePerUnit] = useState('0');
  const [editCostPerFull, setEditCostPerFull] = useState('0');
  const [editPricePerFull, setEditPricePerFull] = useState('0');
  const [editWastagePercent, setEditWastagePercent] = useState(10);
  const [editSellMethod, setEditSellMethod] = useState<'full' | 'unit'>('full');

  useEffect(() => {
    if (!isOpen) return;
    const nextSec = initialSection === 'settings' ? 'sheets' : initialSection;
    setSection(nextSec);
    setFilterText('');
    setEditorOpen(false);
    setImportExportMenuOpen(false);
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!isOpen) return;
    if (section === 'sheets') setSelectedId(materials[0]?.id || '');
    else if (section === 'edging') setSelectedId(edgingMaterials[0]?.id || '');
    else if (section === 'hardware') setSelectedId(hardwareCatalog[0]?.id || '');
    else setSelectedId(labourCatalog[0]?.id || '');
  }, [isOpen, section]);

  const filteredSheets = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? materials.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.code || '').toLowerCase().includes(q) ||
            (m.supplier || '').toLowerCase().includes(q) ||
            (m.materialTag || '').toLowerCase().includes(q)
        )
      : [...materials];
    const activeCol = sortCol || 'name';
    const activeDir = sortCol ? sortDir : 'asc';
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (activeCol === 'code') cmp = (a.code || '').localeCompare(b.code || '', undefined, { sensitivity: 'base' });
      else if (activeCol === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      else if (activeCol === 'metric') cmp = a.thickness - b.thickness;
      return activeDir === 'asc' ? cmp : -cmp;
    });
  }, [materials, filterText, sortCol, sortDir]);

  const filteredEdging = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? edgingMaterials.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.code || '').toLowerCase().includes(q) ||
            (m.supplier || '').toLowerCase().includes(q)
        )
      : [...edgingMaterials];
    const activeCol = sortCol || 'name';
    const activeDir = sortCol ? sortDir : 'asc';
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (activeCol === 'code') cmp = (a.code || '').localeCompare(b.code || '', undefined, { sensitivity: 'base' });
      else if (activeCol === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      else if (activeCol === 'metric') cmp = a.thickness - b.thickness;
      return activeDir === 'asc' ? cmp : -cmp;
    });
  }, [edgingMaterials, filterText, sortCol, sortDir]);

  const filteredHardware = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? hardwareCatalog.filter(
          (h) =>
            h.name.toLowerCase().includes(q) ||
            (h.code || '').toLowerCase().includes(q) ||
            (h.supplier || '').toLowerCase().includes(q)
        )
      : [...hardwareCatalog];
    const activeCol = sortCol || 'name';
    const activeDir = sortCol ? sortDir : 'asc';
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (activeCol === 'code') cmp = (a.code || '').localeCompare(b.code || '', undefined, { sensitivity: 'base' });
      else if (activeCol === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      else if (activeCol === 'metric') cmp = a.pricePerUnit - b.pricePerUnit;
      return activeDir === 'asc' ? cmp : -cmp;
    });
  }, [hardwareCatalog, filterText, sortCol, sortDir]);

  const filteredLabour = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? labourCatalog.filter(
          (l) => l.name.toLowerCase().includes(q) || (l.code || '').toLowerCase().includes(q)
        )
      : [...labourCatalog];
    const activeCol = sortCol || 'name';
    const activeDir = sortCol ? sortDir : 'asc';
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (activeCol === 'code') cmp = (a.code || '').localeCompare(b.code || '', undefined, { sensitivity: 'base' });
      else if (activeCol === 'name') cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      else if (activeCol === 'metric') cmp = a.pricePerUnit - b.pricePerUnit;
      return activeDir === 'asc' ? cmp : -cmp;
    });
  }, [labourCatalog, filterText, sortCol, sortDir]);

  const openEditorForAdd = () => {
    setEditorMode('add');
    setEditingTargetId('');
    setSelectedSubSizeId('');
    setSubSizeEditorOpen(false);
    setAddingTag(false);
    setNewTagText('');
    setEditName('');
    setEditShortName('');
    setEditImportCode('');
    setEditMaterialTag('');
    setEditSupplier('');
    setEditProductUrl('');
    setEditReportTags([]);
    setEditTax1(true);
    setEditTax2(false);
    setEditNotes('');
    setPreviewImageDataUrl(null);

    if (section === 'sheets') {
      setEditColor('#b84a00');
      setEditSheetLengthText(formatDimension(2440 / 25.4, unit, true));
      setEditSheetWidthText(formatDimension(1220 / 25.4, unit, true));
      setEditSheetThicknessText(formatDimension(18 / 25.4, unit, true));
      setEditSheetKerfText(formatDimension(3.5 / 25.4, unit, true));
      setEditOverrideKerf(false);
      setEditOverrideTrim(false);
      setEditTrimTopText(formatDimension(0, unit, true));
      setEditTrimBottomText(formatDimension(0, unit, true));
      setEditTrimLeftText(formatDimension(0, unit, true));
      setEditTrimRightText(formatDimension(0, unit, true));
      setEditSheetHasGrain(true);
      setEditCostPerFull('0.00');
      setEditPricePerFull('0.00');
      setEditCostPerUnit('0.00');
      setEditPricePerUnit('0.00');
      setEditWastagePercent(0);
      setEditSellMethod('unit');
      setEditChargePerMeter(true);
      setEditCuttingCostPerMeter('0.00');
      setEditCuttingPricePerMeter('0.00');
      setEditChargePerSheet(false);
      setEditCuttingCostPerSheet('0.00');
      setEditCuttingPricePerSheet('0.00');
      setEditChargePerCut(false);
      setEditCuttingCostPerCut('0.00');
      setEditCuttingPricePerCut('0.00');
      setEditExcludeTrimFromCutting(false);
      setEditSubSizes([]);
      setEditSubSizeMethod('last_sheet_only');
    } else if (section === 'edging') {
      setEditColor('#f6f195');
      setEditRollLengthText(formatDimension(150000 / 25.4, unit, true));
      setEditEdgingWidthText(formatDimension(22 / 25.4, unit, true));
      setEditOptThicknessText(formatDimension(1 / 25.4, unit, true));
      setEditDispThicknessText(formatDimension(1 / 25.4, unit, true));
      setEditCostPerUnit('0.00');
      setEditPricePerUnit('0.00');
      setEditCostPerFull('0.00');
      setEditPricePerFull('0.00');
      setEditWastagePercent(0);
      setEditWastagePerEdging(0);
      setEditApplyEdgingCharge(false);
      setEditSellMethod('unit');
      setEditMachiningCost('0.00');
      setEditMachiningPrice('0.00');
    } else if (section === 'hardware') {
      setEditUnitDescription('each');
      setEditCostPerUnit('0');
      setEditPricePerUnit('0');
      setEditMachiningCost('0');
      setEditMachiningPrice('0');
    } else {
      setEditUnitDescription('hours');
      setEditLabourCalcMode('per_hour');
      setEditCostPerUnit('0');
      setEditPricePerUnit('0');
    }
    setEditorOpen(true);
  };

  const openEditorForItem = (idOverride?: string) => {
    const targetId = idOverride || selectedId;
    setEditorMode('edit');
    setEditingTargetId(targetId);
    setSelectedSubSizeId('');
    setSubSizeEditorOpen(false);
    setAddingTag(false);
    setNewTagText('');

    if (section === 'sheets') {
      const m = materials.find((x) => x.id === targetId);
      if (!m) return;
      setEditName(m.name);
      setEditShortName(m.code || '');
      setEditImportCode(m.importCode || '');
      setEditMaterialTag(m.materialTag || '');
      setEditSupplier(m.supplier || '');
      setEditProductUrl(m.productUrl || '');
      setEditReportTags(m.reportTags ? [...m.reportTags] : []);
      setEditColor(m.color || '#b84a00');
      setEditTax1(m.taxApply1 !== false);
      setEditTax2(Boolean(m.taxApply2));
      setPreviewImageDataUrl(m.previewImageDataUrl || null);
      setEditSheetLengthText(formatDimension(m.length, unit, true));
      setEditSheetWidthText(formatDimension(m.width, unit, true));
      setEditSheetThicknessText(formatDimension(m.thickness, unit, true));
      setEditSheetKerfText(formatDimension(m.kerf, unit, true));
      setEditOverrideKerf(Boolean(m.overrideKerf));
      setEditOverrideTrim(Boolean(m.overrideTrim));
      setEditTrimTopText(formatDimension(m.trimTop || 0, unit, true));
      setEditTrimBottomText(formatDimension(m.trimBottom || 0, unit, true));
      setEditTrimLeftText(formatDimension(m.trimLeft || 0, unit, true));
      setEditTrimRightText(formatDimension(m.trimRight || 0, unit, true));
      setEditSheetHasGrain(m.hasGrain);
      setEditCostPerFull(String(m.costPerSheet ?? 0));
      setEditPricePerFull(String(m.pricePerSheet ?? m.costPerSheet ?? 0));
      setEditCostPerUnit(String(m.costPerSqm ?? 0));
      setEditPricePerUnit(String(m.pricePerSqm ?? 0));
      setEditWastagePercent(m.wastagePercent ?? 0);
      setEditSellMethod(m.sellMethod === 'area' ? 'unit' : 'full');
      setEditChargePerMeter(m.chargePerMeter ?? m.cuttingChargeMode !== 'per_sheet');
      setEditCuttingCostPerMeter(String(m.cuttingCostPerMeter ?? (m.cuttingChargeMode === 'per_meter' ? m.cuttingCost ?? 0 : 0)));
      setEditCuttingPricePerMeter(String(m.cuttingPricePerMeter ?? (m.cuttingChargeMode === 'per_meter' ? m.cuttingPrice ?? 0 : 0)));
      setEditChargePerSheet(m.chargePerSheet ?? m.cuttingChargeMode === 'per_sheet');
      setEditCuttingCostPerSheet(String(m.cuttingCostPerSheet ?? (m.cuttingChargeMode === 'per_sheet' ? m.cuttingCost ?? 0 : 0)));
      setEditCuttingPricePerSheet(String(m.cuttingPricePerSheet ?? (m.cuttingChargeMode === 'per_sheet' ? m.cuttingPrice ?? 0 : 0)));
      setEditChargePerCut(m.chargePerCut ?? m.cuttingChargeMode === 'per_cut');
      setEditCuttingCostPerCut(String(m.cuttingCostPerCut ?? (m.cuttingChargeMode === 'per_cut' ? m.cuttingCost ?? 0 : 0)));
      setEditCuttingPricePerCut(String(m.cuttingPricePerCut ?? (m.cuttingChargeMode === 'per_cut' ? m.cuttingPrice ?? 0 : 0)));
      setEditExcludeTrimFromCutting(Boolean(m.excludeTrimFromCuttingPrice));
      setEditSubSizes(m.subSizes ? [...m.subSizes] : []);
      setEditSubSizeMethod(m.subSizeMethod || 'last_sheet_only');
      setEditorOpen(true);
    } else if (section === 'edging') {
      const e = edgingMaterials.find((x) => x.id === targetId);
      if (!e) return;
      setEditName(e.name);
      setEditShortName(e.code || '');
      setEditImportCode(e.importCode || '');
      setEditMaterialTag(e.materialTag || '');
      setEditSupplier(e.supplier || '');
      setEditProductUrl(e.productUrl || '');
      setEditReportTags(e.reportTags ? [...e.reportTags] : []);
      setEditColor(e.color || '#f6f195');
      setEditTax1(e.taxApply1 !== false);
      setEditTax2(Boolean(e.taxApply2));
      setPreviewImageDataUrl(e.previewImageDataUrl || null);
      setEditRollLengthText(formatDimension(e.rollLength || 150000 / 25.4, unit, true));
      setEditEdgingWidthText(formatDimension(e.width || 22 / 25.4, unit, true));
      setEditOptThicknessText(formatDimension(e.thickness, unit, true));
      setEditDispThicknessText(formatDimension(e.displayThickness ?? e.thickness, unit, true));
      const costM = e.costPerMeter ?? Number(((e.costPerFoot || 0) / 0.3048).toFixed(2));
      const priceM = e.pricePerMeter ?? Number(((e.pricePerFoot || e.costPerFoot || 0) / 0.3048).toFixed(2));
      setEditCostPerUnit(String(costM));
      setEditPricePerUnit(String(priceM));
      setEditCostPerFull(String(e.costPerRoll ?? 0));
      setEditPricePerFull(String(e.pricePerRoll ?? 0));
      setEditWastagePercent(e.wastagePercent ?? 0);
      setEditWastagePerEdging(e.wastagePerEdging ?? 0);
      setEditApplyEdgingCharge(Boolean(e.applyCharge));
      setEditSellMethod(e.sellMethod === 'roll' ? 'full' : 'unit');
      setEditMachiningCost(String(e.machiningCostPerMeter ?? 0));
      setEditMachiningPrice(String(e.machiningPricePerMeter ?? 0));
      setEditorOpen(true);
    } else if (section === 'hardware') {
      const h = hardwareCatalog.find((x) => x.id === targetId);
      if (!h) return;
      setEditName(h.name);
      setEditShortName(h.code || '');
      setEditImportCode(h.importCode || '');
      setEditMaterialTag(h.materialTag || '');
      setEditSupplier(h.supplier || '');
      setEditProductUrl(h.productUrl || '');
      setPreviewImageDataUrl(h.previewImageDataUrl || null);
      setEditUnitDescription(h.unitDescription || 'each');
      setEditCostPerUnit(String(h.costPerUnit ?? 0));
      setEditPricePerUnit(String(h.pricePerUnit ?? h.costPerUnit ?? 0));
      setEditMachiningCost(String(h.machiningCostPerUnit ?? 0));
      setEditMachiningPrice(String(h.machiningPricePerUnit ?? 0));
      setEditTax1(h.taxApply1 !== false);
      setEditTax2(Boolean(h.taxApply2));
      setEditProductUrl(h.productUrl || '');
      setPreviewImageDataUrl(h.previewImageDataUrl || null);
      setEditNotes(h.notes || '');
      setEditorOpen(true);
    } else {
      const l = labourCatalog.find((x) => x.id === targetId);
      if (!l) return;
      setEditName(l.name);
      setEditShortName(l.code || '');
      setEditImportCode(l.importCode || '');
      setEditProductUrl(l.productUrl || '');
      setPreviewImageDataUrl(l.previewImageDataUrl || null);
      setEditUnitDescription(l.unitDescription || 'hours');
      setEditLabourCalcMode(l.calcMode || 'per_hour');
      setEditCostPerUnit(String(l.costPerUnit ?? 0));
      setEditPricePerUnit(String(l.pricePerUnit ?? l.costPerUnit ?? 0));
      setEditTax1(l.taxApply1 !== false);
      setEditTax2(Boolean(l.taxApply2));
      setEditProductUrl(l.productUrl || '');
      setPreviewImageDataUrl(l.previewImageDataUrl || null);
      setEditNotes(l.notes || '');
      setEditorOpen(true);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      openedSheetMaterialRef.current = undefined;
      return;
    }
    if (section !== 'sheets' || !initialSheetMaterialId ||
      openedSheetMaterialRef.current === initialSheetMaterialId) return;
    openedSheetMaterialRef.current = initialSheetMaterialId;
    setSelectedId(initialSheetMaterialId);
    openEditorForItem(initialSheetMaterialId);
  }, [isOpen, section, initialSheetMaterialId]);

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    if (section === 'sheets') {
      const item = materials.find((m) => m.id === selectedId);
      const itemName = item?.name || 'selected sheet material';
      const inUseCount = panels.filter((p) => p.materialId === selectedId).length;
      setPendingDelete({
        title: 'Delete Material',
        message:
          inUseCount > 0
            ? `This sheet material (${itemName}) is currently used by ${inUseCount} panel(s) in the active job.\n\nAre you sure you want to delete ${itemName} ?`
            : `Are you sure you want to delete ${itemName} ?`,
        icon: inUseCount > 0 ? 'warning' : 'question',
        targetSection: 'sheets',
        targetId: selectedId,
      });
    } else if (section === 'edging') {
      const item = edgingMaterials.find((e) => e.id === selectedId);
      const itemName = item?.name || 'selected edging material';
      setPendingDelete({
        title: 'Delete Material',
        message: `Are you sure you want to delete ${itemName} ?`,
        icon: 'question',
        targetSection: 'edging',
        targetId: selectedId,
      });
    } else if (section === 'hardware') {
      const item = hardwareCatalog.find((h) => h.id === selectedId);
      const itemName = item?.name || 'selected hardware item';
      setPendingDelete({
        title: 'Delete Hardware',
        message: `Are you sure you want to delete ${itemName} ?`,
        icon: 'question',
        targetSection: 'hardware',
        targetId: selectedId,
      });
    } else {
      const item = labourCatalog.find((l) => l.id === selectedId);
      const itemName = item?.name || 'selected labour resource';
      setPendingDelete({
        title: 'Delete Labour',
        message: `Are you sure you want to delete ${itemName} ?`,
        icon: 'question',
        targetSection: 'labour',
        targetId: selectedId,
      });
    }
  };

  const handleDeleteAll = () => {
    if (section === 'sheets') {
      if (materials.length === 0) return;
      const inUseCount = panels.filter((p) =>
        materials.some((m) => m.id === p.materialId)
      ).length;
      setPendingDelete({
        title: 'Delete All Sheet Materials',
        message:
          inUseCount > 0
            ? `CAUTION: You are about to permanently delete all ${materials.length} sheet material(s).\n\n${inUseCount} panel(s) in the active job currently use these materials.\n\nAre you sure you want to continue?`
            : `CAUTION: You are about to permanently delete all ${materials.length} sheet material(s).\n\nAre you sure you want to continue?`,
        icon: 'warning',
        targetSection: 'sheets',
        deleteAll: true,
        step: 1,
      });
    } else if (section === 'edging') {
      if (edgingMaterials.length === 0) return;
      setPendingDelete({
        title: 'Delete All Edging Materials',
        message: `CAUTION: You are about to permanently delete all ${edgingMaterials.length} edging material(s).\n\nAre you sure you want to continue?`,
        icon: 'warning',
        targetSection: 'edging',
        deleteAll: true,
        step: 1,
      });
    }
  };

  const confirmDeleteSelected = () => {
    if (!pendingDelete) return;
    if (pendingDelete.deleteAll) {
      if (pendingDelete.step === 1) {
        const count =
          pendingDelete.targetSection === 'sheets'
            ? materials.length
            : edgingMaterials.length;
        const kindLabel =
          pendingDelete.targetSection === 'sheets'
            ? 'sheet material(s)'
            : 'edging material(s)';
        setPendingDelete({
          title: 'Confirm Delete All',
          message: `This action cannot be undone.\n\nDelete all ${count} ${kindLabel} now?`,
          icon: 'error',
          targetSection: pendingDelete.targetSection,
          deleteAll: true,
          step: 2,
          confirmLabel: 'Delete All',
          cancelLabel: 'Cancel',
        });
        return;
      }
      const targetSection = pendingDelete.targetSection;
      setPendingDelete(null);
      if (targetSection === 'sheets') {
        setMaterials([]);
        setSelectedId('');
      } else if (targetSection === 'edging') {
        setEdgingMaterials([]);
        setSelectedId('');
      }
      return;
    }

    const { targetSection, targetId } = pendingDelete;
    setPendingDelete(null);
    if (!targetId) return;
    if (targetSection === 'sheets') {
      const next = materials.filter((m) => m.id !== targetId);
      setMaterials(next);
      setSelectedId(next[0]?.id || '');
    } else if (targetSection === 'edging') {
      const next = edgingMaterials.filter((m) => m.id !== targetId);
      setEdgingMaterials(next);
      setSelectedId(next[0]?.id || '');
    } else if (targetSection === 'hardware') {
      const next = hardwareCatalog.filter((h) => h.id !== targetId);
      setHardwareCatalog(next);
      setSelectedId(next[0]?.id || '');
    } else {
      const next = labourCatalog.filter((l) => l.id !== targetId);
      setLabourCatalog(next);
      setSelectedId(next[0]?.id || '');
    }
  };

  const handleDuplicateSelected = () => {
    if (!selectedId) return;
    const ts = Date.now();
    if (section === 'sheets') {
      const m = materials.find((x) => x.id === selectedId);
      if (!m) return;
      const copy: SheetMaterial = {
        ...m,
        id: `mat-${ts}`,
        name: `${m.name} (Copy)`,
        odooProductId: undefined,
        odooServiceProductId: undefined,
        needsGrainConfirmation: false,
      };
      setMaterials((prev) => [...prev, copy]);
      duplicatedSheetIdsRef.current.add(copy.id);
      setSelectedId(copy.id);
    } else if (section === 'edging') {
      const e = edgingMaterials.find((x) => x.id === selectedId);
      if (!e) return;
      const copy: EdgingMaterial = { ...e, id: `edge-${ts}`, name: `${e.name} (Copy)` };
      setEdgingMaterials((prev) => [...prev, copy]);
      setSelectedId(copy.id);
    } else if (section === 'hardware') {
      const h = hardwareCatalog.find((x) => x.id === selectedId);
      if (!h) return;
      const copy: HardwareCatalogItem = { ...h, id: `hwcat-${ts}`, name: `${h.name} (Copy)` };
      setHardwareCatalog((prev) => [...prev, copy]);
      setSelectedId(copy.id);
    } else {
      const l = labourCatalog.find((x) => x.id === selectedId);
      if (!l) return;
      const copy: LabourCatalogItem = { ...l, id: `labcat-${ts}`, name: `${l.name} (Copy)` };
      setLabourCatalog((prev) => [...prev, copy]);
      setSelectedId(copy.id);
    }
  };

  const handleAddSubSize = () => {
    const l = parseDimension(newSubLen, unit);
    const w = parseDimension(newSubWid, unit);
    if (!l || !w || l <= 0 || w <= 0) return;
    const parsedQty = newSubQty.trim() === '' ? null : Math.max(1, parseInt(newSubQty, 10) || 1);
    const item: SheetSubSize = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      length: l,
      width: w,
      quantity: parsedQty,
      label: `${formatDimension(l, unit)} × ${formatDimension(w, unit)}`,
    };
    setEditSubSizes((prev) => [...prev, item]);
    setNewSubQty('');
  };

  const handleSaveEditor = (keepOpenForAnother = false) => {
    const trimmedName = editName.trim();
    if (!trimmedName) return;

    if (section === 'sheets') {
      const len = parseDimension(editSheetLengthText, unit) || 2440 / 25.4;
      const wid = parseDimension(editSheetWidthText, unit) || 1220 / 25.4;
      const thk = parseDimension(editSheetThicknessText, unit) || 18 / 25.4;
      const kerf = parseDimension(editSheetKerfText, unit) ?? 3.5 / 25.4;
      const tTop = parseDimension(editTrimTopText, unit) ?? 0;
      const tBot = parseDimension(editTrimBottomText, unit) ?? 0;
      const tLeft = parseDimension(editTrimLeftText, unit) ?? 0;
      const tRight = parseDimension(editTrimRightText, unit) ?? 0;

      const costFull = parseCurrencyInput(editCostPerFull);
      const priceFull = parseCurrencyInput(editPricePerFull);
      const costSqm = parseCurrencyInput(editCostPerUnit);
      const priceSqm = parseCurrencyInput(editPricePerUnit);

      const payload: Omit<SheetMaterial, 'id'> = {
        name: trimmedName,
        code: editShortName.trim() || trimmedName.substring(0, 10).toUpperCase(),
        importCode: editImportCode.trim() || editShortName.trim(),
        materialTag: editMaterialTag.trim(),
        supplier: editSupplier.trim(),
        length: len,
        width: wid,
        thickness: thk,
        hasGrain: editSheetHasGrain,
        kerf,
        overrideKerf: editOverrideKerf,
        trimTop: tTop,
        trimBottom: tBot,
        trimLeft: tLeft,
        trimRight: tRight,
        overrideTrim: editOverrideTrim,
        costPerSheet: costFull,
        pricePerSheet: priceFull,
        costPerSqm: costSqm,
        pricePerSqm: priceSqm,
        sellMethod: editSellMethod === 'unit' ? 'area' : 'full_sheet',
        wastagePercent: Math.max(0, editWastagePercent),
        applyCuttingCharge: editChargePerMeter || editChargePerSheet || editChargePerCut,
        cuttingChargeMode: editChargePerSheet ? 'per_sheet' : editChargePerCut ? 'per_cut' : 'per_meter',
        cuttingCost: editChargePerSheet
          ? parseCurrencyInput(editCuttingCostPerSheet)
          : editChargePerCut
            ? parseCurrencyInput(editCuttingCostPerCut)
            : parseCurrencyInput(editCuttingCostPerMeter),
        cuttingPrice: editChargePerSheet
          ? parseCurrencyInput(editCuttingPricePerSheet)
          : editChargePerCut
            ? parseCurrencyInput(editCuttingPricePerCut)
            : parseCurrencyInput(editCuttingPricePerMeter),
        chargePerMeter: editChargePerMeter,
        cuttingCostPerMeter: parseCurrencyInput(editCuttingCostPerMeter),
        cuttingPricePerMeter: parseCurrencyInput(editCuttingPricePerMeter),
        chargePerSheet: editChargePerSheet,
        cuttingCostPerSheet: parseCurrencyInput(editCuttingCostPerSheet),
        cuttingPricePerSheet: parseCurrencyInput(editCuttingPricePerSheet),
        chargePerCut: editChargePerCut,
        cuttingCostPerCut: parseCurrencyInput(editCuttingCostPerCut),
        cuttingPricePerCut: parseCurrencyInput(editCuttingPricePerCut),
        excludeTrimFromCuttingPrice: editExcludeTrimFromCutting,
        subSizes: editSubSizes,
        subSizeMethod: editSubSizeMethod,
        taxApply1: editTax1,
        taxApply2: editTax2,
        productUrl: editProductUrl.trim(),
        reportTags: editReportTags,
        previewImageDataUrl,
        needsGrainConfirmation: false,
        color: editColor,
      };

      const odooCfg = settings.odooAddon;
      const syncBoardToOdoo = (savedSheet: SheetMaterial) => {
        if (!odooCfg?.enabled || !odooCfg.serverUrl?.trim() || !odooCfg.apiKey?.trim()) return;
        if (/\(copy\)\s*$/i.test(savedSheet.name)) return;
        const queueBoard = () => {
          enqueueOdooOfflineAction({
            id: `odoo-board-${savedSheet.id}-${Date.now()}`,
            kind: 'create_board_product',
            createdAt: new Date().toISOString(),
            jobLabel: savedSheet.name,
            materialId: savedSheet.id,
            material: {
              name: savedSheet.name,
              code: savedSheet.code,
              importCode: savedSheet.importCode,
              thickness: savedSheet.thickness,
              costPerSheet: savedSheet.costPerSheet,
              pricePerSheet: savedSheet.pricePerSheet,
            },
          });
          setOdooSyncNotice({
            ok: true,
            text: `Offline — queued "${savedSheet.name}" to be created in Odoo (Board + Cutting Service + BoM) once internet returns.`,
          });
        };
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          queueBoard();
          return;
        }
        setOdooSyncNotice({ ok: true, text: `Creating / checking "${savedSheet.name}" in Odoo...` });
        void ensureOdooBoardProduct(odooCfg, savedSheet)
          .then((res) => {
            duplicatedSheetIdsRef.current.delete(savedSheet.id);
            setMaterials((prev) =>
              prev.map((m) =>
                m.id === savedSheet.id
                  ? {
                      ...m,
                      odooProductId: res.product.id,
                      ...(res.serviceProduct ? { odooServiceProductId: res.serviceProduct.id } : {}),
                    }
                  : m
              )
            );
            // Update local cached Odoo catalog so Send to Odoo sees the newly created board & cutting service immediately
            const cached = loadCachedOdooProducts();
            if (cached.length > 0) {
              const nextCache = [...cached];
              if (!nextCache.some((p) => p.id === res.product.id)) nextCache.push(res.product);
              if (res.serviceProduct && !nextCache.some((p) => p.id === res.serviceProduct!.id)) {
                nextCache.push(res.serviceProduct);
              }
              saveCachedOdooProducts(nextCache);
            }
            const parts: string[] = [];
            if (res.status === 'created') parts.push(`Board "${res.product.name}"`);
            if (res.serviceCreated && res.serviceProduct) parts.push(`Service "${res.serviceProduct.name}"`);
            if (res.bomCreated) parts.push('Cutting BoM');
            setOdooSyncNotice({
              ok: true,
              text:
                parts.length > 0
                  ? `Created in Odoo: ${parts.join(', ')}.`
                  : `Already exists in Odoo: ${res.product.name} — linked without creating duplicates.`,
            });
          })
          .catch((err) => {
            if (isLikelyOfflineError(err)) {
              queueBoard();
            } else {
              setOdooSyncNotice({
                ok: false,
                text: `Saved in MaxCut, but Odoo board sync failed: ${err instanceof Error ? err.message : String(err)}`,
              });
            }
          });
      };

      if (editorMode === 'add') {
        const created: SheetMaterial = { id: `mat-${Date.now()}`, ...payload };
        setMaterials((prev) => [...prev, created]);
        setSelectedId(created.id);
        syncBoardToOdoo(created);
      } else {
        const prevSheet = materials.find((m) => m.id === editingTargetId);
        const updated: SheetMaterial = { ...(prevSheet || { id: editingTargetId }), ...payload, id: editingTargetId };
        setMaterials((prev) => prev.map((m) => (m.id === editingTargetId ? { ...m, ...payload } : m)));
        if (duplicatedSheetIdsRef.current.has(editingTargetId) || !prevSheet?.odooProductId) {
          syncBoardToOdoo(updated);
        }
      }
    } else if (section === 'edging') {
      const optThk = parseDimension(editOptThicknessText, unit) ?? 1 / 25.4;
      const dispThk = parseDimension(editDispThicknessText, unit) ?? optThk;
      const width = parseDimension(editEdgingWidthText, unit) ?? 22 / 25.4;
      const rollLength = parseDimension(editRollLengthText, unit) ?? 15000 / 25.4;
      const costM = parseCurrencyInput(editCostPerUnit);
      const priceM = parseCurrencyInput(editPricePerUnit);
      const costRoll = parseCurrencyInput(editCostPerFull);
      const priceRoll = parseCurrencyInput(editPricePerFull);

      const payload: Omit<EdgingMaterial, 'id'> = {
        name: trimmedName,
        code: editShortName.trim() || trimmedName.substring(0, 10),
        importCode: editImportCode.trim() || editShortName.trim(),
        materialTag: editMaterialTag.trim(),
        supplier: editSupplier.trim(),
        thickness: optThk,
        displayThickness: dispThk,
        width,
        rollLength,
        costPerMeter: costM,
        pricePerMeter: priceM,
        costPerFoot: Number((costM * 0.3048).toFixed(4)),
        pricePerFoot: Number((priceM * 0.3048).toFixed(4)),
        costPerRoll: costRoll,
        pricePerRoll: priceRoll,
        sellMethod: editSellMethod === 'full' ? 'roll' : 'linear',
        wastagePercent: Math.max(0, editWastagePercent),
        wastagePerEdging: editWastagePerEdging,
        applyCharge: editApplyEdgingCharge,
        machiningCostPerMeter: parseCurrencyInput(editMachiningCost),
        machiningPricePerMeter: parseCurrencyInput(editMachiningPrice),
        taxApply1: editTax1,
        taxApply2: editTax2,
        productUrl: editProductUrl.trim(),
        reportTags: editReportTags,
        previewImageDataUrl,
        color: editColor,
      };

      if (editorMode === 'add') {
        const created: EdgingMaterial = { id: `edge-${Date.now()}`, ...payload };
        setEdgingMaterials((prev) => [...prev, created]);
        setSelectedId(created.id);
      } else {
        setEdgingMaterials((prev) => prev.map((e) => (e.id === editingTargetId ? { ...e, ...payload } : e)));
      }
    } else if (section === 'hardware') {
      const payload: Omit<HardwareCatalogItem, 'id'> = {
        name: trimmedName,
        code: editShortName.trim() || trimmedName.substring(0, 10).toUpperCase(),
        importCode: editImportCode.trim() || editShortName.trim(),
        materialTag: editMaterialTag.trim(),
        supplier: editSupplier.trim(),
        unitDescription: editUnitDescription.trim() || 'each',
        costPerUnit: parseCurrencyInput(editCostPerUnit),
        pricePerUnit: parseCurrencyInput(editPricePerUnit),
        machiningCostPerUnit: parseCurrencyInput(editMachiningCost),
        machiningPricePerUnit: parseCurrencyInput(editMachiningPrice),
        taxApply1: editTax1,
        taxApply2: editTax2,
        productUrl: editProductUrl.trim(),
        previewImageDataUrl,
        notes: editNotes.trim(),
      };
      if (editorMode === 'add') {
        const created: HardwareCatalogItem = { id: `hwcat-${Date.now()}`, ...payload };
        setHardwareCatalog((prev) => [...prev, created]);
        setSelectedId(created.id);
      } else {
        setHardwareCatalog((prev) => prev.map((h) => (h.id === editingTargetId ? { ...h, ...payload } : h)));
      }
    } else {
      const payload: Omit<LabourCatalogItem, 'id'> = {
        name: trimmedName,
        code: editShortName.trim() || trimmedName.substring(0, 10).toUpperCase(),
        importCode: editImportCode.trim() || editShortName.trim(),
        unitDescription: editUnitDescription.trim() || 'hours',
        calcMode: editLabourCalcMode,
        costPerUnit: parseCurrencyInput(editCostPerUnit),
        pricePerUnit: parseCurrencyInput(editPricePerUnit),
        taxApply1: editTax1,
        taxApply2: editTax2,
        productUrl: editProductUrl.trim(),
        previewImageDataUrl,
        notes: editNotes.trim(),
      };
      if (editorMode === 'add') {
        const created: LabourCatalogItem = { id: `labcat-${Date.now()}`, ...payload };
        setLabourCatalog((prev) => [...prev, created]);
        setSelectedId(created.id);
      } else {
        setLabourCatalog((prev) => prev.map((l) => (l.id === editingTargetId ? { ...l, ...payload } : l)));
      }
    }

    if (keepOpenForAnother) {
      openEditorForAdd();
    } else {
      setEditorOpen(false);
    }
  };

  const handleExportCsvConfirm = (
    delimiter: string,
    includeQualifier: boolean,
    qualifier: string
  ) => {
    let csv = '';
    let filename = 'Materials.csv';
    const q = (val: string | number | boolean | undefined) => {
      const s = String(val ?? '');
      return includeQualifier && qualifier
        ? `${qualifier}${s.replaceAll(qualifier, qualifier + qualifier)}${qualifier}`
        : s;
    };

    if (section === 'sheets') {
      csv = exportMaterialsToCsv(materials, delimiter, includeQualifier, qualifier);
      filename = 'Sheet_Materials.csv';
    } else if (section === 'edging') {
      const rows = [
        ['Name', 'Short Name', 'Thickness (mm)', 'Width (mm)', 'Roll Length (mm)', 'Cost/m', 'Price/m', 'Wastage %']
          .map(q)
          .join(delimiter),
        ...edgingMaterials.map((e) =>
          [
            e.name,
            e.code || '',
            (e.thickness * 25.4).toFixed(2),
            ((e.width || 22 / 25.4) * 25.4).toFixed(1),
            ((e.rollLength || 15000 / 25.4) * 25.4).toFixed(0),
            (e.costPerMeter ?? e.costPerFoot / 0.3048).toFixed(2),
            (e.pricePerMeter ?? (e.pricePerFoot ?? e.costPerFoot) / 0.3048).toFixed(2),
            e.wastagePercent,
          ]
            .map(q)
            .join(delimiter)
        ),
      ];
      csv = rows.join('\r\n');
      filename = 'Edging_Materials.csv';
    } else if (section === 'hardware') {
      const rows = [
        ['Name', 'Code', 'Unit', 'Cost/Unit', 'Price/Unit', 'Supplier'].map(q).join(delimiter),
        ...hardwareCatalog.map((h) =>
          [h.name, h.code || '', h.unitDescription, h.costPerUnit.toFixed(2), h.pricePerUnit.toFixed(2), h.supplier || '']
            .map(q)
            .join(delimiter)
        ),
      ];
      csv = rows.join('\r\n');
      filename = 'Hardware_Catalog.csv';
    } else {
      const rows = [
        ['Name', 'Code', 'Unit', 'Calc Mode', 'Cost/Unit', 'Price/Unit'].map(q).join(delimiter),
        ...labourCatalog.map((l) =>
          [l.name, l.code || '', l.unitDescription, l.calcMode, l.costPerUnit.toFixed(2), l.pricePerUnit.toFixed(2)]
            .map(q)
            .join(delimiter)
        ),
      ];
      csv = rows.join('\r\n');
      filename = 'Labour_Resources.csv';
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportCsvOpen(false);
  };

  const handleImportCsvFileSelected = (
    file: File,
    delimiter: string,
    qualifier: string
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      const csvText = String(reader.result || '');
      const cleanText = csvText.replace(/^\uFEFF/, '');
      const parseLine = (line: string) =>
        line.split(delimiter).map((c) => {
          let t = c.trim();
          if (qualifier && t.startsWith(qualifier) && t.endsWith(qualifier)) {
            t = t.slice(qualifier.length, -qualifier.length);
          }
          return t;
        });

      if (section === 'sheets') {
        const imported = importMaterialsFromCsv(cleanText, delimiter, qualifier);
        if (imported.length > 0) {
          const existingNames = new Set(materials.map((m) => m.name.trim().toLowerCase()));
          const additions = imported.filter((m) => !existingNames.has(m.name.trim().toLowerCase()));
          const skippedCount = imported.length - additions.length;
          if (additions.length > 0) {
            setMaterials((prev) => {
              const existing = new Set(prev.map((m) => m.name.trim().toLowerCase()));
              const unique = imported.filter((m) => !existing.has(m.name.trim().toLowerCase()));
              return [...prev, ...unique];
            });
          }
          setOdooSyncNotice({
            ok: true,
            text:
              additions.length > 0
                ? `Imported ${additions.length} sheet material(s) from CSV${skippedCount > 0 ? ` (${skippedCount} already existed)` : ''}.`
                : `All ${imported.length} sheet material(s) in CSV already exist in your catalog.`,
          });
        } else {
          setOdooSyncNotice({ ok: false, text: 'No valid sheet materials were found in the selected CSV file.' });
        }
      } else if (section === 'edging') {
        const imported = importEdgingFromCsv(cleanText, delimiter, qualifier);
        if (imported.length > 0) {
          const existing = new Set(edgingMaterials.map((e) => e.name.trim().toLowerCase()));
          const additions = imported.filter((e) => !existing.has(e.name.trim().toLowerCase()));
          const skippedCount = imported.length - additions.length;
          if (additions.length > 0) {
            setEdgingMaterials((prev) => {
              const seen = new Set(prev.map((e) => e.name.trim().toLowerCase()));
              const unique = imported.filter((e) => !seen.has(e.name.trim().toLowerCase()));
              return [...prev, ...unique];
            });
          }
          setOdooSyncNotice({
            ok: true,
            text:
              additions.length > 0
                ? `Imported ${additions.length} edging material(s) from CSV${skippedCount > 0 ? ` (${skippedCount} already existed)` : ''}.`
                : `All ${imported.length} edging material(s) in CSV already exist in your catalog.`,
          });
        } else {
          setOdooSyncNotice({ ok: false, text: 'No valid edging materials were found in the selected CSV file.' });
        }
      } else if (section === 'hardware') {
        const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const start = lines[0]?.toLowerCase().includes('name') ? 1 : 0;
        const additions: HardwareCatalogItem[] = [];
        const existing = new Set(hardwareCatalog.map((h) => h.name.toLowerCase()));
        for (let i = start; i < lines.length; i++) {
          const cols = parseLine(lines[i]);
          const name = cols[0];
          if (!name || existing.has(name.toLowerCase())) continue;
          const cost = parseFloat(cols[3]) || 0;
          const price = parseFloat(cols[4]) || cost;
          additions.push({
            id: `hwcat-imp-${Date.now()}-${i}`,
            name,
            code: cols[1] || '',
            unitDescription: cols[2] || 'each',
            costPerUnit: cost,
            pricePerUnit: price,
            supplier: cols[5] || '',
            taxApply1: true,
          });
        }
        if (additions.length > 0) setHardwareCatalog((prev) => [...prev, ...additions]);
      } else {
        const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const start = lines[0]?.toLowerCase().includes('name') ? 1 : 0;
        const additions: LabourCatalogItem[] = [];
        const existing = new Set(labourCatalog.map((l) => l.name.toLowerCase()));
        for (let i = start; i < lines.length; i++) {
          const cols = parseLine(lines[i]);
          const name = cols[0];
          if (!name || existing.has(name.toLowerCase())) continue;
          const cost = parseFloat(cols[4]) || 0;
          const price = parseFloat(cols[5]) || cost;
          additions.push({
            id: `labcat-imp-${Date.now()}-${i}`,
            name,
            code: cols[1] || '',
            unitDescription: cols[2] || 'hours',
            calcMode: (cols[3] as LabourCalcMode) || 'per_hour',
            costPerUnit: cost,
            pricePerUnit: price,
            taxApply1: true,
          });
        }
        if (additions.length > 0) setLabourCatalog((prev) => [...prev, ...additions]);
      }
      setImportCsvOpen(false);
    };
    reader.readAsText(file);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreviewImageDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  const dialogTitle =
    section === 'sheets'
      ? 'Sheet Materials Manager'
      : section === 'edging'
        ? 'Edging Materials Manager'
        : section === 'hardware'
          ? 'Hardware Manager'
          : 'Labor Resources Manager';

  const addButtonLabel =
    section === 'sheets'
      ? 'Add New Sheet'
      : section === 'edging'
        ? 'Add New Edging'
        : 'Add New Item';

  const editorWindowTitle =
    section === 'sheets'
      ? 'Material Details'
      : section === 'edging'
        ? 'Edging Material'
        : section === 'hardware'
          ? 'Hardware Details'
          : 'Labor Resource Details';

  const editorBannerTitle =
    section === 'sheets'
      ? 'Sheet Details'
      : section === 'edging'
        ? 'Edging Materials'
        : section === 'hardware'
          ? 'Hardware Details'
          : 'Labor Resource Details';

  const currencySymbol = settings.currencySymbol || 'Ksh';

  const renderSectionIcon = () => {
    if (section === 'sheets') return <SheetPanelIcon color="#111" />;
    if (section === 'edging') return <EdgingRollIcon />;
    if (section === 'hardware') return <HardwareIcon />;
    return <LabourIcon />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4"
      onClick={() => setImportExportMenuOpen(false)}
    >
      <div
        className="w-[clamp(760px,74vw,1120px)] max-w-[95vw] h-[clamp(540px,84vh,820px)] max-h-[90vh] bg-[#f0f0f0] border border-[#a8a8a8] shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] flex flex-col select-none text-[12px] text-[#111] rounded-[8px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title Bar */}
        <div className="h-[30px] bg-white border-b border-[#dcdcdc] px-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {renderSectionIcon()}
            <span className="text-[12px] font-normal text-[#111]">{dialogTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-6 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Silver Gradient Header Banner */}
        <div className="bg-gradient-to-b from-[#e4e4e4] to-[#cecece] px-3.5 py-2 border-b border-[#b5b5b5] flex items-center justify-between shrink-0">
          <h2 className="text-[20px] font-normal text-[#111] tracking-tight leading-tight">
            {dialogTitle}
          </h2>
          <div className="flex items-center gap-1">
            {(
              [
                ['sheets', 'Sheets'],
                ['edging', 'Edging'],
                ['hardware', 'Hardware'],
                ['labour', 'Labor'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSection(key);
                  setFilterText('');
                  setEditorOpen(false);
                }}
                className={`px-2 py-0.5 text-[11px] rounded-[2px] border cursor-pointer ${
                  section === key
                    ? 'bg-white border-[#7eb4ea] font-semibold text-[#111]'
                    : 'bg-[#e6e6e6] border-[#bdbdbd] text-[#444] hover:bg-[#f2f2f2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Metallic Action Toolbar (Matches Real MaxCut) */}
        <div className="mx-2.5 mt-2 bg-gradient-to-b from-[#f7f7f7] via-[#e2e2e2] to-[#cbcbcb] border border-[#9d9d9d] rounded-[2px] px-2 py-1 flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={openEditorForAdd}
            className="h-[24px] px-2 hover:bg-[#ffe9a6] border border-transparent hover:border-[#d6a83b] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#111] cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-[#16a34a] fill-[#dcfce7]" />
            <span>{addButtonLabel}</span>
          </button>
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => openEditorForItem()}
            className="h-[24px] px-2 hover:bg-[#ffe9a6] border border-transparent hover:border-[#d6a83b] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#111] disabled:opacity-45 cursor-pointer"
          >
            <img src="/icons/maxcut/edit.png" alt="" className="w-4 h-4 object-contain" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            disabled={!selectedId}
            onClick={handleDeleteSelected}
            className="h-[24px] px-2 hover:bg-[#ffe9a6] border border-transparent hover:border-[#d6a83b] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#111] disabled:opacity-45 cursor-pointer"
          >
            <MinusCircle className="w-4 h-4 text-[#dc2626] fill-[#fee2e2]" />
            <span>Delete</span>
          </button>
          {(section === 'sheets' || section === 'edging') && (
            <button
              type="button"
              disabled={section === 'sheets' ? materials.length === 0 : edgingMaterials.length === 0}
              onClick={handleDeleteAll}
              title={`Delete all ${section === 'sheets' ? 'sheet' : 'edging'} materials (requires confirmation)`}
              className="h-[24px] px-2 hover:bg-[#fee2e2] border border-transparent hover:border-[#dc2626] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#991b1b] disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#dc2626]" />
              <span>Delete All</span>
            </button>
          )}

          <div className="h-5 w-px bg-[#a8a8a8] mx-1" />

          <button
            type="button"
            disabled={!selectedId}
            onClick={handleDuplicateSelected}
            className="h-[24px] px-2 hover:bg-[#ffe9a6] border border-transparent hover:border-[#d6a83b] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#111] disabled:opacity-45 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#3b82f6]" />
            <span>Duplicate</span>
          </button>

          <div className="h-5 w-px bg-[#a8a8a8] mx-1" />

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setImportExportMenuOpen((v) => !v);
              }}
              className="h-[24px] px-2 hover:bg-[#ffe9a6] border border-transparent hover:border-[#d6a83b] rounded-[2px] flex items-center gap-1.5 text-[12px] text-[#111] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#166534]" />
              <span>Import / Export ▾</span>
            </button>
            {importExportMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-48 bg-[#f2f2f2] border border-[#999] shadow-md py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setImportExportMenuOpen(false);
                    setImportCsvOpen(true);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#b5d7f3]"
                >
                  Import from CSV...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportExportMenuOpen(false);
                    setExportCsvOpen(true);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#b5d7f3]"
                >
                  Export to CSV...
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Odoo Auto-Sync Notice */}
        {odooSyncNotice && section === 'sheets' && (
          <div
            className={`mx-2.5 mt-1 px-2.5 py-1 text-[11.5px] border flex items-center justify-between gap-2 ${
              odooSyncNotice.ok
                ? 'bg-[#eff6ff] border-[#93c5fd] text-[#1e3a8a]'
                : 'bg-[#fef2f2] border-[#fca5a5] text-[#991b1b]'
            }`}
          >
            <span className="truncate">{odooSyncNotice.text}</span>
            <button
              type="button"
              onClick={() => setOdooSyncNotice(null)}
              className="text-[11px] underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Table (Exact Real MaxCut Columns + Sort & Drag-Resize Headers across all 4 sections) */}
        <div className="flex-1 overflow-auto bg-white mx-2.5 mt-1 border border-[#8e8f8f]">
          {(() => {
            const metricLabel =
              section === 'sheets' || section === 'edging' ? 'Thickness' : 'Price';
            const rows: { id: string; code: string; name: string; metric: string }[] =
              section === 'sheets'
                ? filteredSheets.map((m) => ({
                    id: m.id,
                    code: m.code || '',
                    name: m.name,
                    metric: formatDimension(m.thickness, unit, true),
                  }))
                : section === 'edging'
                  ? filteredEdging.map((e) => ({
                      id: e.id,
                      code: e.code || '',
                      name: e.name,
                      metric: formatDimension(e.thickness, unit, true),
                    }))
                  : section === 'hardware'
                    ? filteredHardware.map((h) => ({
                        id: h.id,
                        code: h.code || '',
                        name: h.name,
                        metric: String(h.pricePerUnit),
                      }))
                    : filteredLabour.map((l) => ({
                        id: l.id,
                        code: l.code || '',
                        name: l.name,
                        metric: String(l.pricePerUnit),
                      }));

            return (
              <table className="w-full table-fixed border-collapse text-[12px]">
                <colgroup>
                  <col style={{ width: `${colWidths.code}px` }} />
                  <col style={{ width: `${colWidths.name}px` }} />
                  <col style={{ width: `${colWidths.metric}px` }} />
                  <col />
                </colgroup>
                <thead className="sticky top-0 bg-gradient-to-b from-white to-[#ececec] border-b border-[#c5c5c5] text-[#111] z-10">
                  <tr>
                    <th
                      onClick={() => handleSortClick('code')}
                      className="relative text-left px-2 py-1 font-normal border-r border-[#dcdcdc] cursor-pointer hover:bg-[#e5f1fb] select-none truncate"
                    >
                      {renderSortArrow('code')}
                      <span
                        onMouseDown={(e) => startColResize('code', e)}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize column"
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#0078d7]/40"
                      />
                    </th>
                    <th
                      onClick={() => handleSortClick('name')}
                      className="relative text-center px-2 py-1 font-normal border-r border-[#dcdcdc] cursor-pointer hover:bg-[#e5f1fb] select-none truncate"
                    >
                      Name{renderSortArrow('name')}
                      <span
                        onMouseDown={(e) => startColResize('name', e)}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize column"
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#0078d7]/40"
                      />
                    </th>
                    <th
                      onClick={() => handleSortClick('metric')}
                      className="relative text-center px-2 py-1 font-normal border-r border-[#dcdcdc] cursor-pointer hover:bg-[#e5f1fb] select-none truncate"
                    >
                      {metricLabel}{renderSortArrow('metric')}
                      <span
                        onMouseDown={(e) => startColResize('metric', e)}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize column"
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#0078d7]/40"
                      />
                    </th>
                    <th className="text-left px-2 py-1 font-normal"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const sel = row.id === selectedId;
                    const isUnfocusedParent = Boolean(pendingDelete) || editorOpen || exportCsvOpen || importCsvOpen;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedId(row.id)}
                        onDoubleClick={() => {
                          setSelectedId(row.id);
                          openEditorForItem(row.id);
                        }}
                        className={`cursor-pointer ${
                          sel
                            ? isUnfocusedParent
                              ? 'bg-gradient-to-b from-[#f3f3f3] to-[#dcdcdc] text-[#143366]'
                              : 'bg-gradient-to-b from-[#d8efff] to-[#b5dffb] text-[#143366]'
                            : 'hover:bg-[#f0f7ff] text-[#284580]'
                        }`}
                      >
                        <td className="px-2 py-0.5 truncate">{row.code}</td>
                        <td className="px-2 py-0.5 truncate">{row.name}</td>
                        <td className="px-2 py-0.5 truncate">{row.metric}</td>
                        <td className="px-2 py-0.5"></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })()}
        </div>

        {/* Bottom Filter + Close Bar */}
        <div className="px-2.5 py-2.5 bg-[#f0f0f0] flex items-center justify-between shrink-0">
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={section === 'labour' ? 'Filter Resources List' : 'Filter Materials list'}
            className="h-[24px] w-[280px] px-2 bg-white border border-[#8e8f8f] text-[12px] italic placeholder:text-[#555] focus:not-italic focus:outline-none focus:border-[#0078d7]"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-[80px] h-[24px] bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] rounded-[2px] text-[12px] text-[#111] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Stacked Material / Resource Details Dialog (Single Scrollable Page Matching Real MaxCut) */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-transparent p-4"
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="w-[clamp(680px,54vw,980px)] max-w-[95vw] bg-[#f0f0f0] border border-[#a8a8a8] shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] rounded-[8px] flex flex-col max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Title Bar */}
            <div className="h-[30px] bg-white border-b border-[#dcdcdc] px-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                {renderSectionIcon()}
                <span className="text-[12px] text-[#111]">{editorWindowTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="w-7 h-6 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Silver Gradient Header Banner */}
            <div className="bg-gradient-to-b from-[#e4e4e4] to-[#cecece] px-3.5 py-2 border-b border-[#b5b5b5] shrink-0">
              <h2 className="text-[20px] font-normal text-[#111] tracking-tight leading-tight">
                {editorBannerTitle}
              </h2>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-white m-2.5 border border-[#b5b5b5] text-[12px] text-[#111]">
              {/* Top 2-column grid: Left Details + Dimensions, Right Preview Image */}
              <div className="grid grid-cols-[1fr_220px] gap-2.5 items-stretch">
                <div className="space-y-2.5">
                  {/* Identity Group Box */}
                  <div className="border border-[#444] bg-[#eeeeee]">
                    <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                      {section === 'sheets'
                        ? 'Sheet Material'
                        : section === 'edging'
                          ? 'Edging Material'
                          : section === 'hardware'
                            ? 'Hardware'
                            : 'Labor'}
                    </div>
                    <div className="p-2.5 space-y-1.5">
                      <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                        <span className="text-right">Name</span>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-[23px] px-1.5 bg-white border border-[#999] focus:border-[#0078d7] focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                        <span className="text-right">Short Name</span>
                        <input
                          type="text"
                          value={editShortName}
                          onChange={(e) => setEditShortName(e.target.value)}
                          className="h-[23px] px-1.5 bg-white border border-[#999] focus:border-[#0078d7] focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                        <span className="text-right">Import Code</span>
                        <input
                          type="text"
                          value={editImportCode}
                          onChange={(e) => setEditImportCode(e.target.value)}
                          className="h-[23px] px-1.5 bg-white border border-[#999] focus:border-[#0078d7] focus:outline-none"
                        />
                      </div>
                      {section === 'sheets' && (
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2 pt-0.5">
                          <span />
                          <div className="flex items-center gap-3">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editOverrideKerf}
                                onChange={(e) => setEditOverrideKerf(e.target.checked)}
                              />
                              <span>Override Saw Kerf</span>
                            </label>
                            {editOverrideKerf && (
                              <input
                                type="text"
                                value={editSheetKerfText}
                                onChange={(e) => setEditSheetKerfText(e.target.value)}
                                className="w-24 h-[22px] px-1.5 bg-white border border-[#999]"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dimensions Group Box (Sheets & Edging) */}
                  {section === 'sheets' && (
                    <div className="border border-[#444] bg-[#eeeeee]">
                      <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                        Dimensions
                      </div>
                      <div className="p-2.5 space-y-1.5">
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Length</span>
                          <input
                            type="text"
                            value={editSheetLengthText}
                            onChange={(e) => setEditSheetLengthText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Width</span>
                          <input
                            type="text"
                            value={editSheetWidthText}
                            onChange={(e) => setEditSheetWidthText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Thickness</span>
                          <input
                            type="text"
                            value={editSheetThicknessText}
                            onChange={(e) => setEditSheetThicknessText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Has Grain</span>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editSheetHasGrain}
                              onChange={(e) => setEditSheetHasGrain(e.target.checked)}
                            />
                            <span>grain follows length of sheet</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {section === 'edging' && (
                    <div className="border border-[#444] bg-[#eeeeee]">
                      <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                        Dimensions
                      </div>
                      <div className="p-2.5 space-y-1.5">
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Roll Length</span>
                          <input
                            type="text"
                            value={editRollLengthText}
                            onChange={(e) => setEditRollLengthText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Edging Width</span>
                          <input
                            type="text"
                            value={editEdgingWidthText}
                            onChange={(e) => setEditEdgingWidthText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Optimize Thickness</span>
                          <input
                            type="text"
                            value={editOptThicknessText}
                            onChange={(e) => setEditOptThicknessText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                          <span className="text-right">Display Thickness</span>
                          <input
                            type="text"
                            value={editDispThicknessText}
                            onChange={(e) => setEditDispThicknessText(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: Preview Image */}
                <div className="border border-[#444] bg-[#eeeeee] flex flex-col">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                    Preview Image
                  </div>
                  <div className="p-2 flex-1 flex flex-col gap-2">
                    <div className="flex-1 min-h-[140px] bg-[#d3d3d3] border border-[#bdbdbd] flex items-center justify-center overflow-hidden">
                      {previewImageDataUrl && (
                        <img
                          src={previewImageDataUrl}
                          alt="Preview"
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImagePick}
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="h-[24px] w-full bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] text-[12px] cursor-pointer"
                    >
                      Select Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewImageDataUrl(null)}
                      className="h-[24px] w-full bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] text-[12px] cursor-pointer"
                    >
                      Clear Image
                    </button>
                  </div>
                </div>
              </div>

              {/* Sheet Trim Settings & Material Sub Sizes (Sheets Only) */}
              {section === 'sheets' && (
                <>
                  <div className="border border-[#444] bg-[#eeeeee]">
                    <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px] flex items-center justify-between">
                      <span>Sheet Trim Settings</span>
                      <span
                        title="Override global sheet trim settings for this material"
                        className="w-4 h-4 rounded-full bg-[#1976d2] text-white text-[10px] font-bold flex items-center justify-center"
                      >
                        ?
                      </span>
                    </div>
                    <div className="p-2.5 space-y-1.5">
                      <div className="grid grid-cols-[170px_1fr] items-center gap-2">
                        <span className="text-right">Override Global Sheet Trim</span>
                        <input
                          type="checkbox"
                          checked={editOverrideTrim}
                          onChange={(e) => setEditOverrideTrim(e.target.checked)}
                          className="w-3.5 h-3.5"
                        />
                      </div>
                      {(
                        [
                          ['Trim Top', editTrimTopText, setEditTrimTopText],
                          ['Trim Left', editTrimLeftText, setEditTrimLeftText],
                          ['Trim Bottom', editTrimBottomText, setEditTrimBottomText],
                          ['Trim Right', editTrimRightText, setEditTrimRightText],
                        ] as const
                      ).map(([lbl, val, setter]) => (
                        <div key={lbl} className="grid grid-cols-[170px_1fr] items-center gap-2">
                          <span className="text-right">{lbl}</span>
                          <input
                            type="text"
                            disabled={!editOverrideTrim}
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            className="h-[23px] px-1.5 bg-white border border-[#999] disabled:bg-[#f0f0f0] disabled:text-[#888]"
                          />
                        </div>
                      ))}
                      <div className="grid grid-cols-[170px_1fr] items-center gap-2">
                        <span className="text-right">Exclude trim from cutting price</span>
                        <input
                          type="checkbox"
                          disabled={!editOverrideTrim}
                          checked={editExcludeTrimFromCutting}
                          onChange={(e) => setEditExcludeTrimFromCutting(e.target.checked)}
                          className="w-3.5 h-3.5"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Material Sub Sizes */}
                  <div className="border border-[#444] bg-[#eeeeee]">
                    <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                      Material Sub Sizes
                    </div>
                    <div className="p-2.5 space-y-2">
                      <div>How would you like sub sizes to be used?</div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="subSizeMethod"
                          checked={editSubSizeMethod === 'last_sheet_only'}
                          onChange={() => setEditSubSizeMethod('last_sheet_only')}
                        />
                        <span>Use only for the last sheet of the material</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="subSizeMethod"
                          checked={editSubSizeMethod === 'minimize_wastage'}
                          onChange={() => setEditSubSizeMethod('minimize_wastage')}
                        />
                        <span>Use any number of available sub sizes to minimize wastage</span>
                      </label>

                      <div className="bg-gradient-to-b from-[#f7f7f7] via-[#e2e2e2] to-[#cbcbcb] border border-[#9d9d9d] px-2 py-0.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSubSizeEditorOpen((v) => !v)}
                          className="flex items-center gap-1 px-1.5 py-0.5 hover:bg-[#ffe9a6] rounded-[2px] cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5 text-[#16a34a] fill-[#dcfce7]" />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          disabled={!selectedSubSizeId}
                          onClick={() => {
                            const found = editSubSizes.find((s) => s.id === selectedSubSizeId);
                            if (found) {
                              setNewSubLen(formatDimension(found.length, unit, true));
                              setNewSubWid(formatDimension(found.width, unit, true));
                              setNewSubQty(found.quantity === null ? '' : String(found.quantity));
                              setSubSizeEditorOpen(true);
                            }
                          }}
                          className="flex items-center gap-1 px-1.5 py-0.5 hover:bg-[#ffe9a6] rounded-[2px] disabled:opacity-45 cursor-pointer"
                        >
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={!selectedSubSizeId}
                          onClick={() => {
                            setEditSubSizes((prev) => prev.filter((s) => s.id !== selectedSubSizeId));
                            setSelectedSubSizeId('');
                          }}
                          className="flex items-center gap-1 px-1.5 py-0.5 hover:bg-[#fee2e2] rounded-[2px] disabled:opacity-45 cursor-pointer"
                        >
                          <span>Delete</span>
                        </button>
                      </div>

                      {subSizeEditorOpen && (
                        <div className="flex items-center gap-2 bg-white p-2 border border-[#bbb]">
                          <input
                            type="text"
                            value={newSubLen}
                            onChange={(e) => setNewSubLen(e.target.value)}
                            placeholder="Length"
                            className="w-24 h-[22px] px-1.5 border border-[#999]"
                          />
                          <input
                            type="text"
                            value={newSubWid}
                            onChange={(e) => setNewSubWid(e.target.value)}
                            placeholder="Width"
                            className="w-24 h-[22px] px-1.5 border border-[#999]"
                          />
                          <input
                            type="number"
                            min={1}
                            value={newSubQty}
                            onChange={(e) => setNewSubQty(e.target.value)}
                            placeholder="Qty (blank=∞)"
                            className="w-28 h-[22px] px-1.5 border border-[#999]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              handleAddSubSize();
                              setSubSizeEditorOpen(false);
                            }}
                            className="h-[22px] px-2.5 bg-[#e1e1e1] border border-[#999] hover:bg-[#e5f1fb] cursor-pointer"
                          >
                            OK
                          </button>
                        </div>
                      )}

                      <div className="bg-white border border-[#8e8f8f] min-h-[75px] max-h-[120px] overflow-auto">
                        <table className="w-full border-collapse text-[11.5px]">
                          <thead className="bg-[#f5f5f5] border-b border-[#ccc]">
                            <tr>
                              <th className="text-center py-1 font-normal border-r border-[#dcdcdc]">Length</th>
                              <th className="text-center py-1 font-normal border-r border-[#dcdcdc]">Width</th>
                              <th className="text-center py-1 font-normal">Quantity Available</th>
                            </tr>
                          </thead>
                          <tbody>
                            {editSubSizes.map((s) => (
                              <tr
                                key={s.id}
                                onClick={() => setSelectedSubSizeId(s.id)}
                                className={`cursor-pointer border-b border-[#efefef] ${
                                  selectedSubSizeId === s.id ? 'bg-[#cce8ff]' : 'hover:bg-[#f5faff]'
                                }`}
                              >
                                <td className="px-2 py-0.5 text-center">{formatDimension(s.length, unit, true)}</td>
                                <td className="px-2 py-0.5 text-center">{formatDimension(s.width, unit, true)}</td>
                                <td className="px-2 py-0.5 text-center">
                                  {s.quantity === null ? 'Unlimited' : s.quantity}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Pricing Group Box */}
              {section === 'sheets' && (
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                    Pricing
                  </div>
                  <div className="p-2.5 space-y-1.5">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Cost / Square Meter</span>
                        <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                          <span className="text-[#555] mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            value={editCostPerUnit}
                            onChange={(e) => setEditCostPerUnit(e.target.value)}
                            className="w-full focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Price / Square Meter</span>
                        <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                          <span className="text-[#555] mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            value={editPricePerUnit}
                            onChange={(e) => setEditPricePerUnit(e.target.value)}
                            className="w-full focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Full Sheet Cost</span>
                        <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                          <span className="text-[#555] mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            value={editCostPerFull}
                            onChange={(e) => setEditCostPerFull(e.target.value)}
                            className="w-full focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Full Sheet Price</span>
                        <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                          <span className="text-[#555] mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            value={editPricePerFull}
                            onChange={(e) => setEditPricePerFull(e.target.value)}
                            className="w-full focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Wastage %</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={editWastagePercent}
                          onChange={(e) => setEditWastagePercent(parseFloat(e.target.value) || 0)}
                          className="h-[23px] px-1.5 bg-white border border-[#999]"
                        />
                      </div>
                      <div />
                    </div>

                    <div className="grid grid-cols-[125px_1fr] items-center gap-2 pt-0.5">
                      <span className="text-right">Pricing</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="sheetSellMethod"
                            checked={editSellMethod === 'full'}
                            onChange={() => setEditSellMethod('full')}
                          />
                          <span>Sell in Full Sheets</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="sheetSellMethod"
                            checked={editSellMethod === 'unit'}
                            onChange={() => setEditSellMethod('unit')}
                          />
                          <span>Sell per Square Meter</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Cutting Charges (Sheets Only) */}
              {section === 'sheets' && (
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                    Cutting Charges
                  </div>
                  <div className="p-2.5 space-y-1.5">
                    <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                      <span className="text-right">Charge per Meter</span>
                      <input
                        type="checkbox"
                        checked={editChargePerMeter}
                        onChange={(e) => setEditChargePerMeter(e.target.checked)}
                        className="w-3.5 h-3.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Cost Per Meter</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerMeter ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerMeter}
                            value={editCuttingCostPerMeter}
                            onChange={(e) => setEditCuttingCostPerMeter(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Price Per Meter</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerMeter ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerMeter}
                            value={editCuttingPricePerMeter}
                            onChange={(e) => setEditCuttingPricePerMeter(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-[125px_1fr] items-center gap-2 pt-0.5">
                      <span className="text-right">Charge per Sheet</span>
                      <input
                        type="checkbox"
                        checked={editChargePerSheet}
                        onChange={(e) => setEditChargePerSheet(e.target.checked)}
                        className="w-3.5 h-3.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Cost Per Sheet</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerSheet ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerSheet}
                            value={editCuttingCostPerSheet}
                            onChange={(e) => setEditCuttingCostPerSheet(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Price per Sheet</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerSheet ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerSheet}
                            value={editCuttingPricePerSheet}
                            onChange={(e) => setEditCuttingPricePerSheet(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-[125px_1fr] items-center gap-2 pt-0.5">
                      <span className="text-right">Charge Per Cut</span>
                      <input
                        type="checkbox"
                        checked={editChargePerCut}
                        onChange={(e) => setEditChargePerCut(e.target.checked)}
                        className="w-3.5 h-3.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Cost Per Cut</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerCut ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerCut}
                            value={editCuttingCostPerCut}
                            onChange={(e) => setEditCuttingCostPerCut(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Price Per Cut</span>
                        <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editChargePerCut ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                          <span className="mr-1">{currencySymbol}</span>
                          <input
                            type="text"
                            disabled={!editChargePerCut}
                            value={editCuttingPricePerCut}
                            onChange={(e) => setEditCuttingPricePerCut(e.target.value)}
                            className="w-full bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Edging Pricing & Edging Charges */}
              {section === 'edging' && (
                <>
                  <div className="border border-[#444] bg-[#eeeeee]">
                    <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                      Pricing
                    </div>
                    <div className="p-2.5 space-y-1.5">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Cost Per Meter</span>
                          <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                            <span className="text-[#555] mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              value={editCostPerUnit}
                              onChange={(e) => setEditCostPerUnit(e.target.value)}
                              className="w-full focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Price Per Meter</span>
                          <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                            <span className="text-[#555] mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              value={editPricePerUnit}
                              onChange={(e) => setEditPricePerUnit(e.target.value)}
                              className="w-full focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Cost Per Roll</span>
                          <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                            <span className="text-[#555] mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              value={editCostPerFull}
                              onChange={(e) => setEditCostPerFull(e.target.value)}
                              className="w-full focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Price per Roll</span>
                          <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                            <span className="text-[#555] mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              value={editPricePerFull}
                              onChange={(e) => setEditPricePerFull(e.target.value)}
                              className="w-full focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Wastage %</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            value={editWastagePercent}
                            onChange={(e) => setEditWastagePercent(parseFloat(e.target.value) || 0)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Wastage Per Edging</span>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            value={editWastagePerEdging}
                            onChange={(e) => setEditWastagePerEdging(parseFloat(e.target.value) || 0)}
                            className="h-[23px] px-1.5 bg-white border border-[#999]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-[125px_1fr] items-center gap-2 pt-0.5">
                        <span className="text-right">Pricing</span>
                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="edgingSellMethod"
                              checked={editSellMethod === 'full'}
                              onChange={() => setEditSellMethod('full')}
                            />
                            <span>Sell per Roll</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name="edgingSellMethod"
                              checked={editSellMethod === 'unit'}
                              onChange={() => setEditSellMethod('unit')}
                            />
                            <span>Sell per Meter</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border border-[#444] bg-[#eeeeee]">
                    <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                      Edging Charges
                    </div>
                    <div className="p-2.5 space-y-1.5">
                      <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                        <span className="text-right">Apply Charge</span>
                        <input
                          type="checkbox"
                          checked={editApplyEdgingCharge}
                          onChange={(e) => setEditApplyEdgingCharge(e.target.checked)}
                          className="w-3.5 h-3.5"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Cost Per Meter</span>
                          <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editApplyEdgingCharge ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                            <span className="mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              disabled={!editApplyEdgingCharge}
                              value={editMachiningCost}
                              onChange={(e) => setEditMachiningCost(e.target.value)}
                              className="w-full bg-transparent focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-[125px_1fr] items-center gap-2">
                          <span className="text-right">Price Per Meter</span>
                          <div className={`flex items-center border border-[#999] h-[23px] px-1.5 ${editApplyEdgingCharge ? 'bg-white' : 'bg-[#f0f0f0] text-[#888]'}`}>
                            <span className="mr-1">{currencySymbol}</span>
                            <input
                              type="text"
                              disabled={!editApplyEdgingCharge}
                              value={editMachiningPrice}
                              onChange={(e) => setEditMachiningPrice(e.target.value)}
                              className="w-full bg-transparent focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Hardware & Labor Pricing */}
              {(section === 'hardware' || section === 'labour') && (
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                    Pricing
                  </div>
                  <div className="p-2.5 space-y-1.5 max-w-[490px]">
                    <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                      <span className="text-right">Cost</span>
                      <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                        <span className="text-[#555] mr-1">{currencySymbol}</span>
                        <input
                          type="text"
                          value={editCostPerUnit}
                          onChange={(e) => setEditCostPerUnit(e.target.value)}
                          className="w-full focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                      <span className="text-right">Pricing</span>
                      <div className="flex items-center border border-[#999] bg-white h-[23px] px-1.5">
                        <span className="text-[#555] mr-1">{currencySymbol}</span>
                        <input
                          type="text"
                          value={editPricePerUnit}
                          onChange={(e) => setEditPricePerUnit(e.target.value)}
                          className="w-full focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Supplier (All 4 Types) */}
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                  Supplier
                </div>
                <div className="p-2.5">
                  <div className="grid grid-cols-[115px_1fr] items-center gap-2">
                    <span className="text-right">Product URL</span>
                    <input
                      type="text"
                      value={editProductUrl}
                      onChange={(e) => setEditProductUrl(e.target.value)}
                      className="h-[23px] px-1.5 bg-white border border-[#999] focus:border-[#0078d7] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Report Tags (Sheets & Edging) */}
              {(section === 'sheets' || section === 'edging') && (
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-0.5 text-[12px]">
                    Report Tags
                  </div>
                  <div className="p-2.5 space-y-2">
                    <div className="min-h-[28px] bg-white border border-[#bdbdbd] rounded-[2px] px-2 py-1 flex flex-wrap gap-1.5 items-center">
                      {editReportTags.map((tag, idx) => (
                        <span
                          key={`${tag}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#e5f1fb] border border-[#7eb4ea] rounded-[2px] text-[11px]"
                        >
                          <span>{tag}</span>
                          <button
                            type="button"
                            onClick={() => setEditReportTags((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-[#555] hover:text-[#dc2626] cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    {addingTag ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newTagText}
                          onChange={(e) => setNewTagText(e.target.value)}
                          placeholder="Enter report tag..."
                          className="flex-1 h-[23px] px-1.5 bg-white border border-[#999]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const t = newTagText.trim();
                            if (t) setEditReportTags((prev) => [...prev, t]);
                            setNewTagText('');
                            setAddingTag(false);
                          }}
                          className="h-[23px] px-3 bg-[#e1e1e1] border border-[#999] hover:bg-[#e5f1fb] cursor-pointer"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewTagText('');
                            setAddingTag(false);
                          }}
                          className="h-[23px] px-2.5 bg-[#e1e1e1] border border-[#999] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingTag(true)}
                        className="w-full h-[24px] bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] text-[12px] cursor-pointer"
                      >
                        Add Tag
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-3 py-2.5 bg-[#f0f0f0] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveEditor(false)}
                className="w-[80px] h-[24px] bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] rounded-[2px] text-[12px] text-[#111] cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="w-[80px] h-[24px] bg-[#e1e1e1] hover:bg-[#e5f1fb] border border-[#adadad] hover:border-[#0078d7] rounded-[2px] text-[12px] text-[#111] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <ExportCsvModal
        isOpen={exportCsvOpen}
        onClose={() => setExportCsvOpen(false)}
        onExport={handleExportCsvConfirm}
        materialType={section === 'sheets' ? 'sheets' : 'edging'}
      />

      <ImportCsvModal
        isOpen={importCsvOpen}
        onClose={() => setImportCsvOpen(false)}
        onImportFileSelected={handleImportCsvFileSelected}
      />

      <MaxCutMessageBox
        isOpen={Boolean(pendingDelete)}
        title={pendingDelete?.title || 'Delete Material'}
        message={pendingDelete?.message || ''}
        icon={pendingDelete?.icon || 'question'}
        buttons="yes_no"
        confirmLabel={pendingDelete?.confirmLabel}
        cancelLabel={pendingDelete?.cancelLabel}
        onConfirm={confirmDeleteSelected}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
