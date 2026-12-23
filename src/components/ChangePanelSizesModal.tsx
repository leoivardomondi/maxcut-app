import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { PanelItem, UnitSystem } from '../core/types';
import { formatDimension, parseDimension } from '../core/units';
import { MaxCutLogo } from './MaxCutLogo';

interface ChangePanelSizesModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  unit: UnitSystem;
  selectedPanelId?: string | null;
  selectedIds?: string[];
}

interface SizeRow {
  key: string;
  name: string;
  originalDimText: string;
  origLength: number; // in inches
  origWidth: number; // in inches
  lengthInput: string;
  widthInput: string;
  panelIds: string[];
}

export const ChangePanelSizesModal: React.FC<ChangePanelSizesModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  unit,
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

  // Values map: rowKey -> { lengthInput: string, widthInput: string }
  const [editedSizes, setEditedSizes] = useState<
    Record<string, { lengthInput: string; widthInput: string }>
  >({});

  useEffect(() => {
    if (isOpen) {
      setScope(selectedIdSet.size > 1 ? 'selected' : 'all');
      setEditedSizes({});
    }
  }, [isOpen, selectedIdSet]);

  const targetPanels = useMemo(() => {
    return scope === 'selected'
      ? selectedIdSet.size > 0
        ? panels.filter((p) => selectedIdSet.has(p.id))
        : []
      : panels;
  }, [panels, scope, selectedIdSet]);

  // Generate rows based on Filter By: Name, Tag, or individual
  const rows: SizeRow[] = useMemo(() => {
    if (filterByName) {
      // Group by panel name (or by ID if name is blank)
      const groups = new Map<string, PanelItem[]>();
      targetPanels.forEach((p) => {
        // If name is present, group by name; if empty, group by dim or unique
        const groupKey = p.name?.trim() ? `name:${p.name.trim().toLowerCase()}` : `dim:${p.length}_${p.width}_${p.id}`;
        if (!groups.has(groupKey)) {
          groups.set(groupKey, []);
        }
        groups.get(groupKey)!.push(p);
      });

      return Array.from(groups.entries()).map(([key, groupPanels]) => {
        const first = groupPanels[0];
        const origDimText = `${formatDimension(first.length, unit)} x ${formatDimension(first.width, unit)}`;
        const currentEdit = editedSizes[key];

        return {
          key,
          name: first.name || '',
          originalDimText: origDimText,
          origLength: first.length,
          origWidth: first.width,
          lengthInput: currentEdit ? currentEdit.lengthInput : formatDimension(first.length, unit),
          widthInput: currentEdit ? currentEdit.widthInput : formatDimension(first.width, unit),
          panelIds: groupPanels.map((p) => p.id),
        };
      });
    }

    if (filterByTag) {
      // Group by tag
      const groups = new Map<string, PanelItem[]>();
      targetPanels.forEach((p) => {
        const tag = p.groupTag || p.reportTags || '';
        const groupKey = tag ? `tag:${tag}` : `p:${p.id}`;
        if (!groups.has(groupKey)) {
          groups.set(groupKey, []);
        }
        groups.get(groupKey)!.push(p);
      });

      return Array.from(groups.entries()).map(([key, groupPanels]) => {
        const first = groupPanels[0];
        const origDimText = `${formatDimension(first.length, unit)} x ${formatDimension(first.width, unit)}`;
        const currentEdit = editedSizes[key];

        return {
          key,
          name: first.name || '',
          originalDimText: origDimText,
          origLength: first.length,
          origWidth: first.width,
          lengthInput: currentEdit ? currentEdit.lengthInput : formatDimension(first.length, unit),
          widthInput: currentEdit ? currentEdit.widthInput : formatDimension(first.width, unit),
          panelIds: groupPanels.map((p) => p.id),
        };
      });
    }

    // Individual panels
    return targetPanels.map((p) => {
      const origDimText = `${formatDimension(p.length, unit)} x ${formatDimension(p.width, unit)}`;
      const currentEdit = editedSizes[p.id];
      return {
        key: p.id,
        name: p.name || '',
        originalDimText: origDimText,
        origLength: p.length,
        origWidth: p.width,
        lengthInput: currentEdit ? currentEdit.lengthInput : formatDimension(p.length, unit),
        widthInput: currentEdit ? currentEdit.widthInput : formatDimension(p.width, unit),
        panelIds: [p.id],
      };
    });
  }, [targetPanels, filterByName, filterByTag, unit, editedSizes]);

  if (!isOpen) return null;

  const handleLengthChange = (rowKey: string, val: string, defaultWidth: string) => {
    setEditedSizes((prev) => ({
      ...prev,
      [rowKey]: {
        lengthInput: val,
        widthInput: prev[rowKey]?.widthInput ?? defaultWidth,
      },
    }));
  };

  const handleWidthChange = (rowKey: string, val: string, defaultLength: string) => {
    setEditedSizes((prev) => ({
      ...prev,
      [rowKey]: {
        lengthInput: prev[rowKey]?.lengthInput ?? defaultLength,
        widthInput: val,
      },
    }));
  };

  const handleUpdate = () => {
    setPanels((prev) => {
      // Build a map of panelId -> { newLength, newWidth }
      const updates = new Map<string, { length: number; width: number }>();

      rows.forEach((row) => {
        const edited = editedSizes[row.key];
        if (edited) {
          const newLength = parseDimension(edited.lengthInput, unit) || row.origLength;
          const newWidth = parseDimension(edited.widthInput, unit) || row.origWidth;
          row.panelIds.forEach((id) => {
            updates.set(id, { length: newLength, width: newWidth });
          });
        }
      });

      if (updates.size === 0) return prev;

      return prev.map((p) => {
        const u = updates.get(p.id);
        if (u) {
          return {
            ...p,
            length: u.length,
            width: u.width,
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
              Change Panel Sizes
            </h2>
          </div>

          {/* Subheader & Content Area */}
          <div className="p-4 space-y-3">
            <p className="text-[12px] text-[#222]">
              Enter in your replacement sizes
            </p>

            {/* Table */}
            <div className="w-full border-collapse">
              {/* Header */}
              <div className="grid grid-cols-12 text-[12px] font-bold text-[#111] pb-2 border-b border-[#c5c5c5]">
                <div className="col-span-3">Name</div>
                <div className="col-span-3">Dimensions</div>
                <div className="col-span-3">Length</div>
                <div className="col-span-3">Width</div>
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

                      {/* Dimensions */}
                      <div className="col-span-3 text-[#333] pr-2">
                        {row.originalDimText}
                      </div>

                      {/* Length Input */}
                      <div className="col-span-3 pr-2">
                        <input
                          type="text"
                          value={row.lengthInput}
                          onChange={(e) =>
                            handleLengthChange(row.key, e.target.value, row.widthInput)
                          }
                          className="w-full border border-[#8e8f8f] bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                        />
                      </div>

                      {/* Width Input */}
                      <div className="col-span-3">
                        <input
                          type="text"
                          value={row.widthInput}
                          onChange={(e) =>
                            handleWidthChange(row.key, e.target.value, row.lengthInput)
                          }
                          className="w-full border border-[#8e8f8f] bg-white px-2 py-0.5 text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                        />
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
                name="sizesScope"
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
                name="sizesScope"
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
            <div className="flex items-center gap-2 text-[12px] text-[#333]">
              <span className="text-[#555]">Filter By :</span>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByName}
                  onChange={(e) => {
                    setFilterByName(e.target.checked);
                    if (e.target.checked) setFilterByTag(false);
                  }}
                  className="accent-[#0078d7]"
                />
                <span>Name</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterByTag}
                  onChange={(e) => {
                    setFilterByTag(e.target.checked);
                    if (e.target.checked) setFilterByName(false);
                  }}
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
