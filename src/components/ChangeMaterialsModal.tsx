import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { EdgingMaterial, PanelItem, SheetMaterial } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';
import { MaterialSelectorModal, MaterialSelectorTarget } from './MaterialSelectorModal';

interface ChangeMaterialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  selectedPanelId?: string | null;
  selectedIds?: string[];
}

interface MaterialRowItem {
  id: string;
  originalName: string;
  type: 'Sheet' | 'Edging';
  replacementId: string;
}

export const ChangeMaterialsModal: React.FC<ChangeMaterialsModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  materials,
  edgingMaterials,
  selectedPanelId,
  selectedIds,
}) => {
  const selectedIdSet = useMemo(
    () => new Set(selectedIds && selectedIds.length > 0 ? selectedIds : selectedPanelId ? [selectedPanelId] : []),
    [selectedIds, selectedPanelId]
  );
  // Scope: 'all' vs 'selected'
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [filterByName, setFilterByName] = useState(true);
  const [filterByTag, setFilterByTag] = useState(false);

  // Active replacement selections: Record<originalId, replacementId>
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [selectorState, setSelectorState] = useState<{
    rowId: string;
    currentSelectedId: string;
    target: MaterialSelectorTarget;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
      setReplacements({});
      setSelectorState(null);
    }
  }, [isOpen, selectedIdSet]);

  // Collect unique Sheet and Edging materials currently used in panels, sorted by type (Sheet first, then Edging)
  const usedMaterialRows = useMemo<MaterialRowItem[]>(() => {
    const targetPanels =
      scope === 'selected'
        ? selectedIdSet.size > 0
          ? panels.filter((p) => selectedIdSet.has(p.id))
          : []
        : panels;

    const sheetRows: MaterialRowItem[] = [];
    const edgingRows: MaterialRowItem[] = [];
    const usedSheetIds = new Set<string>();
    const usedEdgingIds = new Set<string>();

    for (const p of targetPanels) {
      if (p.materialId && !usedSheetIds.has(p.materialId)) {
        usedSheetIds.add(p.materialId);
        const mat = materials.find((m) => m.id === p.materialId);
        sheetRows.push({
          id: p.materialId,
          originalName: mat?.name || p.materialId,
          type: 'Sheet',
          replacementId: replacements[p.materialId] ?? p.materialId,
        });
      }

      const eList = [
        p.edging.length1,
        p.edging.length2,
        p.edging.width1,
        p.edging.width2,
      ].filter(Boolean) as string[];

      for (const eId of eList) {
        if (!usedEdgingIds.has(eId)) {
          usedEdgingIds.add(eId);
          const ed = edgingMaterials.find((e) => e.id === eId);
          edgingRows.push({
            id: eId,
            originalName: ed?.name || eId,
            type: 'Edging',
            replacementId: replacements[eId] ?? eId,
          });
        }
      }
    }

    return [...sheetRows, ...edgingRows];
  }, [panels, materials, edgingMaterials, scope, selectedIdSet, replacements]);

  if (!isOpen) return null;

  const handleUpdate = () => {
    setPanels((prev) =>
      prev.map((p) => {
        if (scope === 'selected' && !selectedIdSet.has(p.id)) {
          return p;
        }

        let updatedMatId = p.materialId;
        if (replacements[p.materialId]) {
          updatedMatId = replacements[p.materialId];
        }

        const nextEdging = { ...p.edging };
        if (nextEdging.length1 && replacements[nextEdging.length1]) {
          nextEdging.length1 = replacements[nextEdging.length1];
        }
        if (nextEdging.length2 && replacements[nextEdging.length2]) {
          nextEdging.length2 = replacements[nextEdging.length2];
        }
        if (nextEdging.width1 && replacements[nextEdging.width1]) {
          nextEdging.width1 = replacements[nextEdging.width1];
        }
        if (nextEdging.width2 && replacements[nextEdging.width2]) {
          nextEdging.width2 = replacements[nextEdging.width2];
        }

        return {
          ...p,
          materialId: updatedMatId,
          edging: nextEdging,
        };
      })
    );

    onClose();
  };

  const classicBtn =
    'h-[28px] min-w-[92px] px-4 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[13px] text-[#111] rounded-[1px] cursor-pointer';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3 select-none font-sans text-[13px] text-[#111]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-materials-title"
        className="w-[clamp(760px,74vw,1160px)] h-[clamp(540px,83vh,840px)] max-w-[95vw] max-h-[92vh] rounded-[4px] bg-white shadow-[0_10px_32px_rgba(0,0,0,0.38)] border border-[#707070] overflow-hidden flex flex-col"
      >
        {/* Title Bar */}
        <div className="h-[30px] flex items-center justify-between bg-white px-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <MaxCutLogo className="w-4 h-4 rounded-[1px]" />
          </div>
          <button
            type="button"
            aria-label="Close Change Materials"
            onClick={onClose}
            className="w-7 h-6 flex items-center justify-center hover:bg-[#e81123] hover:text-white rounded-[2px] text-[#444] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Grey Panel (Matches Original MaxCut 2.9.6.8) */}
        <div className="flex-1 min-h-0 mx-3 mt-1 mb-2 bg-[#e6e6e6] rounded-[4px] flex flex-col overflow-hidden">
          {/* Silver Gradient Header Banner */}
          <div className="bg-gradient-to-b from-[#d8d8d8] to-[#c4c4c4] px-4 py-2.5 shrink-0">
            <h2
              id="change-materials-title"
              className="text-[22px] font-normal text-[#111] leading-tight"
            >
              Change Materials
            </h2>
          </div>

          {/* Subheader & Material Rows */}
          <div className="flex-1 min-h-0 flex flex-col px-4 pt-3 pb-2 overflow-hidden">
            <p className="text-[13px] text-[#111] mb-4 shrink-0">
              Enter in your replacement materials
            </p>

            {/* Column Headers */}
            <div className="grid grid-cols-[minmax(0,3.2fr)_minmax(72px,0.9fr)_minmax(0,5.4fr)] gap-3 text-[13px] font-bold text-[#111] pb-2 shrink-0">
              <div>Name</div>
              <div>Type</div>
              <div>Replacement</div>
            </div>

            {/* Scrollable Rows (Sorted by Type: Sheet first, then Edging) */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
              {usedMaterialRows.length === 0 ? (
                <div className="py-6 text-[13px] text-[#555] italic">
                  No materials currently in use by panels.
                </div>
              ) : (
                usedMaterialRows.map((row) => {
                  const isSheet = row.type === 'Sheet';

                  return (
                    <div
                      key={`${row.type}-${row.id}`}
                      className="grid grid-cols-[minmax(0,3.2fr)_minmax(72px,0.9fr)_minmax(0,5.4fr)] gap-3 items-center text-[13px]"
                    >
                      <div className="text-[#111] font-normal truncate" title={row.originalName}>
                        {row.originalName}
                      </div>
                      <div className="text-[#111]">{row.type}</div>
                      <div className="flex items-center gap-2 min-w-0">
                        <select
                          value={row.replacementId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReplacements((prev) => ({
                              ...prev,
                              [row.id]: val,
                            }));
                          }}
                          className="flex-1 min-w-0 h-[28px] border border-[#9e9e9e] bg-white px-2 text-[13px] text-[#111] focus:border-[#0078d7] outline-none"
                        >
                          {isSheet
                            ? materials.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))
                            : edgingMaterials.map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.name}
                                </option>
                              ))}
                        </select>
                        <button
                          type="button"
                          title={`Select Replacement ${row.type}`}
                          onClick={() =>
                            setSelectorState({
                              rowId: row.id,
                              currentSelectedId: row.replacementId,
                              target: isSheet
                                ? { type: 'sheet', context: `Select Replacement Sheet` }
                                : { type: 'edging', context: `Select Replacement Edging` },
                            })
                          }
                          className="w-[28px] h-[28px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[12px] text-[#222] shrink-0 flex items-center justify-center rounded-[1px] cursor-pointer"
                        >
                          ...
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Filter By (Bottom-Right inside the grey panel, matching Original MaxCut) */}
            <div className="pt-2 flex items-center justify-end gap-2.5 text-[12.5px] text-[#111] shrink-0">
              <span>Filter By :</span>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByName}
                  onChange={(e) => setFilterByName(e.target.checked)}
                />
                <span>Name</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByTag}
                  onChange={(e) => setFilterByTag(e.target.checked)}
                />
                <span>Tag</span>
              </label>
            </div>
          </div>
        </div>

        {/* Bottom White Footer Bar */}
        <div className="px-3 pb-2.5 pt-1 bg-white flex items-center justify-between shrink-0">
          {/* Scope Radios: (•) All    ( ) Selected */}
          <div className="flex items-center gap-4 text-[13px] text-[#111]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="materialScope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="materialScope"
                checked={scope === 'selected'}
                onChange={() => setScope('selected')}
              />
              <span>Selected</span>
            </label>
          </div>

          {/* Right: Update / Cancel */}
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={handleUpdate} className={classicBtn}>
              Update
            </button>
            <button type="button" onClick={onClose} className={classicBtn}>
              Cancel
            </button>
          </div>
        </div>
      </div>

      {/* Material Selector Popup when clicking '...' */}
      <MaterialSelectorModal
        target={selectorState?.target ?? null}
        currentSelectedId={selectorState?.currentSelectedId ?? ''}
        onSelect={(selected) => {
          if (selectorState && selected) {
            setReplacements((prev) => ({
              ...prev,
              [selectorState.rowId]: selected,
            }));
          }
          setSelectorState(null);
        }}
        onClose={() => setSelectorState(null)}
        onOpenMaterialsManager={() => setSelectorState(null)}
      />
    </div>
  );
};
export default ChangeMaterialsModal;
