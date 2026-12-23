import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { PanelItem } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';

interface ChangeQuantitiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  selectedPanelId?: string | null;
  selectedIds?: string[];
}

export const ChangeQuantitiesModal: React.FC<ChangeQuantitiesModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  selectedPanelId,
  selectedIds,
}) => {
  const selectedIdSet = useMemo(
    () => new Set(selectedIds && selectedIds.length > 0 ? selectedIds : selectedPanelId ? [selectedPanelId] : []),
    [selectedIds, selectedPanelId]
  );
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [filterByName, setFilterByName] = useState(true);
  const [filterByTag, setFilterByTag] = useState(false);

  // Map of panelId -> new quantity
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  useEffect(() => {
    if (isOpen) {
      setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
      setQuantities({});
    }
  }, [isOpen, selectedIdSet]);

  const targetPanels = useMemo(() => {
    return scope === 'selected'
      ? selectedIdSet.size > 0
        ? panels.filter((p) => selectedIdSet.has(p.id))
        : []
      : panels;
  }, [panels, scope, selectedIdSet]);

  if (!isOpen) return null;

  const handleUpdate = () => {
    setPanels((prev) =>
      prev.map((p) => {
        if (scope === 'selected' && !selectedIdSet.has(p.id)) {
          return p;
        }
        if (quantities[p.id] !== undefined) {
          return {
            ...p,
            quantity: Math.max(1, quantities[p.id]),
          };
        }
        return p;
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
              Change Quantities
            </h2>
          </div>

          {/* Subheader & Content Area */}
          <div className="p-4 space-y-3">
            <p className="text-[12px] text-[#222]">
              Enter in your replacement quantities
            </p>

            {/* Table */}
            <div className="w-full border-collapse">
              {/* Header */}
              <div className="grid grid-cols-12 text-[12px] font-bold text-[#111] pb-2 border-b border-[#c5c5c5]">
                <div className="col-span-3">Name</div>
                <div className="col-span-9">Quantity</div>
              </div>

              {/* Rows */}
              <div className="divide-y divide-transparent pt-1 space-y-2 max-h-[240px] overflow-y-auto">
                {targetPanels.map((panel) => {
                  const currentVal = quantities[panel.id] ?? panel.quantity;
                  return (
                    <div
                      key={panel.id}
                      className="grid grid-cols-12 items-center text-[12px] py-1 gap-2"
                    >
                      <div className="col-span-3 text-[#111] font-normal truncate">
                        {panel.name || ''}
                      </div>
                      <div className="col-span-9">
                        <input
                          type="number"
                          min="1"
                          value={currentVal}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 1;
                            setQuantities((prev) => ({
                              ...prev,
                              [panel.id]: val,
                            }));
                          }}
                          className="w-full border border-[#7f9db9] bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status / Buttons Bar (Matches Screenshot 2!) */}
        <div className="p-3 border-t border-[#d5d5d5] bg-[#ececec] flex items-center justify-between">
          {/* Scope Radios: (•) All    ( ) Selected */}
          <div className="flex items-center gap-4 text-[12px] text-[#222]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="quantityScope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="quantityScope"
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
export default ChangeQuantitiesModal;
