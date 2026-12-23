import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { EdgingMaterial, PanelItem } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';

interface ChangePanelEdgingModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  edgingMaterials: EdgingMaterial[];
  selectedPanelId?: string | null;
  selectedIds?: string[];
}

type EdgePos = 'length1' | 'length2' | 'width1' | 'width2';

interface EdgingRowItem {
  key: string;
  pos: EdgePos;
  posLabel: string;
  currentEdgeId: string; // empty string for <None>
  materialName: string;
  replacementId: string;
}

const POS_LABELS: Record<EdgePos, string> = {
  length1: 'Length 1',
  length2: 'Length 2',
  width1: 'Width 1',
  width2: 'Width 2',
};

export const ChangePanelEdgingModal: React.FC<ChangePanelEdgingModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  edgingMaterials,
  selectedPanelId,
  selectedIds,
}) => {
  const selectedIdSet = useMemo(
    () => new Set(selectedIds && selectedIds.length > 0 ? selectedIds : selectedPanelId ? [selectedPanelId] : []),
    [selectedIds, selectedPanelId]
  );
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [filterByPanelName, setFilterByPanelName] = useState(false);
  const [replacements, setReplacements] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
      setReplacements({});
    }
  }, [isOpen, selectedIdSet]);

  const targetPanels = useMemo(() => {
    return scope === 'selected'
      ? selectedIdSet.size > 0
        ? panels.filter((p) => selectedIdSet.has(p.id))
        : []
      : panels;
  }, [panels, scope, selectedIdSet]);

  // Build rows matching Screenshot 1:
  // For each position, list distinct edging materials currently on panels
  const edgingRows = useMemo<EdgingRowItem[]>(() => {
    const rows: EdgingRowItem[] = [];
    const positions: EdgePos[] = ['length1', 'length2', 'width1', 'width2'];

    for (const pos of positions) {
      const distinctEdgeIds = Array.from(
        new Set(targetPanels.map((p) => p.edging[pos] || ''))
      );

      // If no panels have this edge or all panels have an edge, make sure we show them
      for (const edgeId of distinctEdgeIds) {
        const edgeObj = edgingMaterials.find((e) => e.id === edgeId);
        const key = `${pos}__${edgeId}`;
        rows.push({
          key,
          pos,
          posLabel: POS_LABELS[pos],
          currentEdgeId: edgeId,
          materialName: edgeObj ? edgeObj.name : '',
          replacementId: replacements[key] ?? edgeId,
        });
      }
    }

    return rows;
  }, [targetPanels, edgingMaterials, replacements]);

  if (!isOpen) return null;

  const handleUpdate = () => {
    setPanels((prev) =>
      prev.map((p) => {
        if (scope === 'selected' && !selectedIdSet.has(p.id)) {
          return p;
        }

        const nextEdging = { ...p.edging };
        const positions: EdgePos[] = ['length1', 'length2', 'width1', 'width2'];

        for (const pos of positions) {
          const currentId = p.edging[pos] || '';
          const key = `${pos}__${currentId}`;
          if (replacements[key] !== undefined) {
            const repl = replacements[key];
            if (!repl || repl === '<None>') {
              delete nextEdging[pos];
            } else {
              nextEdging[pos] = repl;
            }
          }
        }

        return {
          ...p,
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
              Change Panel Edging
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
                <div className="col-span-3">Position</div>
                <div className="col-span-4">Material Name</div>
                <div className="col-span-5">Replacement</div>
              </div>

              {/* Rows */}
              <div className="divide-y divide-transparent pt-1 space-y-2 max-h-[240px] overflow-y-auto">
                {edgingRows.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-12 items-center text-[12px] py-1 gap-2"
                  >
                    <div className="col-span-3 text-[#111] font-normal truncate">
                      {row.posLabel}
                    </div>
                    <div className="col-span-4 text-[#333] truncate">
                      {row.materialName}
                    </div>
                    <div className="col-span-5 flex items-center">
                      <select
                        value={row.replacementId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setReplacements((prev) => ({
                            ...prev,
                            [row.key]: val,
                          }));
                        }}
                        className="flex-1 border border-[#7f9db9] border-r-0 bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] outline-none"
                      >
                        <option value="">&lt;None&gt;</option>
                        {edgingMaterials.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="px-2 py-0.5 border border-[#7f9db9] bg-gradient-to-b from-[#f2f2f2] to-[#d6d6d6] hover:bg-[#e0e0e0] font-bold text-[10px] text-[#333] shrink-0 cursor-pointer"
                      >
                        ...
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status / Buttons Bar (Matches Screenshot 1!) */}
        <div className="p-3 border-t border-[#d5d5d5] bg-[#ececec] flex items-center justify-between">
          {/* Scope Radios: (•) All    ( ) Selected */}
          <div className="flex items-center gap-4 text-[12px] text-[#222]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="edgingScope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="edgingScope"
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
                  checked={filterByPanelName}
                  onChange={(e) => setFilterByPanelName(e.target.checked)}
                />
                <span>Panel Name</span>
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
export default ChangePanelEdgingModal;
