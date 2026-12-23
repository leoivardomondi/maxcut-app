import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { EdgingMaterial, GrainDirection, PanelItem, SheetMaterial, UnitSystem } from '../core/types';
import { parseDimension } from '../core/units';
import { MaxCutLogo } from './MaxCutLogo';

export const MASS_CHANGE_OPTIONS = [
  'Materials',
  'Names',
  'Notes',
  'Panel Edging',
  'Panel Expansions',
  'Panel Grooving',
  'Panel Holes',
  'Panel Rotation',
  'Panel Sizes',
  'Quantities',
] as const;

export type MassChangeOption = typeof MASS_CHANGE_OPTIONS[number];

interface MassChangesModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  unit: UnitSystem;
  selectedPanelId?: string | null;
  selectedIds?: string[];
  initialSection?: MassChangeOption | null;
  onChangeMaterialsClick?: () => void;
  onChangePanelEdgingClick?: () => void;
  onChangeQuantitiesClick?: () => void;
  onChangePanelSizesClick?: () => void;
  onChangePanelRotationClick?: () => void;
}

export const MassChangesModal: React.FC<MassChangesModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  materials,
  edgingMaterials,
  unit,
  selectedPanelId,
  selectedIds,
  initialSection,
  onChangeMaterialsClick,
  onChangePanelEdgingClick,
  onChangeQuantitiesClick,
  onChangePanelSizesClick,
  onChangePanelRotationClick,
}) => {
  const [selectedOption, setSelectedOption] = useState<MassChangeOption>('Materials');
  const [activeSubView, setActiveSubView] = useState<MassChangeOption | null>(null);

  const selectedIdSet = useMemo(() => {
    const raw = selectedIds && selectedIds.length > 0 ? selectedIds : selectedPanelId ? [selectedPanelId] : [];
    const panelIdSet = new Set(panels.map((p) => p.id));
    return new Set(raw.filter((id) => panelIdSet.has(id)));
  }, [selectedIds, selectedPanelId, panels]);

  const [scope, setScope] = useState<'all' | 'selected'>('all');

  // Per-panel replacement maps (matching Real MaxCut)
  const [replacementNames, setReplacementNames] = useState<Record<string, string>>({});
  const [replacementNotes, setReplacementNotes] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!isOpen) {
      setActiveSubView(null);
      return;
    }
    setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
    setNameSetAll('');
    setNameFind('');
    setNameReplace('');
    setNamePrefix('');
    setNameSuffix('');
    setNotesText('');
    setNotesMode('replace');
    setReplacementNames(Object.fromEntries(panels.map((p) => [p.id, p.name])));
    setReplacementNotes(Object.fromEntries(panels.map((p) => [p.id, p.notes || ''])));
    if (initialSection) {
      setSelectedOption(initialSection);
      if (initialSection === 'Materials' && onChangeMaterialsClick) {
        onClose();
        onChangeMaterialsClick();
      } else if (initialSection === 'Panel Edging' && onChangePanelEdgingClick) {
        onClose();
        onChangePanelEdgingClick();
      } else if (initialSection === 'Quantities' && onChangeQuantitiesClick) {
        onClose();
        onChangeQuantitiesClick();
      } else if (initialSection === 'Panel Sizes' && onChangePanelSizesClick) {
        onClose();
        onChangePanelSizesClick();
      } else if (initialSection === 'Panel Rotation' && onChangePanelRotationClick) {
        onClose();
        onChangePanelRotationClick();
      } else {
        setActiveSubView(initialSection);
      }
    }
  }, [isOpen, initialSection]);

  const targetPanels = useMemo(
    () => (scope === 'selected' ? panels.filter((p) => selectedIdSet.has(p.id)) : panels),
    [panels, scope, selectedIdSet]
  );

  // Sub-view form states
  const [targetMaterialId, setTargetMaterialId] = useState<string>(materials[0]?.id || '');
  const [nameSetAll, setNameSetAll] = useState<string>('');
  const [namePrefix, setNamePrefix] = useState<string>('');
  const [nameSuffix, setNameSuffix] = useState<string>('');
  const [nameFind, setNameFind] = useState<string>('');
  const [nameReplace, setNameReplace] = useState<string>('');
  const [notesText, setNotesText] = useState<string>('');
  const [notesMode, setNotesMode] = useState<'replace' | 'append' | 'clear'>('replace');
  const [targetEdgingId, setTargetEdgingId] = useState<string>(edgingMaterials[0]?.id || '');
  const [edgeSides, setEdgeSides] = useState<{ l1: boolean; l2: boolean; w1: boolean; w2: boolean }>({
    l1: true,
    l2: true,
    w1: true,
    w2: true,
  });
  const [clearEdging, setClearEdging] = useState<boolean>(false);
  const [rotationGrain, setRotationGrain] = useState<GrainDirection>('length');
  const [quantityValue, setQuantityValue] = useState<number>(1);
  const [quantityMode, setQuantityMode] = useState<'set' | 'multiply'>('set');
  const [expansionLongStr, setExpansionLongStr] = useState<string>('0');
  const [expansionShortStr, setExpansionShortStr] = useState<string>('0');
  const [clearGrooving, setClearGrooving] = useState<boolean>(false);
  const [grooveEdge, setGrooveEdge] = useState<'length1' | 'length2' | 'width1' | 'width2'>('length1');
  const [grooveOffsetStr, setGrooveOffsetStr] = useState<string>(unit === 'mm' ? '10' : '0.394');
  const [grooveWidthStr, setGrooveWidthStr] = useState<string>(unit === 'mm' ? '4' : '0.157');
  const [grooveDepthStr, setGrooveDepthStr] = useState<string>(unit === 'mm' ? '8' : '0.315');
  const [clearHoles, setClearHoles] = useState<boolean>(false);
  const [holeEdge, setHoleEdge] = useState<'length1' | 'length2' | 'width1' | 'width2'>('length1');
  const [holeOffsetStr, setHoleOffsetStr] = useState<string>(unit === 'mm' ? '22' : '0.866');
  const [holeEndDistStr, setHoleEndDistStr] = useState<string>(unit === 'mm' ? '100' : '3.937');
  const [holeDiaStr, setHoleDiaStr] = useState<string>(unit === 'mm' ? '35' : '1.378');
  const [holeDepthStr, setHoleDepthStr] = useState<string>(unit === 'mm' ? '12' : '0.472');

  if (!isOpen) return null;

  const handleSelect = () => {
    if (selectedOption === 'Materials' && onChangeMaterialsClick) {
      onClose();
      onChangeMaterialsClick();
      return;
    }
    if (selectedOption === 'Panel Edging' && onChangePanelEdgingClick) {
      onClose();
      onChangePanelEdgingClick();
      return;
    }
    if (selectedOption === 'Quantities' && onChangeQuantitiesClick) {
      onClose();
      onChangeQuantitiesClick();
      return;
    }
    if (selectedOption === 'Panel Sizes' && onChangePanelSizesClick) {
      onClose();
      onChangePanelSizesClick();
      return;
    }
    if (selectedOption === 'Panel Rotation' && onChangePanelRotationClick) {
      onClose();
      onChangePanelRotationClick();
      return;
    }
    setActiveSubView(selectedOption);
  };

  const handleApply = () => {
    if (!activeSubView) return;
    const inScope = (p: PanelItem) => scope !== 'selected' || selectedIdSet.has(p.id);

    if (activeSubView === 'Materials') {
      if (targetMaterialId) {
        setPanels((prev) => prev.map((p) => (inScope(p) ? { ...p, materialId: targetMaterialId } : p)));
      }
    } else if (activeSubView === 'Names') {
      const hasSetAll = nameSetAll.trim().length > 0;
      const hasBulk = Boolean(nameFind || namePrefix || nameSuffix);
      setPanels((prev) =>
        prev.map((p) => {
          if (!inScope(p)) return p;
          if (hasSetAll) {
            return { ...p, name: nameSetAll };
          }
          const edited = replacementNames[p.id] ?? p.name;
          if (!hasBulk) return { ...p, name: edited };
          const base = nameFind ? edited.split(nameFind).join(nameReplace) : edited;
          return {
            ...p,
            name: `${namePrefix}${base}${nameSuffix}`,
          };
        })
      );
    } else if (activeSubView === 'Notes') {
      setPanels((prev) =>
        prev.map((p) => {
          if (!inScope(p)) return p;
          if (notesMode === 'clear') {
            return { ...p, notes: '' };
          }
          const edited = replacementNotes[p.id] ?? (p.notes || '');
          if (!notesText) return { ...p, notes: edited };
          return {
            ...p,
            notes:
              notesMode === 'replace'
                ? notesText
                : edited
                ? `${edited} | ${notesText}`
                : notesText,
          };
        })
      );
    } else if (activeSubView === 'Panel Edging') {
      setPanels((prev) =>
        prev.map((p) => {
          if (!inScope(p)) return p;
          if (clearEdging) {
            return { ...p, edging: {} };
          }
          const nextEdging = { ...p.edging };
          if (edgeSides.l1) nextEdging.length1 = targetEdgingId || undefined;
          if (edgeSides.l2) nextEdging.length2 = targetEdgingId || undefined;
          if (edgeSides.w1) nextEdging.width1 = targetEdgingId || undefined;
          if (edgeSides.w2) nextEdging.width2 = targetEdgingId || undefined;
          return { ...p, edging: nextEdging };
        })
      );
    } else if (activeSubView === 'Panel Rotation') {
      setPanels((prev) => prev.map((p) => (inScope(p) ? {
        ...p,
        grain: rotationGrain,
        rotationMode: rotationGrain === 'none' ? 'always_allow'
          : rotationGrain === 'width' ? 'force_rotated' : 'never_rotate',
      } : p)));
    } else if (activeSubView === 'Quantities') {
      setPanels((prev) =>
        prev.map((p) => (inScope(p) ? {
          ...p,
          quantity:
            quantityMode === 'set'
              ? Math.max(1, quantityValue)
              : Math.max(1, Math.round(p.quantity * quantityValue)),
        } : p))
      );
    } else if (activeSubView === 'Panel Expansions') {
      const longIn = parseDimension(expansionLongStr, unit) ?? 0;
      const shortIn = parseDimension(expansionShortStr, unit) ?? 0;
      setPanels((prev) =>
        prev.map((p) => (inScope(p) ? {
          ...p,
          longExpansion: longIn,
          shortExpansion: shortIn,
        } : p))
      );
    } else if (activeSubView === 'Panel Grooving') {
      if (clearGrooving) {
        setPanels((prev) =>
          prev.map((p) => (inScope(p) ? { ...p, grooving: undefined, groovesList: [] } : p))
        );
      } else {
        const offsetIn = Math.max(0, parseDimension(grooveOffsetStr, unit) ?? 10 / 25.4);
        const widthIn = Math.max(0.02, parseDimension(grooveWidthStr, unit) ?? 4 / 25.4);
        const depthIn = Math.max(0.02, parseDimension(grooveDepthStr, unit) ?? 8 / 25.4);
        const dir = grooveEdge === 'length1' || grooveEdge === 'length2' ? 'length' : 'width';
        setPanels((prev) =>
          prev.map((p) => (inScope(p) ? {
            ...p,
            grooving: {
              enabled: true,
              direction: dir,
              offsetFromEdge: offsetIn,
              width: widthIn,
              depth: depthIn,
            },
            groovesList: [
              {
                id: `grv-mass-${Date.now()}-${p.id}`,
                edge: grooveEdge,
                edgeOffset: offsetIn,
                width: widthIn,
                depth: depthIn,
                startOffset: 0,
                endOffset: 0,
                autoLength: true,
              },
            ],
          } : p))
        );
      }
    } else if (activeSubView === 'Panel Holes') {
      if (clearHoles) {
        setPanels((prev) =>
          prev.map((p) => (inScope(p) ? { ...p, holes: undefined, holesList: [] } : p))
        );
      } else {
        const offsetIn = Math.max(0, parseDimension(holeOffsetStr, unit) ?? 22 / 25.4);
        const endDistIn = Math.max(0, parseDimension(holeEndDistStr, unit) ?? 100 / 25.4);
        const diaIn = Math.max(0.05, parseDimension(holeDiaStr, unit) ?? 35 / 25.4);
        const depthIn = Math.max(0.05, parseDimension(holeDepthStr, unit) ?? 12 / 25.4);
        setPanels((prev) =>
          prev.map((p) => {
            if (!inScope(p)) return p;
            const edgeSpan =
              holeEdge === 'length1' || holeEdge === 'length2' ? p.length : p.width;
            const secondX = Math.max(endDistIn, edgeSpan - endDistIn);
            return {
              ...p,
              holes: {
                enabled: true,
                edge: holeEdge,
                offsetFromEdge: offsetIn,
                distanceFromEnds: endDistIn,
                diameter: diaIn,
                depth: depthIn,
              },
              holesList: [
                {
                  id: `hol-mass1-${Date.now()}-${p.id}`,
                  edge: holeEdge,
                  xPos: endDistIn,
                  yPos: offsetIn,
                  diameter: diaIn,
                  depth: depthIn,
                },
                {
                  id: `hol-mass2-${Date.now()}-${p.id}`,
                  edge: holeEdge,
                  xPos: secondX,
                  yPos: offsetIn,
                  diameter: diaIn,
                  depth: depthIn,
                },
              ],
            };
          })
        );
      }
    }

    setActiveSubView(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 select-none font-sans text-[12px] text-[#111]">
      <div className="w-[clamp(520px,40vw,720px)] max-w-[95vw] max-h-[90vh] rounded-[6px] bg-[#f0f0f0] shadow-2xl border border-[#777] overflow-hidden flex flex-col">
        {/* Title Bar (Matches Screenshot!) */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d0d0d0]">
          <div className="flex items-center gap-2">
            <MaxCutLogo className="w-4 h-4 rounded-[1px] border border-[#777]" />
            <span className="text-[12px] text-[#222]">
              {activeSubView ? `Mass Changes - ${activeSubView}` : 'Mass Changes'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center hover:bg-[#e81123] hover:text-white rounded-[2px] text-[#555] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content Box */}
        <div className="p-3.5 flex flex-col">
          {/* Framed White Container */}
          <div className="border border-[#b8b8b8] rounded-[2px] bg-white overflow-hidden shadow-inner">
            {/* Header Gradient Banner */}
            <div className="bg-gradient-to-b from-[#e8e8e8] via-[#dedede] to-[#cfcfcf] px-3 py-2 border-b border-[#c2c2c2]">
              <h2 className="text-[19px] font-semibold text-[#111] tracking-tight">
                {activeSubView ? `Mass Changes: ${activeSubView}` : 'Mass Changes'}
              </h2>
            </div>

            {/* List / Sub-View Area */}
            {!activeSubView ? (
              <div className="p-1 min-h-[260px] bg-white divide-y-0 text-[12px]">
                {MASS_CHANGE_OPTIONS.map((opt) => {
                  const isSelected = selectedOption === opt;
                  return (
                    <div
                      key={opt}
                      onClick={() => setSelectedOption(opt)}
                      onDoubleClick={() => {
                        setSelectedOption(opt);
                        if (opt === 'Materials' && onChangeMaterialsClick) {
                          onClose();
                          onChangeMaterialsClick();
                        } else if (opt === 'Panel Edging' && onChangePanelEdgingClick) {
                          onClose();
                          onChangePanelEdgingClick();
                        } else if (opt === 'Quantities' && onChangeQuantitiesClick) {
                          onClose();
                          onChangeQuantitiesClick();
                        } else if (opt === 'Panel Sizes' && onChangePanelSizesClick) {
                          onClose();
                          onChangePanelSizesClick();
                        } else if (opt === 'Panel Rotation' && onChangePanelRotationClick) {
                          onClose();
                          onChangePanelRotationClick();
                        } else {
                          setActiveSubView(opt);
                        }
                      }}
                      className={`px-3 py-1 cursor-pointer border ${
                        isSelected
                          ? 'bg-[#d9edff] border-[#7eb4ea] text-[#000]'
                          : 'border-transparent hover:bg-[#f0f7ff]'
                      }`}
                    >
                      {opt}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 min-h-[260px] bg-white text-[12px] space-y-3">
                {activeSubView !== 'Names' && activeSubView !== 'Notes' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#e5e5e5]">
                    <span className="font-medium text-[#222]">Apply to:</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="massScopeOther"
                          checked={scope === 'all'}
                          onChange={() => setScope('all')}
                        />
                        <span>All Items ({panels.length})</span>
                      </label>
                      <label className={`flex items-center gap-1.5 ${selectedIdSet.size === 0 ? 'opacity-50' : 'cursor-pointer'}`}>
                        <input
                          type="radio"
                          name="massScopeOther"
                          disabled={selectedIdSet.size === 0}
                          checked={scope === 'selected'}
                          onChange={() => setScope('selected')}
                        />
                        <span>Selected Items ({selectedIdSet.size})</span>
                      </label>
                    </div>
                  </div>
                )}
                {activeSubView === 'Materials' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Select a sheet material to assign to all <strong>{panels.length}</strong> panels in this job:
                    </p>
                    <div className="flex items-center gap-2">
                      <label className="w-24 text-right">Material:</label>
                      <select
                        value={targetMaterialId}
                        onChange={(e) => setTargetMaterialId(e.target.value)}
                        className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-[12px]"
                      >
                        {[...materials]
                      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
                      .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({Math.round(m.length * 25.4)}x{Math.round(m.width * 25.4)}x{Math.round(m.thickness * 25.4)}mm)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {activeSubView === 'Names' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#e5e5e5]">
                      <span className="font-medium text-[#222]">Apply to:</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="massScopeNames"
                            checked={scope === 'all'}
                            onChange={() => setScope('all')}
                          />
                          <span>All Items ({panels.length})</span>
                        </label>
                        <label className={`flex items-center gap-1.5 ${selectedIdSet.size === 0 ? 'opacity-50' : 'cursor-pointer'}`}>
                          <input
                            type="radio"
                            name="massScopeNames"
                            disabled={selectedIdSet.size === 0}
                            checked={scope === 'selected'}
                            onChange={() => setScope('selected')}
                          />
                          <span>Selected Items ({selectedIdSet.size})</span>
                        </label>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-[#333] font-medium shrink-0">Set new name:</label>
                      <input
                        type="text"
                        value={nameSetAll}
                        onChange={(e) => setNameSetAll(e.target.value)}
                        placeholder={`Enter new name for ${targetPanels.length} item(s)...`}
                        className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={nameFind}
                        onChange={(e) => setNameFind(e.target.value)}
                        placeholder="Find text in existing names..."
                        className="border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                      />
                      <input
                        type="text"
                        value={nameReplace}
                        onChange={(e) => setNameReplace(e.target.value)}
                        placeholder="Replace with..."
                        className="border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                      />
                      <input
                        type="text"
                        value={namePrefix}
                        onChange={(e) => setNamePrefix(e.target.value)}
                        placeholder="Add prefix..."
                        className="border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                      />
                      <input
                        type="text"
                        value={nameSuffix}
                        onChange={(e) => setNameSuffix(e.target.value)}
                        placeholder="Add suffix..."
                        className="border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                      />
                    </div>
                    <div className="max-h-[160px] overflow-y-auto border border-[#b8b8b8]">
                      <table className="w-full border-collapse text-[11.5px]">
                        <thead className="bg-[#f0f0f0] border-b border-[#ccc] sticky top-0">
                          <tr>
                            <th className="text-left px-2 py-1 font-normal">Current Name</th>
                            <th className="text-left px-2 py-1 font-normal">New Name</th>
                          </tr>
                        </thead>
                        <tbody>
                          {targetPanels.map((p) => (
                            <tr key={p.id} className="border-b border-[#eee]">
                              <td className="px-2 py-1 text-[#444] truncate max-w-[160px]" title={p.name}>
                                {p.name || '(blank)'}
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={nameSetAll ? nameSetAll : (replacementNames[p.id] ?? p.name)}
                                  disabled={Boolean(nameSetAll.trim())}
                                  onChange={(e) =>
                                    setReplacementNames((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full h-[21px] px-1.5 border border-[#adadad] bg-white text-[11.5px] disabled:bg-[#f4f4f4]"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeSubView === 'Notes' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#e5e5e5]">
                      <span className="font-medium text-[#222]">Apply to:</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="massScopeNotes"
                            checked={scope === 'all'}
                            onChange={() => setScope('all')}
                          />
                          <span>All Items ({panels.length})</span>
                        </label>
                        <label className={`flex items-center gap-1.5 ${selectedIdSet.size === 0 ? 'opacity-50' : 'cursor-pointer'}`}>
                          <input
                            type="radio"
                            name="massScopeNotes"
                            disabled={selectedIdSet.size === 0}
                            checked={scope === 'selected'}
                            onChange={() => setScope('selected')}
                          />
                          <span>Selected Items ({selectedIdSet.size})</span>
                        </label>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="notesMode"
                          checked={notesMode === 'replace'}
                          onChange={() => setNotesMode('replace')}
                        />
                        <span>Set / Replace</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="notesMode"
                          checked={notesMode === 'append'}
                          onChange={() => setNotesMode('append')}
                        />
                        <span>Append</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="notesMode"
                          checked={notesMode === 'clear'}
                          onChange={() => setNotesMode('clear')}
                        />
                        <span>Clear Notes</span>
                      </label>
                    </div>
                    {notesMode !== 'clear' && (
                      <div className="flex items-center gap-2">
                        <label className="text-[#333] font-medium shrink-0">
                          {notesMode === 'replace' ? 'New note:' : 'Append text:'}
                        </label>
                        <input
                          type="text"
                          value={notesText}
                          onChange={(e) => setNotesText(e.target.value)}
                          placeholder={`Enter note for ${targetPanels.length} item(s) (or edit rows below)...`}
                          className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-[11.5px]"
                        />
                      </div>
                    )}
                    <div className="max-h-[160px] overflow-y-auto border border-[#b8b8b8]">
                      <table className="w-full border-collapse text-[11.5px]">
                        <thead className="bg-[#f0f0f0] border-b border-[#ccc] sticky top-0">
                          <tr>
                            <th className="text-left px-2 py-1 font-normal w-[160px]">Name</th>
                            <th className="text-left px-2 py-1 font-normal">Notes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {targetPanels.map((p) => (
                            <tr key={p.id} className="border-b border-[#eee]">
                              <td className="px-2 py-1 text-[#444] truncate max-w-[160px]" title={p.name}>
                                {p.name || '(blank)'}
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  disabled={notesMode === 'clear' || Boolean(notesText)}
                                  value={
                                    notesMode === 'clear'
                                      ? ''
                                      : notesText
                                        ? notesMode === 'replace'
                                          ? notesText
                                          : (replacementNotes[p.id] ?? (p.notes || ''))
                                            ? `${replacementNotes[p.id] ?? (p.notes || '')} | ${notesText}`
                                            : notesText
                                        : (replacementNotes[p.id] ?? (p.notes || ''))
                                  }
                                  onChange={(e) =>
                                    setReplacementNotes((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full h-[21px] px-1.5 border border-[#adadad] bg-white text-[11.5px] disabled:bg-[#f4f4f4]"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeSubView === 'Panel Edging' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Assign edging material to all panels in this job:
                    </p>
                    <div className="pl-6">
                      <label className="flex items-center gap-2 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={clearEdging}
                          onChange={(e) => setClearEdging(e.target.checked)}
                        />
                        <span>Clear all edging from panels (Remove Edging)</span>
                      </label>
                    </div>

                    {!clearEdging && (
                      <>
                        <div className="flex items-center gap-2">
                          <label className="w-24 text-right">Edging:</label>
                          <select
                            value={targetEdgingId}
                            onChange={(e) => setTargetEdgingId(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1"
                          >
                            {[...edgingMaterials]
                      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
                      .map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name} ({Math.round(e.thickness * 25.4)}mm)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-4 pl-26">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={edgeSides.l1}
                              onChange={(e) => setEdgeSides((s) => ({ ...s, l1: e.target.checked }))}
                            />
                            <span>Length 1</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={edgeSides.l2}
                              onChange={(e) => setEdgeSides((s) => ({ ...s, l2: e.target.checked }))}
                            />
                            <span>Length 2</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={edgeSides.w1}
                              onChange={(e) => setEdgeSides((s) => ({ ...s, w1: e.target.checked }))}
                            />
                            <span>Width 1</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={edgeSides.w2}
                              onChange={(e) => setEdgeSides((s) => ({ ...s, w2: e.target.checked }))}
                            />
                            <span>Width 2</span>
                          </label>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {activeSubView === 'Panel Rotation' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Set grain direction and rotation permissions for all panels:
                    </p>
                    <div className="space-y-2 pl-6">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="grain"
                          checked={rotationGrain === 'length'}
                          onChange={() => setRotationGrain('length')}
                        />
                        <span>Grain along Length (Default)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="grain"
                          checked={rotationGrain === 'width'}
                          onChange={() => setRotationGrain('width')}
                        />
                        <span>Grain along Width</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="grain"
                          checked={rotationGrain === 'none'}
                          onChange={() => setRotationGrain('none')}
                        />
                        <span>No Grain (Can rotate in any direction for higher yield)</span>
                      </label>
                    </div>
                  </div>
                )}

                {activeSubView === 'Quantities' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Mass update panel quantities across the entire job:
                    </p>
                    <div className="flex items-center gap-4 pl-6">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="qtyMode"
                          checked={quantityMode === 'set'}
                          onChange={() => setQuantityMode('set')}
                        />
                        <span>Set all quantities to</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="qtyMode"
                          checked={quantityMode === 'multiply'}
                          onChange={() => setQuantityMode('multiply')}
                        />
                        <span>Multiply all quantities by</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2 pl-6">
                      <input
                        type="number"
                        min="1"
                        value={quantityValue}
                        onChange={(e) => setQuantityValue(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        className="w-24 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                      />
                      <span>unit(s)</span>
                    </div>
                  </div>
                )}

                {activeSubView === 'Panel Expansions' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Set edge expansion margins for all panels ({unit}):
                    </p>
                    <div className="grid grid-cols-2 gap-4 pl-4">
                      <div className="flex items-center gap-2">
                        <label>Long Expansion ({unit}):</label>
                        <input
                          type="text"
                          value={expansionLongStr}
                          onChange={(e) => setExpansionLongStr(e.target.value)}
                          className="w-24 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label>Short Expansion ({unit}):</label>
                        <input
                          type="text"
                          value={expansionShortStr}
                          onChange={(e) => setExpansionShortStr(e.target.value)}
                          className="w-24 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeSubView === 'Panel Grooving' && (
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={clearGrooving}
                        onChange={(e) => setClearGrooving(e.target.checked)}
                      />
                      <span>Clear all grooves from panels</span>
                    </label>
                    {!clearGrooving && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <label className="flex items-center gap-2">
                          <span className="w-24 text-right">Edge:</span>
                          <select
                            value={grooveEdge}
                            onChange={(e) => setGrooveEdge(e.target.value as 'length1' | 'length2' | 'width1' | 'width2')}
                            className="flex-1 border border-[#7f9db9] bg-white px-1.5 py-1"
                          >
                            <option value="length1">Length 1 (Top)</option>
                            <option value="length2">Length 2 (Bottom)</option>
                            <option value="width1">Width 1 (Left)</option>
                            <option value="width2">Width 2 (Right)</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-24 text-right">Offset ({unit}):</span>
                          <input
                            type="text"
                            value={grooveOffsetStr}
                            onChange={(e) => setGrooveOffsetStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-24 text-right">Width ({unit}):</span>
                          <input
                            type="text"
                            value={grooveWidthStr}
                            onChange={(e) => setGrooveWidthStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-24 text-right">Depth ({unit}):</span>
                          <input
                            type="text"
                            value={grooveDepthStr}
                            onChange={(e) => setGrooveDepthStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {activeSubView === 'Panel Holes' && (
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={clearHoles}
                        onChange={(e) => setClearHoles(e.target.checked)}
                      />
                      <span>Clear all bore holes from panels</span>
                    </label>
                    {!clearHoles && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <label className="flex items-center gap-2">
                          <span className="w-28 text-right">Edge:</span>
                          <select
                            value={holeEdge}
                            onChange={(e) => setHoleEdge(e.target.value as 'length1' | 'length2' | 'width1' | 'width2')}
                            className="flex-1 border border-[#7f9db9] bg-white px-1.5 py-1"
                          >
                            <option value="length1">Length 1 (Top)</option>
                            <option value="length2">Length 2 (Bottom)</option>
                            <option value="width1">Width 1 (Left)</option>
                            <option value="width2">Width 2 (Right)</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-28 text-right">Edge Offset ({unit}):</span>
                          <input
                            type="text"
                            value={holeOffsetStr}
                            onChange={(e) => setHoleOffsetStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-28 text-right">End Distance ({unit}):</span>
                          <input
                            type="text"
                            value={holeEndDistStr}
                            onChange={(e) => setHoleEndDistStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-28 text-right">Diameter ({unit}):</span>
                          <input
                            type="text"
                            value={holeDiaStr}
                            onChange={(e) => setHoleDiaStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-28 text-right">Depth ({unit}):</span>
                          <input
                            type="text"
                            value={holeDepthStr}
                            onChange={(e) => setHoleDepthStr(e.target.value)}
                            className="flex-1 border border-[#7f9db9] bg-white px-2 py-1 text-right"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {activeSubView === 'Panel Sizes' && (
                  <div className="space-y-3">
                    <p className="text-[#333]">
                      Panel sizes can be scaled or adjusted across all items in this job.
                    </p>
                    <p className="text-[11px] text-[#666] pl-2">
                      Use the Input Items spreadsheet for granular dimension overrides.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Buttons (Matches Screenshot!) */}
          <div className="flex justify-end gap-2 pt-3">
            {!activeSubView ? (
              <>
                <button
                  type="button"
                  onClick={handleSelect}
                  title="Ctrl+Enter"
                  className="w-[85px] py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] shadow-2xs cursor-pointer"
                >
                  Select
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-[85px] py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] shadow-2xs cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleApply}
                  className="w-[85px] py-1 border border-[#0078d7] bg-[#e1e1e1] hover:bg-[#e5f1fb] font-semibold text-[12px] text-[#111] shadow-2xs cursor-pointer"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubView(null)}
                  className="w-[85px] py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] shadow-2xs cursor-pointer"
                >
                  Back
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
export default MassChangesModal;
