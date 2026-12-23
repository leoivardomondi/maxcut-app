import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  CornerUpLeft,
  ArrowUp,
  ArrowDown,
  Scissors,
  ClipboardPaste,
  Trash2,
} from 'lucide-react';
import { MASS_CHANGE_OPTIONS, MassChangeOption } from './MassChangesModal';
import { MaxCutLogo } from './MaxCutLogo';
import { computeGroupMultiplier, useProjectStore } from '../store/useProjectStore';
import { computePanelDimensions } from '../core/panelMath';
import { formatDimension } from '../core/units';
import {
  EdgingInputItem,
  EdgingMaterial,
  GroupItem,
  HardwareItem,
  LabourItem,
  LibraryCabinetTemplate,
  LibraryItemRecord,
  PanelItem,
  SelectedInputItem,
} from '../core/types';

interface InputItemsTabProps {
  selectedPanelId: string | null;
  onSelectPanelId: (id: string | null) => void;
  onOpenAddPanelModal: () => void;
  onOpenEditPanelModal: (panel: PanelItem) => void;
  onOpenAddEdgingModal: () => void;
  onOpenEditEdgingModal: (item: EdgingInputItem) => void;
  onOpenAddHardwareModal: () => void;
  onOpenEditHardwareModal: (item: HardwareItem) => void;
  onOpenAddLabourModal: () => void;
  onOpenEditLabourModal: (item: LabourItem) => void;
  onOpenAddGroupModal: (editingGroup?: GroupItem | null) => void;
  onImportCsvClick: () => void;
  onOpenProjectClick: () => void;
  showShortcuts?: boolean;
  libraryFilterInputRef?: React.RefObject<HTMLInputElement>;
  onOpenMassChanges?: (section?: MassChangeOption) => void;
  onMatchGrainClick?: () => void;
  onEditGrainMatchGroup?: () => void;
  onManageGrainMatchGroups?: () => void;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  onMoveOutSelected?: () => void;
  onMoveSelectedUp?: () => void;
  onMoveSelectedDown?: () => void;
  canGroupSelected?: boolean;
  canUngroupSelected?: boolean;
  canMoveOutSelected?: boolean;
  canMoveSelectedUp?: boolean;
  canMoveSelectedDown?: boolean;
  onDuplicateSelectedPanel?: () => void;
  onMultiplyDuplicateSelected?: () => void;
  onCutSelectedPanel?: () => void;
  onCopySelectedPanel?: () => void;
  onPastePanel?: () => void;
  onViewOccurrencesOnLayouts?: (panelId: string) => void;
}

type SortKey = 'none' | 'name' | 'length' | 'qty' | 'material' | 'notes';
type InputColumnId = 'name' | 'dimensions' | 'sizeOnSheet' | 'quantity' | 'material' | 'edging' | 'notes';

const DEFAULT_COLUMN_ORDER: InputColumnId[] = [
  'name',
  'dimensions',
  'sizeOnSheet',
  'quantity',
  'material',
  'edging',
  'notes',
];

const COLUMN_META: Record<
  InputColumnId,
  { label: string; defaultWidth: number; minWidth: number; sortKey?: SortKey }
> = {
  name: { label: 'Name', defaultWidth: 220, minWidth: 110, sortKey: 'name' },
  dimensions: { label: 'Dimensions', defaultWidth: 155, minWidth: 95, sortKey: 'length' },
  sizeOnSheet: { label: 'Size On Sheet', defaultWidth: 105, minWidth: 75 },
  quantity: { label: 'Quantity', defaultWidth: 65, minWidth: 50, sortKey: 'qty' },
  material: { label: 'Material', defaultWidth: 180, minWidth: 95, sortKey: 'material' },
  edging: { label: 'Edging', defaultWidth: 300, minWidth: 110 },
  notes: { label: 'Notes', defaultWidth: 180, minWidth: 80, sortKey: 'notes' },
};

const COL_ORDER_STORAGE_KEY = 'maxcut_input_columns_order_v1';
const COL_WIDTHS_STORAGE_KEY = 'maxcut_input_columns_widths_v1';

