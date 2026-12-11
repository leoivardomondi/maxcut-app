import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { EdgingMaterial, PanelItem, SheetMaterial } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';

interface ChangeMaterialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  selectedPanelId?: string | null;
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
}) => {
  // Scope: 'all' vs 'selected'
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [filterByName, setFilterByName] = useState(true);
  const [filterByTag, setFilterByTag] = useState(false);

  // Active replacement selections: Record<originalId, replacementId>
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [activePickerRow, setActivePickerRow] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReplacements({});
      setActivePickerRow(null);
    }
  }, [isOpen]);

  // Collect unique Sheet and Edging materials currently used in panels
  const usedMaterialRows = useMemo<MaterialRowItem[]>(() => {
    const targetPanels =
      scope === 'selected'
        ? selectedPanelId
          ? panels.filter((p) => p.id === selectedPanelId)
          : []
        : panels;

    const rows: MaterialRowItem[] = [];
    const usedSheetIds = new Set<string>();
    const usedEdgingIds = new Set<string>();

    for (const p of targetPanels) {
      if (p.materialId && !usedSheetIds.has(p.materialId)) {
        usedSheetIds.add(p.materialId);
        const mat = materials.find((m) => m.id === p.materialId);
        rows.push({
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
          rows.push({
            id: eId,
            originalName: ed?.name || eId,
            type: 'Edging',
            replacementId: replacements[eId] ?? eId,
          });
        }
      }
    }

    return rows;
  }, [panels, materials, edgingMaterials, scope, selectedPanelId, replacements]);

  if (!isOpen) return null;

  const handleUpdate = () => {
    setPanels((prev) =>
      prev.map((p) => {
        if (scope === 'selected' && p.id !== selectedPanelId) {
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 select-none font-sans text-[12px] text-[#111]">
      <div className="w-[clamp(640px,50vw,900px)] max-w-[95vw] min-h-[400px] max-h-[90vh] rounded-[6px] bg-[#f0f0f0] shadow-2xl border border-[#777] overflow-hidden flex flex-col justify-between">
        {/* Title Bar (Matches Screenshot with 4-color icon!) */}
        <div>
          <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d0d0d0]">
            <div className="flex items-center gap-2">
              <MaxCutLogo className="w-4 h-4 rounded-[1px] border border-[#777]" />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-5 h-5 flex items-center justify-center hover:bg-[#e81123] hover:text-white rounded-[2px] text-[#555] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Top Banner */}
          <div className="bg-gradient-to-b from-[#e8e8e8] to-[#dedede] px-4 py-2.5 border-b border-[#c8c8c8]">
            <h2 className="text-[20px] font-semibold text-[#111] tracking-tight">
              Change Materials
            </h2>
          </div>

          {/* Subheader & Content Area */}
          <div className="p-4 space-y-3">
            <p className="text-[12px] text-[#222]">
              Enter in your replacement materials
            </p>

            {/* Table */}
            <div className="w-full border-collapse">
              {/* Header */}
              <div className="grid grid-cols-12 text-[12px] font-bold text-[#111] pb-2 border-b border-[#c5c5c5]">
                <div className="col-span-4">Name</div>
                <div className="col-span-2">Type</div>
                <div className="col-span-6">Replacement</div>
              </div>

              {/* Rows */}
              <div className="divide-y divide-transparent pt-1 space-y-2 max-h-[220px] overflow-y-auto">
                {usedMaterialRows.length === 0 ? (
                  <div className="py-4 text-[#666] italic">
                    No materials currently in use by panels.
                  </div>
                ) : (
                  usedMaterialRows.map((row) => {
                    const isSheet = row.type === 'Sheet';

                    return (
                      <div
                        key={row.id}
                        className="grid grid-cols-12 items-center text-[12px] py-1 gap-2"
                      >
                        <div className="col-span-4 text-[#111] font-normal truncate">
                          {row.originalName}
                        </div>
                        <div className="col-span-2 text-[#333]">
                          {row.type}
                        </div>
                        <div className="col-span-6 flex items-center">
                          <select
                            value={row.replacementId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setReplacements((prev) => ({
                                ...prev,
                                [row.id]: val,
                              }));
                            }}
                            className="flex-1 border border-[#7f9db9] border-r-0 bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] outline-none"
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
                            onClick={() => setActivePickerRow(activePickerRow === row.id ? null : row.id)}
                            className="px-2 py-0.5 border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#d6d6d6] hover:bg-[#e0e0e0] font-bold text-[10px] text-[#333] shrink-0 cursor-pointer"
                          >
                            ...
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status / Buttons Bar (Matches Screenshot!) */}
        <div className="p-3 border-t border-[#d5d5d5] bg-[#ececec] flex items-center justify-between">
          {/* Scope Radios: (•) All    ( ) Selected */}
          <div className="flex items-center gap-4 text-[12px] text-[#222]">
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

          {/* Right: Filter By + Update / Cancel */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-[12px] text-[#333]">
              <span>Filter By :</span>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByName}
                  onChange={(e) => setFilterByName(e.target.checked)}
                />
                <span>Name</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByTag}
                  onChange={(e) => setFilterByTag(e.target.checked)}
                />
                <span>Tag</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUpdate}
                className="w-[85px] py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] shadow-2xs cursor-pointer"
              >
                Update
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-[85px] py-1 border border-[#707070] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] shadow-2xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
export default ChangeMaterialsModal;
