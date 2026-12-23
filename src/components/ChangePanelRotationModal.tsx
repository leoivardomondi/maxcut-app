import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { GrainDirection, PanelItem, SheetMaterial } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';

interface ChangePanelRotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  materials: SheetMaterial[];
  selectedPanelId?: string | null;
  selectedIds?: string[];
}

export type PanelRotationChoice =
  | 'Allow Rotation When Sheet Has No Grain'
  | 'Allow Rotation'
  | 'Do Not Rotate'
  | 'Grain Along Length'
  | 'Grain Along Width';

interface RotationRow {
  key: string;
  name: string;
  materialName: string;
  hasGrain: boolean;
  rotationChoice: PanelRotationChoice;
  panelIds: string[];
}

export const ChangePanelRotationModal: React.FC<ChangePanelRotationModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  materials,
  selectedPanelId,
  selectedIds,
}) => {
  const selectedIdSet = useMemo(
    () => new Set(selectedIds && selectedIds.length > 0 ? selectedIds : selectedPanelId ? [selectedPanelId] : []),
    [selectedIds, selectedPanelId]
  );
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [filterByName, setFilterByName] = useState(true);
  const [filterByHasGrain, setFilterByHasGrain] = useState(true);
  const [filterByMaterial, setFilterByMaterial] = useState(true);
  const [filterByTag, setFilterByTag] = useState(false);

  // Map of row key -> selected rotation choice
  const [editedChoices, setEditedChoices] = useState<Record<string, PanelRotationChoice>>({});

  useEffect(() => {
    if (isOpen) {
      setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
      setEditedChoices({});
    }
  }, [isOpen, selectedIdSet]);

  const materialMap = useMemo(() => {
    return new Map<string, SheetMaterial>(materials.map((m) => [m.id, m]));
  }, [materials]);

  const targetPanels = useMemo(() => {
    return scope === 'selected'
      ? selectedIdSet.size > 0
        ? panels.filter((p) => selectedIdSet.has(p.id))
        : []
      : panels;
  }, [panels, scope, selectedIdSet]);

  // Compute rows grouped according to Filter By checkboxes
  const rows: RotationRow[] = useMemo(() => {
    const groups = new Map<string, { panels: PanelItem[]; first: PanelItem; mat: SheetMaterial | undefined }>();

    targetPanels.forEach((p) => {
      const mat = materialMap.get(p.materialId);
      const hasGrain = mat ? mat.hasGrain : false;
      const parts: string[] = [];

      if (filterByName) {
        parts.push(`name:${p.name?.trim().toLowerCase() || ''}`);
      }
      if (filterByMaterial) {
        parts.push(`mat:${p.materialId}`);
      }
      if (filterByHasGrain) {
        parts.push(`grain:${hasGrain}`);
      }
      if (filterByTag) {
        parts.push(`tag:${(p as any).tag || p.groupTag || ''}`);
      }

      const key = parts.length > 0 ? parts.join('|') : `p:${p.id}`;

      if (!groups.has(key)) {
        groups.set(key, { panels: [], first: p, mat });
      }
      groups.get(key)!.panels.push(p);
    });

    return Array.from(groups.entries()).map(([key, group]) => {
      const first = group.first;
      const mat = group.mat;
      const matName = mat?.name || 'Standard Sheet';
      const hasGrain = mat ? mat.hasGrain : false;

      // The explicit rotation rule takes precedence over the grain field.
      let defaultChoice: PanelRotationChoice = 'Allow Rotation When Sheet Has No Grain';
      if (first.rotationMode === 'always_allow') {
        defaultChoice = 'Allow Rotation';
      } else if (first.rotationMode === 'never_rotate') {
        defaultChoice = 'Do Not Rotate';
      } else if (first.rotationMode === 'force_rotated') {
        defaultChoice = 'Grain Along Width';
      } else if (!first.rotationMode && first.grain === 'none') {
        defaultChoice = 'Allow Rotation';
      } else if (first.grain === 'width') {
        defaultChoice = 'Grain Along Width';
      }

      const choice = editedChoices[key] || defaultChoice;

      return {
        key,
        name: first.name || '',
        materialName: matName,
        hasGrain,
        rotationChoice: choice,
        panelIds: group.panels.map((p) => p.id),
      };
    });
  }, [
    targetPanels,
    materialMap,
    filterByName,
    filterByHasGrain,
    filterByMaterial,
    filterByTag,
    editedChoices,
  ]);

  if (!isOpen) return null;

  const handleChoiceChange = (rowKey: string, choice: PanelRotationChoice) => {
    setEditedChoices((prev) => ({
      ...prev,
      [rowKey]: choice,
    }));
  };

  const handleUpdate = () => {
    setPanels((prev) => {
      const updates = new Map<string, { grain: GrainDirection; rotationMode: PanelItem['rotationMode'] }>();

      rows.forEach((row) => {
        const choice = editedChoices[row.key];
        if (!choice) return; // only update rows explicitly modified by user
        let newGrain: GrainDirection = 'length';
        let rotationMode: PanelItem['rotationMode'] = 'allow_when_no_grain';

        if (choice === 'Allow Rotation') {
          newGrain = 'none';
          rotationMode = 'always_allow';
        } else if (choice === 'Do Not Rotate' || choice === 'Grain Along Length') {
          newGrain = 'length';
          rotationMode = 'never_rotate';
        } else if (choice === 'Grain Along Width') {
          newGrain = 'width';
          rotationMode = 'force_rotated';
        } else if (choice === 'Allow Rotation When Sheet Has No Grain') {
          // If sheet material has grain, preserve length grain; if not, allow rotation
          newGrain = 'length';
        }

        row.panelIds.forEach((id) => {
          updates.set(id, { grain: newGrain, rotationMode });
        });
      });

      if (updates.size === 0) return prev;

      return prev.map((p) => {
        const updatedGrain = updates.get(p.id);
        if (updatedGrain !== undefined) {
          return {
            ...p,
            ...updatedGrain,
          };
        }
        return p;
      });
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 select-none font-sans text-[12px] text-[#111]">
      <div className="w-[clamp(700px,56vw,1000px)] max-w-[95vw] min-h-[420px] max-h-[90vh] rounded-[4px] bg-[#f0f0f0] shadow-2xl border border-[#777] overflow-hidden flex flex-col justify-between">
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

          {/* Top Banner Header */}
          <div className="bg-gradient-to-b from-[#e8e8e8] to-[#dedede] px-4 py-2.5 border-b border-[#c8c8c8]">
            <h2 className="text-[20px] font-semibold text-[#111] tracking-tight">
              Change Panel Rotation
            </h2>
          </div>

          {/* Subheader & Content Area */}
          <div className="p-4 space-y-3">
            <p className="text-[12px] text-[#222]">
              Choose your rotation options
            </p>

            {/* Table */}
            <div className="w-full border-collapse">
              {/* Header */}
              <div className="grid grid-cols-12 text-[12px] font-bold text-[#111] pb-2 border-b border-[#c5c5c5]">
                <div className="col-span-3">Name</div>
                <div className="col-span-3">Material</div>
                <div className="col-span-2">Has Grain</div>
                <div className="col-span-4">Panel Rotation</div>
              </div>

              {/* Rows */}
              <div className="divide-y divide-transparent pt-1 space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {rows.length === 0 ? (
                  <div className="py-8 text-center text-[#777] italic text-[12px]">
                    No panels found in this scope.
                  </div>
                ) : (
                  rows.map((row) => (
                    <div
                      key={row.key}
                      className="grid grid-cols-12 items-center text-[12px] py-1 text-[#222]"
                    >
                      {/* Name */}
                      <div className="col-span-3 font-normal truncate pr-2">
                        {row.name || ''}
                      </div>

                      {/* Material */}
                      <div className="col-span-3 text-[#333] truncate pr-2">
                        {row.materialName}
                      </div>

                      {/* Has Grain */}
                      <div className="col-span-2 text-[#333]">
                        {row.hasGrain ? 'True' : 'False'}
                      </div>

                      {/* Panel Rotation Dropdown */}
                      <div className="col-span-4">
                        <select
                          value={row.rotationChoice}
                          onChange={(e) =>
                            handleChoiceChange(
                              row.key,
                              e.target.value as PanelRotationChoice
                            )
                          }
                          className="w-full border border-[#8e8f8f] bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none shadow-sm cursor-pointer"
                        >
                          <option value="Allow Rotation When Sheet Has No Grain">
                            Allow Rotation When Sheet Has No Grain
                          </option>
                          <option value="Allow Rotation">Allow Rotation</option>
                          <option value="Do Not Rotate">Do Not Rotate</option>
                          <option value="Grain Along Length">Grain Along Length</option>
                          <option value="Grain Along Width">Grain Along Width</option>
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar: Scope, Filter By, Action Buttons */}
        <div className="px-4 py-3 bg-[#e8e8e8] border-t border-[#d0d0d0] flex items-center justify-between">
          {/* Radio Group for Scope */}
          <div className="flex items-center gap-4 text-[12px]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="rotationScope"
                value="all"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                className="accent-[#0078d7]"
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="rotationScope"
                value="selected"
                checked={scope === 'selected'}
                onChange={() => setScope('selected')}
                className="accent-[#0078d7]"
              />
              <span>Selected</span>
            </label>
          </div>

          {/* Filter By & Buttons */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-3 text-[12px] text-[#333]">
              <span className="text-[#555]">Filter By :</span>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByName}
                  onChange={(e) => setFilterByName(e.target.checked)}
                  className="accent-[#0078d7]"
                />
                <span>Name</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByHasGrain}
                  onChange={(e) => setFilterByHasGrain(e.target.checked)}
                  className="accent-[#0078d7]"
                />
                <span>Has Grain</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByMaterial}
                  onChange={(e) => setFilterByMaterial(e.target.checked)}
                  className="accent-[#0078d7]"
                />
                <span>Material</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByTag}
                  onChange={(e) => setFilterByTag(e.target.checked)}
                  className="accent-[#0078d7]"
                />
                <span>Tag</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUpdate}
                className="min-w-[80px] px-4 py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] cursor-pointer shadow-sm active:bg-[#cce4f7]"
              >
                Update
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[80px] px-4 py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] cursor-pointer shadow-sm active:bg-[#cce4f7]"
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