function loadColumnOrder(): InputColumnId[] {
  try {
    const raw = localStorage.getItem(COL_ORDER_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMN_ORDER;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_COLUMN_ORDER;
    const valid = parsed.filter((id): id is InputColumnId =>
      DEFAULT_COLUMN_ORDER.includes(id as InputColumnId)
    );
    const missing = DEFAULT_COLUMN_ORDER.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  } catch {
    return DEFAULT_COLUMN_ORDER;
  }
}

function loadColumnWidths(): Record<InputColumnId, number> {
  const defaults = Object.fromEntries(
    DEFAULT_COLUMN_ORDER.map((id) => [id, COLUMN_META[id].defaultWidth])
  ) as Record<InputColumnId, number>;
  try {
    const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    for (const id of DEFAULT_COLUMN_ORDER) {
      const n = Number(parsed[id]);
      if (Number.isFinite(n) && n >= COLUMN_META[id].minWidth && n <= 1200) {
        defaults[id] = Math.round(n);
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

export const InputItemsTab: React.FC<InputItemsTabProps> = ({
  selectedPanelId,
  onSelectPanelId,
  onOpenAddPanelModal,
  onOpenEditPanelModal,
  onOpenAddEdgingModal,
  onOpenEditEdgingModal,
  onOpenAddHardwareModal,
  onOpenEditHardwareModal,
  onOpenAddLabourModal,
  onOpenEditLabourModal,
  onOpenAddGroupModal,
  onImportCsvClick,
  onOpenProjectClick,
  showShortcuts = false,
  libraryFilterInputRef,
  onOpenMassChanges,
  onMatchGrainClick,
  onEditGrainMatchGroup,
  onManageGrainMatchGroups,
  onGroupSelected,
  onUngroupSelected,
  onMoveOutSelected,
  onMoveSelectedUp,
  onMoveSelectedDown,
  canGroupSelected = false,
  canUngroupSelected = false,
  canMoveOutSelected = false,
  canMoveSelectedUp = false,
  canMoveSelectedDown = false,
  onDuplicateSelectedPanel,
  onMultiplyDuplicateSelected,
  onCutSelectedPanel,
  onCopySelectedPanel,
  onPastePanel,
  onViewOccurrencesOnLayouts,
}) => {
  const {
    unit,
    materials,
    edgingMaterials,
    panels,
    setPanels,
    edgingItems,
    setEdgingItems,
    hardware,
    setHardware,
    labour,
    setLabour,
    groups,
    setGroups,
    settings,
    libraryTemplates,
    libraryItems,
    saveToLibrary,
    deleteLibraryItem,
    selectedItem,
    setSelectedItem,
    selectedIds,
    setSelectedIds,
    reOptimize,
  } = useProjectStore();

  const [libraryFilter, setLibraryFilter] = useState('');
  const [libraryQty, setLibraryQty] = useState(1);
  const [selectedLibraryKey, setSelectedLibraryKey] = useState<string>('*Panel');

  const [gridFilter, setGridFilter] = useState('');
  const [searchBarOpen, setSearchBarOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('none');
  const [sortAsc, setSortAsc] = useState(true);
  const [colOrder, setColOrder] = useState<InputColumnId[]>(loadColumnOrder);
  const [colWidths, setColWidths] = useState<Record<InputColumnId, number>>(loadColumnWidths);
  const [dragColId, setDragColId] = useState<InputColumnId | null>(null);
  const [dragOverColId, setDragOverColId] = useState<InputColumnId | null>(null);
  const [resizingColId, setResizingColId] = useState<InputColumnId | null>(null);
  const resizeStateRef = useRef<{ colId: InputColumnId; startX: number; startWidth: number } | null>(null);
  const dragSelectRef = useRef<{
    active: boolean;
    anchorId: string;
    baseSelected: string[];
    additive: boolean;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    const endDragSelect = () => {
      if (dragSelectRef.current?.active) {
        if (dragSelectRef.current.moved) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 0);
        }
        dragSelectRef.current = null;
      }
    };
    window.addEventListener('mouseup', endDragSelect);
    window.addEventListener('blur', endDragSelect);
    return () => {
      window.removeEventListener('mouseup', endDragSelect);
      window.removeEventListener('blur', endDragSelect);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(COL_ORDER_STORAGE_KEY, JSON.stringify(colOrder));
    } catch {
      // ignore storage errors
    }
  }, [colOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(colWidths));
    } catch {
      // ignore storage errors
    }
  }, [colWidths]);

  const startColumnResize = (colId: InputColumnId, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizeStateRef.current = { colId, startX: e.clientX, startWidth: colWidths[colId] };
    setResizingColId(colId);
    const onMove = (ev: MouseEvent) => {
      const st = resizeStateRef.current;
      if (!st) return;
      const next = Math.max(
        COLUMN_META[st.colId].minWidth,
        Math.min(1200, Math.round(st.startWidth + (ev.clientX - st.startX)))
      );
      setColWidths((prev) => (prev[st.colId] === next ? prev : { ...prev, [st.colId]: next }));
    };
    const onUp = () => {
      resizeStateRef.current = null;
      setResizingColId(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleColumnDrop = (targetId: InputColumnId) => {
    if (!dragColId || dragColId === targetId) {
      setDragColId(null);
      setDragOverColId(null);
      return;
    }
    setColOrder((prev) => {
      const next = prev.filter((id) => id !== dragColId);
      const targetIdx = next.indexOf(targetId);
      next.splice(targetIdx, 0, dragColId);
      return next;
    });
    setDragColId(null);
    setDragOverColId(null);
  };

  const totalTableWidth = useMemo(
    () => colOrder.reduce((sum, id) => sum + colWidths[id], 0),
    [colOrder, colWidths]
  );

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: SelectedInputItem;
  } | null>(null);
  const [contextSubMenu, setContextSubMenu] = useState<
    'mass_change' | 'match_grain' | 'exclude' | 'view' | null
  >(null);

  useEffect(() => {
    const close = () => {
      setContextMenu(null);
      setContextSubMenu(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchBarOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const edgingMap = useMemo(() => {
    const map: Record<string, EdgingMaterial> = {};
    for (const e of edgingMaterials) {
      map[e.id] = e;
    }
    return map;
  }, [edgingMaterials]);

  const selectRow = (item: SelectedInputItem, e?: React.MouseEvent) => {
    setSelectedItem(item);
    onSelectPanelId(item.kind === 'panel' ? item.id : null);
    if (item.kind === 'panel' && e && (e.ctrlKey || e.metaKey)) {
      setSelectedIds((prev) =>
        prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
      );
    } else if (item.kind === 'panel' && e && e.shiftKey && selectedPanelId) {
      const i1 = visiblePanelIds.indexOf(selectedPanelId);
      const i2 = visiblePanelIds.indexOf(item.id);
      if (i1 >= 0 && i2 >= 0) {
        const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
        setSelectedIds(visiblePanelIds.slice(lo, hi + 1));
      } else {
        const p1 = panels.findIndex((p) => p.id === selectedPanelId);
        const p2 = panels.findIndex((p) => p.id === item.id);
        if (p1 >= 0 && p2 >= 0) {
          const [lo, hi] = p1 < p2 ? [p1, p2] : [p2, p1];
          setSelectedIds(panels.slice(lo, hi + 1).map((p) => p.id));
        }
      }
    } else {
      setSelectedIds(item.kind === 'panel' ? [item.id] : []);
    }
  };

  const handlePanelMouseDown = (panel: PanelItem, e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (e.shiftKey) return; // let onClick handle Shift+Click range selection
    e.preventDefault(); // prevent native text selection while dragging
    const additive = e.ctrlKey || e.metaKey;
    dragSelectRef.current = {
      active: true,
      anchorId: panel.id,
      baseSelected: additive ? [...selectedIds] : [],
      additive,
      moved: false,
    };
    setSelectedItem({ kind: 'panel', id: panel.id });
    onSelectPanelId(panel.id);
    if (additive) {
      setSelectedIds((prev) =>
        prev.includes(panel.id) ? prev.filter((x) => x !== panel.id) : [...prev, panel.id]
      );
    } else {
      setSelectedIds([panel.id]);
    }
    suppressNextClickRef.current = true;
  };

  const handlePanelMouseEnter = (panel: PanelItem) => {
    const st = dragSelectRef.current;
    if (!st?.active) return;
    if (panel.id !== st.anchorId) st.moved = true;
    const i1 = visiblePanelIds.indexOf(st.anchorId);
    const i2 = visiblePanelIds.indexOf(panel.id);
    if (i1 < 0 || i2 < 0) return;
    const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
    const range = visiblePanelIds.slice(lo, hi + 1);
    const next = st.additive ? Array.from(new Set([...st.baseSelected, ...range])) : range;
    setSelectedIds(next);
    setSelectedItem({ kind: 'panel', id: panel.id });
    onSelectPanelId(panel.id);
  };

  const insertLibraryCabinet = (tpl: LibraryCabinetTemplate, multQty: number) => {
    const matId = settings.defaultMaterialId || materials[0]?.id || '';
    const edgeId = settings.defaultEdgingId || edgingMaterials[0]?.id;
    const thickness = materials.find((m) => m.id === matId)?.thickness ?? 16 / 25.4;
    const grpId = `grp-lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    const newGroup: GroupItem = {
      id: grpId,
      name: tpl.code,
      quantity: Math.max(1, multQty),
      notes: tpl.name,
      useForDescendantGroupName: true,
      enabled: true,
      collapsed: false,
    };

    const newPanels: PanelItem[] = tpl.parts.map((part, idx) => {
      const resolveFormula = (f: string) => {
        if (f === 'height' || f === 'door_height') return tpl.defaultHeight;
        if (f === 'width' || f === 'door_width') return tpl.defaultWidth;
        if (f === 'depth') return tpl.defaultDepth;
        if (f === 'shelf_depth') return Math.max(2, tpl.defaultDepth - 20 / 25.4);
        return Math.max(2, tpl.defaultWidth - 2 * thickness);
      };

      return {
        id: `panel-lib-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: part.name,
        groupTag: tpl.code,
        groupId: grpId,
        materialId: matId,
        length: resolveFormula(part.lengthFormula),
        width: resolveFormula(part.widthFormula),
        quantity: part.quantity,
        grain: 'length',
        rotationMode: 'allow_when_no_grain',
        edging: part.edgeAllRound
          ? { length1: edgeId, length2: edgeId, width1: edgeId, width2: edgeId }
          : part.edgeFrontOnly
            ? { length1: edgeId }
            : {},
        longExpansion: 0,
        shortExpansion: 0,
        enabled: true,
        notes: `Library Item ${tpl.code}`,
      };
    });

    setGroups((prev) => [...prev, newGroup]);
    setPanels((prev) => [...prev, ...newPanels]);
    if (newPanels[0]) {
      setSelectedItem({ kind: 'panel', id: newPanels[0].id });
      onSelectPanelId(newPanels[0].id);
    }
  };

  const insertSavedLibraryItem = (rec: LibraryItemRecord, multQty: number) => {
    const ts = Date.now();
    const qty = Math.max(1, multQty);
    if (rec.kind === 'panel' && rec.panelData) {
      const created: PanelItem = {
        ...JSON.parse(JSON.stringify(rec.panelData)),
        id: `panel-ulib-${ts}`,
        quantity: (rec.panelData.quantity || 1) * qty,
      };
      setPanels((prev) => [...prev, created]);
      setSelectedItem({ kind: 'panel', id: created.id });
      onSelectPanelId(created.id);
    } else if (rec.kind === 'edging' && rec.edgingData) {
      const created: EdgingInputItem = {
        ...rec.edgingData,
        id: `edg-ulib-${ts}`,
        quantity: (rec.edgingData.quantity || 1) * qty,
      };
      setEdgingItems((prev) => [...prev, created]);
      setSelectedItem({ kind: 'edging', id: created.id });
    } else if (rec.kind === 'hardware' && rec.hardwareData) {
      const created: HardwareItem = {
        ...rec.hardwareData,
        id: `hw-ulib-${ts}`,
        quantity: (rec.hardwareData.quantity || 1) * qty,
      };
      setHardware((prev) => [...prev, created]);
      setSelectedItem({ kind: 'hardware', id: created.id });
    } else if (rec.kind === 'labour' && rec.labourData) {
      const created: LabourItem = {
        ...rec.labourData,
        id: `lab-ulib-${ts}`,
        quantity: (rec.labourData.quantity || 1) * qty,
      };
      setLabour((prev) => [...prev, created]);
      setSelectedItem({ kind: 'labour', id: created.id });
    } else if (rec.kind === 'group' && rec.groupData) {
      const grpId = `grp-ulib-${ts}`;
      setGroups((prev) => [
        ...prev,
        {
          id: grpId,
          name: rec.groupData!.name,
          quantity: qty,
          notes: rec.groupData!.notes,
          useForDescendantGroupName: true,
          enabled: true,
          collapsed: false,
        },
      ]);
      if (rec.groupData.panels.length > 0) {
        setPanels((prev) => [
          ...prev,
          ...rec.groupData!.panels.map((p, idx) => ({
            ...JSON.parse(JSON.stringify(p)),
            id: `panel-ulib-${ts}-${idx}`,
            groupId: grpId,
            groupTag: rec.groupData!.name,
          })),
        ]);
      }
      if (rec.groupData.hardware.length > 0) {
        setHardware((prev) => [
          ...prev,
          ...rec.groupData!.hardware.map((h, idx) => ({
            ...h,
            id: `hw-ulib-${ts}-${idx}`,
            groupId: grpId,
          })),
        ]);
      }
      if (rec.groupData.labour.length > 0) {
        setLabour((prev) => [
          ...prev,
          ...rec.groupData!.labour.map((l, idx) => ({
            ...l,
            id: `lab-ulib-${ts}-${idx}`,
            groupId: grpId,
          })),
        ]);
      }
      if (rec.groupData.edgingItems.length > 0) {
        setEdgingItems((prev) => [
          ...prev,
          ...rec.groupData!.edgingItems.map((e, idx) => ({
            ...e,
            id: `edg-ulib-${ts}-${idx}`,
            groupId: grpId,
          })),
        ]);
      }
    }
  };

  const handleLibraryActivate = (itemKey: string) => {
    setSelectedLibraryKey(itemKey);
    if (itemKey === '*Panel') return onOpenAddPanelModal();
    if (itemKey === '*Edging') return onOpenAddEdgingModal();
    if (itemKey === '*Hardware') return onOpenAddHardwareModal();
    if (itemKey === '*Labour') return onOpenAddLabourModal();
    if (itemKey === '*Group') return onOpenAddGroupModal(null);

    const tpl = libraryTemplates.find((t) => t.code === itemKey);
    if (tpl) {
      insertLibraryCabinet(tpl, libraryQty);
      return;
    }
    const saved = libraryItems.find((li) => li.id === itemKey);
    if (saved) {
      insertSavedLibraryItem(saved, libraryQty);
    }
  };

  const libraryEntries = useMemo(() => {
    const q = libraryFilter.trim().toLowerCase();
    const base = [
      { key: '*Panel', label: '*Panel', type: 'panel' as const, deletable: false, title: 'Add Panel' },
      { key: '*Edging', label: '*Edging', type: 'edging' as const, deletable: false, title: 'Add Edging' },
      { key: '*Hardware', label: '*Hardware', type: 'hardware' as const, deletable: false, title: 'Add Hardware' },
      { key: '*Labour', label: '*Labor', type: 'labour' as const, deletable: false, title: 'Add Labor' },
      { key: '*Group', label: '*Group', type: 'group' as const, deletable: false, title: 'Add Group / Assembly' },
      ...libraryTemplates.map((t) => ({
        key: t.code,
        label: t.code,
        type: 'template' as const,
        deletable: false,
        title: t.name,
      })),
      ...libraryItems.map((li) => ({
        key: li.id,
        label: li.name,
        type: li.kind as 'panel' | 'edging' | 'hardware' | 'labour' | 'group',
        deletable: true,
        title: `Saved Library ${li.kind}: ${li.name}`,
      })),
    ];
    return q ? base.filter((b) => b.label.toLowerCase().includes(q) || b.title.toLowerCase().includes(q)) : base;
  }, [libraryFilter, libraryTemplates, libraryItems]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortAsc((v) => !v);
    else {
      setSortKey(k);
      setSortAsc(true);
    }
  };

  const filterQuery = gridFilter.trim().toLowerCase();

  const sortPanels = (list: PanelItem[]) => {
    const filtered = filterQuery
      ? list.filter((p) => {
          const mat = materials.find((m) => m.id === p.materialId)?.name || '';
          const dimsText = `${formatDimension(p.length, unit, true)} x ${formatDimension(p.width, unit, true)}`;
          const edgeNames = [p.edging.length1, p.edging.length2, p.edging.width1, p.edging.width2]
            .map((id) => (id ? edgingMap[id]?.name || id : '0'))
            .join(' - ');
          return (
            p.name.toLowerCase().includes(filterQuery) ||
            mat.toLowerCase().includes(filterQuery) ||
            dimsText.toLowerCase().includes(filterQuery) ||
            edgeNames.toLowerCase().includes(filterQuery) ||
            (p.groupTag || '').toLowerCase().includes(filterQuery) ||
            (p.notes || '').toLowerCase().includes(filterQuery)
          );
        })
      : list;
    if (sortKey === 'none') return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'length') cmp = a.length * a.width - b.length * b.width;
      else if (sortKey === 'qty') cmp = a.quantity - b.quantity;
      else if (sortKey === 'material') {
        const ma = materials.find((m) => m.id === a.materialId)?.name || '';
        const mb = materials.find((m) => m.id === b.materialId)?.name || '';
        cmp = ma.localeCompare(mb);
      } else if (sortKey === 'notes') {
        cmp = (a.notes || '').localeCompare(b.notes || '');
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  };

  const isEmptyJob =
    panels.length === 0 &&
    edgingItems.length === 0 &&
    hardware.length === 0 &&
    labour.length === 0 &&
    groups.length === 0;

  const handleSaveItemToLibrary = (item: SelectedInputItem) => {
    const ts = Date.now();
    if (item.kind === 'panel') {
      const p = panels.find((x) => x.id === item.id);
      if (!p) return;
      const { id: _id, ...rest } = p;
      saveToLibrary({ id: `ulib-p-${ts}`, kind: 'panel', name: p.name || 'Saved Panel', panelData: rest });
    } else if (item.kind === 'edging') {
      const e = edgingItems.find((x) => x.id === item.id);
      if (!e) return;
      const { id: _id, ...rest } = e;
      saveToLibrary({ id: `ulib-e-${ts}`, kind: 'edging', name: e.name, edgingData: rest });
    } else if (item.kind === 'hardware') {
      const h = hardware.find((x) => x.id === item.id);
      if (!h) return;
      const { id: _id, ...rest } = h;
      saveToLibrary({ id: `ulib-h-${ts}`, kind: 'hardware', name: h.name, hardwareData: rest });
    } else if (item.kind === 'labour') {
      const l = labour.find((x) => x.id === item.id);
      if (!l) return;
      const { id: _id, ...rest } = l;
      saveToLibrary({ id: `ulib-l-${ts}`, kind: 'labour', name: l.name, labourData: rest });
    } else if (item.kind === 'group') {
      const g = groups.find((x) => x.id === item.id);
      if (!g) return;
      saveToLibrary({
        id: `ulib-g-${ts}`,
        kind: 'group',
        name: g.name,
        groupData: {
          name: g.name,
          notes: g.notes,
          panels: panels.filter((p) => p.groupId === g.id).map(({ id: _id, ...rest }) => rest),
          edgingItems: edgingItems.filter((e) => e.groupId === g.id).map(({ id: _id, ...rest }) => rest),
          hardware: hardware.filter((h) => h.groupId === g.id).map(({ id: _id, ...rest }) => rest),
          labour: labour.filter((l) => l.groupId === g.id).map(({ id: _id, ...rest }) => rest),
        },
      });
    }
  };

  const renderPanelRow = (panel: PanelItem, indentLevel: number) => {
    const isActive =
      (selectedItem?.kind === 'panel' && selectedItem.id === panel.id) ||
      (selectedIds.length <= 1 && selectedPanelId === panel.id);
    const isSel = isActive || selectedIds.includes(panel.id);
    const rowHighlightClass = isActive
      ? 'bg-[#b1d6f0] text-[#283566]'
      : isSel
        ? 'bg-[#cde6f7] text-[#283566]'
        : 'bg-white hover:bg-[#f2f8fe]';
    const mat = materials.find(
      (m) =>
        m.id === panel.materialId ||
        m.name.trim().toLowerCase() === (panel.materialId || '').trim().toLowerCase()
    );
    const dims = computePanelDimensions(panel, edgingMap, settings.subtractEdgingFromCutSize);
    const e1Name = panel.edging.length1 ? edgingMap[panel.edging.length1]?.name || '1' : '0';
    const e2Name = panel.edging.length2 ? edgingMap[panel.edging.length2]?.name || '1' : '0';
    const w1Name = panel.edging.width1 ? edgingMap[panel.edging.width1]?.name || '1' : '0';
    const w2Name = panel.edging.width2 ? edgingMap[panel.edging.width2]?.name || '1' : '0';
    const edgeFormatted = `${e1Name} - ${e2Name} - ${w1Name} - ${w2Name}`;
    const hasDifferentCutSize =
      Math.abs(dims.cutLength - dims.finishedLength) > 1e-4 ||
      Math.abs(dims.cutWidth - dims.finishedWidth) > 1e-4;
    const grpMult = computeGroupMultiplier(panel.groupId, groups);
    const effectiveDisabled = !panel.enabled || !grpMult.enabled;

    const grooveCount = panel.groovesList?.length || (panel.grooving?.enabled ? 1 : 0);
    const holeCount = panel.holesList?.length || (panel.holes?.enabled ? 2 : 0);

    return (
      <div
        key={panel.id}
        onMouseDown={(e) => handlePanelMouseDown(panel, e)}
        onMouseEnter={() => handlePanelMouseEnter(panel)}
        onClick={(e) => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          selectRow({ kind: 'panel', id: panel.id }, e);
        }}
        onDoubleClick={() => onOpenEditPanelModal(panel)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!(selectedIds.length > 1 && selectedIds.includes(panel.id))) {
            selectRow({ kind: 'panel', id: panel.id });
          }
          setContextMenu({ x: e.clientX, y: e.clientY, item: { kind: 'panel', id: panel.id } });
        }}
        className={`flex items-center text-[11.5px] h-[22px] cursor-pointer select-none text-[#3f5089] ${
          effectiveDisabled ? 'line-through opacity-50' : ''
        } ${rowHighlightClass}`}
      >
        {colOrder.map((colId) => {
          const w = colWidths[colId];
          if (colId === 'name') {
            return (
              <div
                key={colId}
                className="shrink-0 px-2 flex items-center gap-1.5 truncate relative h-full"
                style={{ width: w, paddingLeft: `${18 + indentLevel * 16}px` }}
              >
                <span
                  className="pointer-events-none absolute left-0 top-0 bottom-0 bg-white"
                  style={{ width: `${36 + indentLevel * 16}px` }}
                />
                <span
                  className="pointer-events-none absolute top-0 bottom-0 border-l border-[#cccccc]"
                  style={{ left: `${9 + indentLevel * 16}px` }}
                />
                <span
                  className="pointer-events-none absolute top-1/2 w-[7px] border-t border-[#cccccc]"
                  style={{ left: `${9 + indentLevel * 16}px` }}
                />
                <img src="/icons/maxcut/panel.png" alt="" className="relative z-[1] w-[15px] h-[15px] object-contain shrink-0" />
                <span className="truncate" title={panel.name}>{panel.name}</span>
                {(grooveCount > 0 || holeCount > 0) && (
                  <span
                    className="text-[9px] px-1 rounded bg-[#ede9fe] text-[#5b21b6] shrink-0"
                    title={`${grooveCount} groove(s), ${holeCount} hole(s)`}
                  >
                    {grooveCount > 0 ? `G${grooveCount}` : ''}
                    {holeCount > 0 ? ` H${holeCount}` : ''}
                  </span>
                )}
              </div>
            );
          }
          if (colId === 'dimensions') {
            return (
              <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">
                {formatDimension(panel.length, unit, true)} x {formatDimension(panel.width, unit, true)}
              </div>
            );
          }
          if (colId === 'sizeOnSheet') {
            return (
              <div key={colId} style={{ width: w }} className="shrink-0 px-1.5 text-center truncate">
                {hasDifferentCutSize
                  ? `${formatDimension(dims.cutLength, unit, true)} x ${formatDimension(dims.cutWidth, unit, true)}`
                  : '-'}
              </div>
            );
          }
          if (colId === 'quantity') {
            return (
              <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">
                {panel.quantity}
                {grpMult.multiplier > 1 && (
                  <span className="text-[10px] text-[#b45309] ml-0.5">({panel.quantity * grpMult.multiplier})</span>
                )}
              </div>
            );
          }
          if (colId === 'material') {
            return (
              <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate" title={mat?.name || panel.materialId || ''}>
                {mat?.name || panel.materialId || ''}
              </div>
            );
          }
          if (colId === 'edging') {
            return (
              <div key={colId} style={{ width: w }} className="shrink-0 px-2 flex items-center justify-between gap-2 overflow-hidden">
                <span className="truncate" title={edgeFormatted}>{edgeFormatted}</span>
                {panel.grainMatchGroup && (
                  <span className="text-[9.5px] px-1 bg-[#fef3c7] border border-[#f59e0b] text-[#92400e] rounded shrink-0">
                    GM:{panel.grainMatchGroup}
                    {panel.grainMatchPosition ? ` (${panel.grainMatchPosition})` : ''}
                  </span>
                )}
              </div>
            );
          }
          return (
            <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate text-[#444]" title={panel.notes || ''}>
              {panel.notes || ''}
            </div>
          );
        })}
      </div>
    );
  };

  const renderGroupBranch = (grp: GroupItem, depth: number): React.ReactNode => {
    const isSel = selectedItem?.kind === 'group' && selectedItem.id === grp.id;
    const childGroups = groups.filter((g) => g.parentGroupId === grp.id);
    const childPanels = sortPanels(panels.filter((p) => p.groupId === grp.id));
    const childEdging = edgingItems.filter((e) => e.groupId === grp.id);
    const childHw = hardware.filter((h) => h.groupId === grp.id);
    const childLab = labour.filter((l) => l.groupId === grp.id);
    const childCount = childGroups.length + childPanels.length + childEdging.length + childHw.length + childLab.length;

    return (
      <React.Fragment key={grp.id}>
        <div
          onClick={() => selectRow({ kind: 'group', id: grp.id })}
          onDoubleClick={() => onOpenAddGroupModal(grp)}
          onContextMenu={(e) => {
            e.preventDefault();
            selectRow({ kind: 'group', id: grp.id });
            setContextMenu({ x: e.clientX, y: e.clientY, item: { kind: 'group', id: grp.id } });
          }}
          className={`flex items-center text-[11.5px] py-[2px] cursor-pointer border-b border-[#e5e5e5] font-semibold ${
            !grp.enabled ? 'line-through opacity-50' : ''
          } ${isSel ? 'bg-[#b1d6f0] text-[#283566]' : 'bg-[#f7f7f7] hover:bg-[#eaf4ff] text-[#101040]'}`}
        >
          <div
            className="w-[365px] shrink-0 px-2 flex items-center gap-1.5 truncate"
            style={{ paddingLeft: `${6 + depth * 16}px` }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setGroups((prev) =>
                  prev.map((x) => (x.id === grp.id ? { ...x, collapsed: !x.collapsed } : x))
                );
              }}
              className="p-0.5 hover:bg-black/10 rounded"
            >
              {grp.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <img src="/icons/maxcut/group.png" alt="" className="w-[15px] h-[15px] object-contain shrink-0" />
            <span className="truncate">{grp.name}</span>
            <span className="text-[10px] font-normal text-[#666]">({childCount} items)</span>
          </div>
          <div className="w-[115px] shrink-0 px-1.5 text-[#666] font-normal">Group</div>
          <div className="w-[55px] shrink-0 px-1.5 text-[#b45309]">×{grp.quantity}</div>
          <div className="flex-1 px-2 text-[10.5px] font-normal text-[#555] truncate">
            {grp.notes || 'Double-click to edit group multiplier & settings'}
          </div>
        </div>
        {!grp.collapsed && (
          <>
            {childGroups.map((cg) => renderGroupBranch(cg, depth + 1))}
            {childPanels.map((p) => renderPanelRow(p, depth + 1))}
            {childEdging.map((item) => renderEdgingRow(item, depth + 1))}
            {childHw.map((hw) => renderHardwareRow(hw, depth + 1))}
            {childLab.map((lab) => renderLabourRow(lab, depth + 1))}
          </>
        )}
      </React.Fragment>
    );
  };

  const renderEdgingRow = (item: EdgingInputItem, indentLevel: number) => {
    const mat = edgingMaterials.find((m) => m.id === item.edgingMaterialId);
    const isSel = selectedItem?.kind === 'edging' && selectedItem.id === item.id;
    return (
      <div
        key={item.id}
        onClick={() => selectRow({ kind: 'edging', id: item.id })}
        onDoubleClick={() => onOpenEditEdgingModal(item)}
        onContextMenu={(e) => {
          e.preventDefault();
          selectRow({ kind: 'edging', id: item.id });
          setContextMenu({ x: e.clientX, y: e.clientY, item: { kind: 'edging', id: item.id } });
        }}
        className={`flex items-center text-[11.5px] py-[2px] cursor-pointer border-b border-[#f0f0f0] text-[#101040] ${
          item.enabled === false ? 'line-through opacity-50' : ''
        } ${isSel ? 'bg-[#b1d6f0] text-[#283566]' : 'bg-white hover:bg-[#e8f2fc]'}`}
      >
        {colOrder.map((colId) => {
          const w = colWidths[colId];
          if (colId === 'name') {
            return (
              <div key={colId} className="shrink-0 px-2 flex items-center gap-1.5 truncate" style={{ width: w, paddingLeft: `${8 + indentLevel * 16}px` }}>
                <img src="/icons/maxcut/edging.png" alt="" className="w-[15px] h-[15px] object-contain shrink-0" />
                <span className="truncate">{item.name}</span>
              </div>
            );
          }
          if (colId === 'dimensions') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">{formatDimension(item.length, unit, true)}</div>;
          if (colId === 'sizeOnSheet') return <div key={colId} style={{ width: w }} className="shrink-0 px-1.5 text-center truncate">-</div>;
          if (colId === 'quantity') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">{item.quantity}</div>;
          if (colId === 'material') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">{mat?.name || 'Edging'}</div>;
          if (colId === 'edging') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">{item.machiningCharge || mat?.name || '-'}</div>;
          return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate text-[#444]" title={item.notes || ''}>{item.notes || ''}</div>;
        })}
      </div>
    );
  };

  const renderHardwareRow = (hw: HardwareItem, indentLevel: number) => {
    const isSel = selectedItem?.kind === 'hardware' && selectedItem.id === hw.id;
    return (
      <div
        key={hw.id}
        onClick={() => selectRow({ kind: 'hardware', id: hw.id })}
        onDoubleClick={() => onOpenEditHardwareModal(hw)}
        onContextMenu={(e) => {
          e.preventDefault();
          selectRow({ kind: 'hardware', id: hw.id });
          setContextMenu({ x: e.clientX, y: e.clientY, item: { kind: 'hardware', id: hw.id } });
        }}
        className={`flex items-center text-[11.5px] py-[2px] cursor-pointer border-b border-[#f0f0f0] text-[#101040] ${
          hw.enabled === false ? 'line-through opacity-50' : ''
        } ${isSel ? 'bg-[#b1d6f0] text-[#283566]' : 'bg-white hover:bg-[#e8f2fc]'}`}
      >
        {colOrder.map((colId) => {
          const w = colWidths[colId];
          if (colId === 'name') {
            return (
              <div key={colId} className="shrink-0 px-2 flex items-center gap-1.5 truncate" style={{ width: w, paddingLeft: `${8 + indentLevel * 16}px` }}>
                <img src="/icons/maxcut/hardware.png" alt="" className="w-[15px] h-[15px] object-contain shrink-0" />
                <span className="truncate">{hw.name}</span>
              </div>
            );
          }
          if (colId === 'dimensions') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate">{hw.code || '-'}</div>;
          if (colId === 'sizeOnSheet') return <div key={colId} style={{ width: w }} className="shrink-0 px-1.5 text-center">-</div>;
          if (colId === 'quantity') return <div key={colId} style={{ width: w }} className="shrink-0 px-2">{hw.quantity}</div>;
          if (colId === 'material') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">Hardware ({hw.unitDescription || 'each'})</div>;
          if (colId === 'edging') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate">-</div>;
          return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate" title={hw.notes || ''}>{hw.notes || ''}</div>;
        })}
      </div>
    );
  };

  const renderLabourRow = (lab: LabourItem, indentLevel: number) => {
    const isSel = selectedItem?.kind === 'labour' && selectedItem.id === lab.id;
    return (
      <div
        key={lab.id}
        onClick={() => selectRow({ kind: 'labour', id: lab.id })}
        onDoubleClick={() => onOpenEditLabourModal(lab)}
        onContextMenu={(e) => {
          e.preventDefault();
          selectRow({ kind: 'labour', id: lab.id });
          setContextMenu({ x: e.clientX, y: e.clientY, item: { kind: 'labour', id: lab.id } });
        }}
        className={`flex items-center text-[11.5px] py-[2px] cursor-pointer border-b border-[#f0f0f0] text-[#101040] ${
          lab.enabled === false ? 'line-through opacity-50' : ''
        } ${isSel ? 'bg-[#b1d6f0] text-[#283566]' : 'bg-white hover:bg-[#e8f2fc]'}`}
      >
        {colOrder.map((colId) => {
          const w = colWidths[colId];
          if (colId === 'name') {
            return (
              <div key={colId} className="shrink-0 px-2 flex items-center gap-1.5 truncate" style={{ width: w, paddingLeft: `${8 + indentLevel * 16}px` }}>
                <img src="/icons/maxcut/labour.png" alt="" className="w-[15px] h-[15px] object-contain shrink-0" />
                <span className="truncate">{lab.name}</span>
              </div>
            );
          }
          if (colId === 'dimensions') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate">{lab.calcMode || 'per_hour'}</div>;
          if (colId === 'sizeOnSheet') return <div key={colId} style={{ width: w }} className="shrink-0 px-1.5 text-center">-</div>;
          if (colId === 'quantity') return <div key={colId} style={{ width: w }} className="shrink-0 px-2">{lab.quantity}</div>;
          if (colId === 'material') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 truncate">Labor ({lab.unitDescription || 'hours'})</div>;
          if (colId === 'edging') return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate">-</div>;
          return <div key={colId} style={{ width: w }} className="shrink-0 px-2 text-[#555] truncate" title={lab.notes || ''}>{lab.notes || ''}</div>;
        })}
      </div>
    );
  };

  const rootGroups = groups.filter((g) => !g.parentGroupId);
  const rootPanels = sortPanels(panels.filter((p) => !p.groupId));
  const rootEdging = edgingItems.filter((e) => !e.groupId);
  const rootHardware = hardware.filter((h) => !h.groupId);
  const rootLabour = labour.filter((l) => !l.groupId);

  const visiblePanelIds: string[] = [];
  const collectGroupPanels = (grp: GroupItem) => {
    if (grp.collapsed) return;
    for (const cg of groups.filter((g) => g.parentGroupId === grp.id)) collectGroupPanels(cg);
    for (const p of sortPanels(panels.filter((x) => x.groupId === grp.id))) visiblePanelIds.push(p.id);
  };
  for (const g of rootGroups) collectGroupPanels(g);
  for (const p of rootPanels) visiblePanelIds.push(p.id);

  return (
    <div className="flex-1 flex min-h-0 bg-[#ffffff] text-[#000] font-sans text-[12px] select-none px-[4px] pb-[4px] gap-[4px]">
      {/* Left Dock Panel: Authentic MaxCut Library */}
      <aside className="relative w-[clamp(178px,14vw,250px)] shrink-0 flex flex-col bg-[#ffffff]">
        {showShortcuts && (
          <span className="pointer-events-none absolute -top-1.5 -left-1 z-40 whitespace-nowrap rounded-[3px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[11px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)]">
            Ctrl+L
          </span>
        )}
        {/* Dark-bordered Library Box (matches real_body.png: Filter+Qty sits cleanly below) */}
        <div className="flex-1 min-h-0 flex flex-col border border-[#444444] rounded-[2px] bg-[#ffffff] overflow-hidden">
          <div className="mc-dock-header flex items-center justify-between px-[6px] h-[22px] shrink-0">
            <span className="font-normal text-[12px] text-[#000]">Library</span>
            <img
              src="/icons/maxcut/help.png"
              alt="Library Help"
              title="Double-click any item to insert into job; right-click any job item to save it to Library"
              className="w-[17px] h-[17px] object-contain cursor-pointer"
            />
          </div>

          <div className="bg-[#ffffff] border-b border-[#ececec] px-2 py-[3px] text-center text-[11px] text-[#222] shrink-0">
            Library Item Name
          </div>

          <div
            tabIndex={0}
            onKeyDown={(e) => {
              const idx = libraryEntries.findIndex((it) => it.key === selectedLibraryKey);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                const nextIdx = Math.min(libraryEntries.length - 1, idx + 1);
                if (libraryEntries[nextIdx]) setSelectedLibraryKey(libraryEntries[nextIdx].key);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const prevIdx = Math.max(0, idx - 1);
                if (libraryEntries[prevIdx]) setSelectedLibraryKey(libraryEntries[prevIdx].key);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                handleLibraryActivate(selectedLibraryKey);
              }
            }}
            className="flex-1 overflow-y-auto outline-none"
          >
            {libraryEntries.map((item) => {
              const isSelected = selectedLibraryKey === item.key;
              const iconSrc =
                item.type === 'panel'
                  ? '/icons/maxcut/panel.png'
                  : item.type === 'edging'
                    ? '/icons/maxcut/edging.png'
                    : item.type === 'hardware'
                      ? '/icons/maxcut/hardware.png'
                      : item.type === 'labour'
                        ? '/icons/maxcut/labour.png'
                        : '/icons/maxcut/group.png';
              return (
                <div
                  key={item.key}
                  onClick={() => setSelectedLibraryKey(item.key)}
                  onDoubleClick={() => handleLibraryActivate(item.key)}
                  title={`${item.title} (Double-click to insert)`}
                  className={`group flex items-center justify-between gap-1 px-[6px] h-[20px] cursor-pointer select-none ${
                    isSelected ? 'bg-[#dadada]' : 'hover:bg-[#eef5fd]'
                  }`}
                >
                  <div className="flex items-center gap-[5px] truncate">
                    <img src={iconSrc} alt="" className="w-[15px] h-[15px] object-contain shrink-0" />
                    <span className="text-[12px] text-[#101040] truncate leading-none">
                      {item.label}
                    </span>
                  </div>
                  {item.deletable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteLibraryItem(item.key);
                      }}
                      title="Delete from Library"
                      className="opacity-0 group-hover:opacity-100 text-[#dc2626] hover:bg-[#fee2e2] p-0.5 rounded"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Filter + Qty Row (Detached below Library border, matching real_body.png!) */}
        <div className="pt-[4px] bg-[#ffffff] flex items-center gap-[5px] shrink-0">
          <input
            ref={libraryFilterInputRef}
            type="text"
            value={libraryFilter}
            onChange={(e) => {
              setLibraryFilter(e.target.value);
              const q = e.target.value.trim().toLowerCase();
              const first = libraryEntries.find((it) => it.label.toLowerCase().includes(q));
              if (first) setSelectedLibraryKey(first.key);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleLibraryActivate(selectedLibraryKey);
              }
            }}
            placeholder="Filter Library"
            className="flex-1 min-w-0 h-[22px] border border-[#6e6e6e] focus:border-[#0078d7] bg-[#ffffff] px-1.5 text-[11px] italic text-[#111] placeholder:text-[#333] focus:not-italic focus:outline-none"
          />
          <span className="text-[12px] text-[#000] shrink-0">Qty</span>
          <input
            type="number"
            min={1}
            value={libraryQty}
            onChange={(e) => setLibraryQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-[36px] h-[22px] border border-[#8c8c8c] bg-[#ffffff] px-1 text-[11px] text-[#000] focus:outline-none focus:border-[#0078d7]"
          />
        </div>
      </aside>

      {/* Main Right Panel: Authentic MaxCut Input Items Grid */}
      <section className={`flex-1 flex flex-col border rounded-[2px] bg-[#ffffff] overflow-hidden ${isEmptyJob ? 'border-[#e0e0e0]' : 'border-[#444444]'}`}>
        {/* Input Items Header Bar (Clean & unobtrusive — exact match to real MaxCut!) */}
        <div
          className={`px-[6px] h-[22px] text-[12px] flex items-center justify-between shrink-0 ${
            isEmptyJob
              ? 'bg-[#fafafa] border-b border-[#ececec] text-[#cccccc]'
              : 'mc-dock-header text-[#000]'
          }`}
        >
          <span className="font-normal">
            Input Items {selectedIds.length > 1 ? `(${selectedIds.length} selected)` : ''}
          </span>
        </div>

        {/* Built-in Ctrl+F Search Bar (Matches Original MaxCut) */}
        {searchBarOpen && (
          <div className="bg-white border-b border-[#d5d5d5] px-2.5 py-2 flex items-center gap-1.5 shrink-0">
            <input
              ref={searchInputRef}
              type="text"
              aria-label="Find in Input Items"
              value={gridFilter}
              onChange={(e) => setGridFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setGridFilter('');
                  setSearchBarOpen(false);
                }
              }}
              className="w-[220px] h-[24px] border border-[#0078d7] bg-white px-2 text-[12px] text-[#111] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setGridFilter('');
                setSearchBarOpen(false);
              }}
              className="h-[24px] min-w-[62px] px-3 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[1px] cursor-pointer"
            >
              Close
            </button>
          </div>
        )}

        {/* Main Scrollable Grid (Sticky Headers + Rows with real Horizontal & Vertical Scrollbars) */}
        <div className="flex-1 min-h-0 relative overflow-auto bg-[#ffffff]">
          <div
            className={isEmptyJob ? 'h-full flex flex-col' : 'w-full'}
            style={isEmptyJob ? undefined : { minWidth: totalTableWidth }}
          >
            {/* Resizable & Drag-to-Reorder Column Headers (including Notes) */}
            <div
              className={`sticky top-0 z-10 flex items-center border-b border-[#e5e5e5] bg-[#ffffff] text-[11px] h-[22px] shrink-0 ${
                isEmptyJob ? 'text-[#cccccc]' : 'text-[#222]'
              }`}
            >
              {colOrder.map((colId) => {
                const meta = COLUMN_META[colId];
                const isDragging = dragColId === colId;
                const isDragOver = dragOverColId === colId && dragColId !== colId;
                return (
                  <div
                    key={colId}
                    style={{ width: colWidths[colId] }}
                    draggable={!resizingColId}
                    onDragStart={(e) => {
                      if (resizingColId) {
                        e.preventDefault();
                        return;
                      }
                      setDragColId(colId);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', colId);
                    }}
                    onDragOver={(e) => {
                      if (!dragColId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverColId !== colId) setDragOverColId(colId);
                    }}
                    onDragLeave={() => {
                      if (dragOverColId === colId) setDragOverColId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleColumnDrop(colId);
                    }}
                    onDragEnd={() => {
                      setDragColId(null);
                      setDragOverColId(null);
                    }}
                    onClick={() => {
                      if (meta.sortKey) toggleSort(meta.sortKey);
                    }}
                    title="Click to sort · Drag header to move column · Drag right edge to resize"
                    className={`relative shrink-0 h-full px-2 flex items-center justify-center font-normal border-r border-[#ececec] whitespace-nowrap select-none cursor-grab active:cursor-grabbing hover:bg-[#eaf4ff] ${
                      isDragging ? 'opacity-45 bg-[#dceeff]' : ''
                    } ${isDragOver ? 'border-l-2 border-l-[#0078d7] bg-[#e5f1fb]' : ''}`}
                  >
                    <span className="truncate">
                      {meta.label}
                      {meta.sortKey && sortKey === meta.sortKey ? (sortAsc ? ' ▲' : ' ▼') : ''}
                    </span>
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      title="Drag to resize column (double-click to reset)"
                      onMouseDown={(e) => startColumnResize(colId, e)}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setColWidths((prev) => ({ ...prev, [colId]: meta.defaultWidth }));
                      }}
                      className="absolute right-0 top-0 bottom-0 w-[6px] cursor-col-resize hover:bg-[#0078d7]/40 z-20"
                    />
                  </div>
                );
              })}
            </div>

            {isEmptyJob ? (
              <div className="flex-1 flex items-center justify-center p-4 pb-10">
                <div className="w-full max-w-[505px] border border-[#333333] bg-[#efefef] shadow-[1px_2px_4px_rgba(0,0,0,0.12)] select-none">
                  <div className="border-b border-[#4a4a4a] bg-gradient-to-b from-[#d8d8d8] to-[#cbcbcb] px-2 h-[22px] flex items-center text-[12px] text-[#000] font-normal">
                    Add input items to your job
                  </div>
                  <div className="pt-[18px] pb-[22px] px-4 text-center space-y-[16px]">
                    <div className="text-[12px] text-[#000]">What would you like to do?</div>
                    <div className="flex items-center justify-center gap-[10px]">
                      <button
                        type="button"
                        onClick={onOpenAddPanelModal}
                        className="mc-gloss-btn w-[148px] h-[72px] flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <img src="/icons/maxcut/button_add.png" alt="" className="w-[20px] h-[20px] object-contain" />
                        <span className="text-[12px] text-[#000]">Add</span>
                      </button>
                      <button
                        type="button"
                        onClick={onImportCsvClick}
                        className="mc-gloss-btn w-[148px] h-[72px] flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <svg viewBox="0 0 20 20" className="w-[20px] h-[20px]">
                          <rect x="2.5" y="2.5" width="13" height="14" rx="1" fill="#f7fbff" stroke="#6c9ed0" strokeWidth="1.2" />
                          <path d="M2.5 6.5h13M7 6.5v10" stroke="#8fb8e0" strokeWidth="1" />
                          <path d="M10.5 11.5h6.5m-2.5-2.5l2.5 2.5-2.5 2.5" fill="none" stroke="#3b7dc4" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="text-[12px] text-[#000]">Import</span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenProjectClick}
                        className="mc-gloss-btn w-[148px] h-[72px] flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <img src="/icons/maxcut/open.png" alt="" className="w-[20px] h-[20px] object-contain" />
                        <span className="text-[12px] text-[#000]">Open</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                {rootGroups.map((g) => renderGroupBranch(g, 0))}
                {rootPanels.map((p) => renderPanelRow(p, 0))}
                {rootEdging.map((e) => renderEdgingRow(e, 0))}
                {rootHardware.map((h) => renderHardwareRow(h, 0))}
                {rootLabour.map((l) => renderLabourRow(l, 0))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Right-Click Context Menu (Matches Real MaxCut 2.9.6.8) */}
      {contextMenu && (() => {
        const it = contextMenu.item;
        const activePanel = it.kind === 'panel' ? panels.find((p) => p.id === it.id) : undefined;
        const activeGroup = it.kind === 'group' ? groups.find((g) => g.id === it.id) : undefined;
        const isPanel = it.kind === 'panel';
        const isGroup = it.kind === 'group';
        const isExcluded = isPanel ? activePanel?.enabled === false : false;
        const hasGrainMatchGroup = Boolean(activePanel?.grainMatchGroup);
        const itemName =
          activePanel?.name ||
          activeGroup?.name ||
          edgingItems.find((e) => e.id === it.id)?.name ||
          hardware.find((h) => h.id === it.id)?.name ||
          labour.find((l) => l.id === it.id)?.name ||
          '';
        const existingLibMatch = libraryItems.find(
          (lib) => lib.kind === it.kind && lib.name === itemName
        );
        const menuHeight = 520;
        const menuWidth = 235;
        const openLeft = contextMenu.x + menuWidth + 190 > window.innerWidth;

        const closeCtx = () => {
          setContextMenu(null);
          setContextSubMenu(null);
        };

        const openEditForItem = () => {
          closeCtx();
          if (it.kind === 'panel' && activePanel) onOpenEditPanelModal(activePanel);
          else if (it.kind === 'edging') {
            const e = edgingItems.find((x) => x.id === it.id);
            if (e) onOpenEditEdgingModal(e);
          } else if (it.kind === 'hardware') {
            const h = hardware.find((x) => x.id === it.id);
            if (h) onOpenEditHardwareModal(h);
          } else if (it.kind === 'labour') {
            const l = labour.find((x) => x.id === it.id);
            if (l) onOpenEditLabourModal(l);
          } else if (it.kind === 'group' && activeGroup) {
            onOpenAddGroupModal(activeGroup);
          }
        };

        const deleteCtxItem = () => {
          closeCtx();
          if (it.kind === 'panel') setPanels((prev) => prev.filter((x) => x.id !== it.id));
          else if (it.kind === 'edging') setEdgingItems((prev) => prev.filter((x) => x.id !== it.id));
          else if (it.kind === 'hardware') setHardware((prev) => prev.filter((x) => x.id !== it.id));
          else if (it.kind === 'labour') setLabour((prev) => prev.filter((x) => x.id !== it.id));
          else if (it.kind === 'group') {
            setPanels((prev) => prev.map((p) => (p.groupId === it.id ? { ...p, groupId: undefined } : p)));
            setGroups((prev) => prev.filter((x) => x.id !== it.id));
          }
          setSelectedItem(null);
          onSelectPanelId(null);
        };

        return (
          <div
            style={{
              left: Math.max(4, Math.min(contextMenu.x, window.innerWidth - menuWidth - 8)),
              top: Math.max(4, Math.min(contextMenu.y, window.innerHeight - menuHeight)),
            }}
            className="fixed z-50 w-[235px] bg-[#f2f2f2] border border-[#a0a0a0] shadow-[2px_3px_10px_rgba(0,0,0,0.28)] py-1 text-[12px] text-[#111] select-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute left-7 top-0 bottom-0 w-px bg-[#dcdcdc]" />

            {/* Mass Change ▶ */}
            <div className="relative" onMouseEnter={() => setContextSubMenu('mass_change')}>
              <button
                type="button"
                className={`w-full flex items-center justify-between text-left pr-2.5 py-1 border ${
                  contextSubMenu === 'mass_change'
                    ? 'bg-[#b5d7f3] border-[#7eb4ea]'
                    : 'border-transparent hover:bg-[#b5d7f3]'
                }`}
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <img src="/icons/maxcut/sml_button_mass_change.png" alt="" className="w-4 h-4 object-contain" />
                  </span>
                  <span className="pl-2">Mass Change</span>
                </span>
                <span className="text-[9px] text-[#222]">▶</span>
              </button>
              {contextSubMenu === 'mass_change' && (
                <div
                  className={`absolute top-0 z-50 w-44 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] ${
                    openLeft ? 'right-full' : 'left-full'
                  }`}
                >
                  {MASS_CHANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        closeCtx();
                        onOpenMassChanges?.(opt);
                      }}
                      className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3] border border-transparent hover:border-[#7eb4ea]"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Match Grain ▶ */}
            <div className="relative" onMouseEnter={() => setContextSubMenu('match_grain')}>
              <button
                type="button"
                disabled={!isPanel}
                className={`w-full flex items-center justify-between text-left pr-2.5 py-1 border disabled:opacity-45 disabled:pointer-events-none ${
                  contextSubMenu === 'match_grain'
                    ? 'bg-[#b5d7f3] border-[#7eb4ea]'
                    : 'border-transparent hover:bg-[#b5d7f3]'
                }`}
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <img src="/icons/maxcut/matchgrain.png" alt="" className="w-4 h-4 object-contain" />
                  </span>
                  <span className="pl-2">Match Grain</span>
                </span>
                <span className="text-[9px] text-[#222]">▶</span>
              </button>
              {contextSubMenu === 'match_grain' && isPanel && (
                <div
                  className={`absolute top-0 z-50 w-64 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] ${
                    openLeft ? 'right-full' : 'left-full'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeCtx();
                      onMatchGrainClick?.();
                    }}
                    className="w-full flex items-center justify-between text-left px-3 py-1 hover:bg-[#b5d7f3]"
                  >
                    <span>Match Grain on Selected Panels</span>
                    <span className="text-[#555] text-[11px]">Ctrl+G</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasGrainMatchGroup}
                    onClick={() => {
                      closeCtx();
                      onEditGrainMatchGroup?.();
                    }}
                    className="w-full flex items-center justify-between text-left px-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
                  >
                    <span>Edit Grain Match Group</span>
                    <span className="text-[#555] text-[11px]">Ctrl+Shift+G</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeCtx();
                      onManageGrainMatchGroups?.();
                    }}
                    className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3]"
                  >
                    Manage Grain Match Groups
                  </button>
                </div>
              )}
            </div>

            {/* Exclude ▶ */}
            <div className="relative" onMouseEnter={() => setContextSubMenu('exclude')}>
              <button
                type="button"
                disabled={!isPanel}
                className={`w-full flex items-center justify-between text-left pr-2.5 py-1 border disabled:opacity-45 disabled:pointer-events-none ${
                  contextSubMenu === 'exclude'
                    ? 'bg-[#b5d7f3] border-[#7eb4ea]'
                    : 'border-transparent hover:bg-[#b5d7f3]'
                }`}
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0 text-[#666] font-bold text-[12px]">
                    ✕
                  </span>
                  <span className="pl-2">Exclude</span>
                </span>
                <span className="text-[9px] text-[#222]">▶</span>
              </button>
              {contextSubMenu === 'exclude' && isPanel && (
                <div
                  className={`absolute top-0 z-50 w-52 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] ${
                    openLeft ? 'right-full' : 'left-full'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isExcluded}
                    onClick={() => {
                      closeCtx();
                      setPanels((prev) =>
                        prev.map((p) => (p.id === it.id ? { ...p, enabled: false } : p))
                      );
                    }}
                    className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
                  >
                    Exclude from Optimization
                  </button>
                  <button
                    type="button"
                    disabled={!isExcluded}
                    onClick={() => {
                      closeCtx();
                      setPanels((prev) =>
                        prev.map((p) => (p.id === it.id ? { ...p, enabled: true } : p))
                      );
                    }}
                    className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
                  >
                    Include in Optimization
                  </button>
                </div>
              )}
            </div>

            {/* View ▶ */}
            <div className="relative" onMouseEnter={() => setContextSubMenu('view')}>
              <button
                type="button"
                disabled={!isGroup}
                className={`w-full flex items-center justify-between text-left pr-2.5 py-1 border disabled:opacity-45 disabled:pointer-events-none ${
                  contextSubMenu === 'view'
                    ? 'bg-[#b5d7f3] border-[#7eb4ea]'
                    : 'border-transparent hover:bg-[#b5d7f3]'
                }`}
              >
                <span className="flex items-center">
                  <span className="w-7 flex items-center justify-center shrink-0">
                    <img src="/icons/maxcut/view.png" alt="" className="w-4 h-4 object-contain" />
                  </span>
                  <span className="pl-2">View</span>
                </span>
                <span className="text-[9px] text-[#222]">▶</span>
              </button>
              {contextSubMenu === 'view' && isGroup && (
                <div
                  className={`absolute top-0 z-50 w-40 border border-[#a0a0a0] bg-[#f2f2f2] shadow-lg py-1 text-[12px] ${
                    openLeft ? 'right-full' : 'left-full'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeCtx();
                      setGroups((prev) =>
                        prev.map((g) => (g.id === it.id ? { ...g, collapsed: false } : g))
                      );
                    }}
                    className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3]"
                  >
                    Expand Group
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeCtx();
                      setGroups((prev) =>
                        prev.map((g) => (g.id === it.id ? { ...g, collapsed: true } : g))
                      );
                    }}
                    className="w-full text-left px-3 py-1 hover:bg-[#b5d7f3]"
                  >
                    Collapse Group
                  </button>
                </div>
              )}
            </div>

            <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

            {/* Group / Ungroup / Move Out / Move Up / Move Down / Create & Update Library Item */}
            <button
              type="button"
              disabled={!canGroupSelected}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onGroupSelected?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/arrange.png" alt="" className="w-4 h-4 object-contain" />
                </span>
                <span className="pl-2">Group</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+Num +</span>
            </button>

            <button
              type="button"
              disabled={!canUngroupSelected}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onUngroupSelected?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/arrange.png" alt="" className="w-4 h-4 object-contain opacity-60" />
                </span>
                <span className="pl-2">Ungroup</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+Num -</span>
            </button>

            <button
              type="button"
              disabled={!canMoveOutSelected}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onMoveOutSelected?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <CornerUpLeft className="w-3.5 h-3.5 text-[#555]" />
                </span>
                <span className="pl-2">Move Out</span>
              </span>
              <span className="text-[#555] text-[11px]">Shift+Alt+Left</span>
            </button>

            <button
              type="button"
              disabled={!canMoveSelectedUp}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onMoveSelectedUp?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <ArrowUp className="w-3.5 h-3.5 text-[#222]" />
                </span>
                <span className="pl-2">Move Up</span>
              </span>
              <span className="text-[#555] text-[11px]">Shift+Alt+Up</span>
            </button>

            <button
              type="button"
              disabled={!canMoveSelectedDown}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onMoveSelectedDown?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <ArrowDown className="w-3.5 h-3.5 text-[#222]" />
                </span>
                <span className="pl-2">Move Down</span>
              </span>
              <span className="text-[#555] text-[11px]">Shift+Alt+Down</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                handleSaveItemToLibrary(it);
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/library.png" alt="" className="w-4 h-4 object-contain" />
                </span>
                <span className="pl-2">Create Library Item</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+Shift+C</span>
            </button>

            <button
              type="button"
              disabled={!existingLibMatch}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                if (existingLibMatch) {
                  deleteLibraryItem(existingLibMatch.id);
                  handleSaveItemToLibrary(it);
                }
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/library.png" alt="" className="w-4 h-4 object-contain opacity-60" />
                </span>
                <span className="pl-2">Update Library Item</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+Shift+U</span>
            </button>

            <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

            {/* Duplicate / Multiply Duplicate / Cut / Copy / Paste / Edit / Delete */}
            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onDuplicateSelectedPanel?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <Copy className="w-3.5 h-3.5 text-[#2d6ec4]" />
                </span>
                <span className="pl-2">Duplicate</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+D</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onMultiplyDuplicateSelected?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <Copy className="w-3.5 h-3.5 text-[#2d6ec4]" />
                </span>
                <span className="pl-2">Multiply Duplicate</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+M</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onCutSelectedPanel?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <Scissors className="w-3.5 h-3.5 text-[#2d6ec4]" />
                </span>
                <span className="pl-2">Cut</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+X</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onCopySelectedPanel?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <Copy className="w-3.5 h-3.5 text-[#2d6ec4]" />
                </span>
                <span className="pl-2">Copy</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+C</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                onPastePanel?.();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#d97706]" />
                </span>
                <span className="pl-2">Paste</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+V</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={openEditForItem}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/edit.png" alt="" className="w-4 h-4 object-contain" />
                </span>
                <span className="pl-2">Edit</span>
              </span>
              <span className="text-[#555] text-[11px]">Enter</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={deleteCtxItem}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#fee2e2]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <img src="/icons/maxcut/delete.png" alt="" className="w-4 h-4 object-contain" />
                </span>
                <span className="pl-2">Delete</span>
              </span>
              <span className="text-[#555] text-[11px]">Del</span>
            </button>

            <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

            {/* Reset Column Widths & View occurences on layouts */}
            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                setSortKey('none');
                setSortAsc(true);
                setGridFilter('');
              }}
              className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="w-7 flex items-center justify-center shrink-0 text-[11px] font-bold text-[#222]">
                ↔
              </span>
              <span className="pl-2">Reset Column Widths</span>
            </button>

            <button
              type="button"
              disabled={!isPanel}
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                if (isPanel) onViewOccurrencesOnLayouts?.(it.id);
              }}
              className="w-full flex items-center text-left pr-3 py-1 hover:bg-[#b5d7f3] disabled:opacity-45 disabled:pointer-events-none"
            >
              <span className="w-7 flex items-center justify-center shrink-0">
                <img src="/icons/maxcut/view.png" alt="" className="w-4 h-4 object-contain" />
              </span>
              <span className="pl-2">View occurences on layouts</span>
            </button>

            <div className="my-1 ml-8 border-t border-[#d8d8d8]" />

            {/* Optimize (Ctrl+O) */}
            <button
              type="button"
              onMouseEnter={() => setContextSubMenu(null)}
              onClick={() => {
                closeCtx();
                reOptimize();
              }}
              className="w-full flex items-center justify-between text-left pr-3 py-1 hover:bg-[#b5d7f3]"
            >
              <span className="flex items-center">
                <span className="w-7 flex items-center justify-center shrink-0">
                  <MaxCutLogo className="w-4 h-4 rounded-[1px]" />
                </span>
                <span className="pl-2">Optimize</span>
              </span>
              <span className="text-[#555] text-[11px]">Ctrl+O</span>
            </button>
          </div>
        );
      })()}
    </div>
  );
};
