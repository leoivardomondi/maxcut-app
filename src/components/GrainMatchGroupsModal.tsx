import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { PanelItem, GrainDirection } from '../core/types';
import { formatDimension } from '../core/units';
import { useProjectStore } from '../store/useProjectStore';
import { MaxCutLogo } from './MaxCutLogo';

interface GrainMatchGroupsModalProps {
  isOpen: boolean;
  onClose: () => void;
  panels: PanelItem[];
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  selectedPanelId?: string | null;
  editingGroupName?: string | null;
}

export const GrainMatchGroupsModal: React.FC<GrainMatchGroupsModalProps> = ({
  isOpen,
  onClose,
  panels,
  setPanels,
  selectedPanelId,
  editingGroupName,
}) => {
  const { unit, grainMatchGroups, setGrainMatchGroups } = useProjectStore();

  const existingGroups = Array.from(
    new Set([
      ...grainMatchGroups.map((g) => g.name),
      ...panels.map((p) => p.grainMatchGroup).filter(Boolean),
    ])
  ) as string[];

  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [newGroupName, setNewGroupName] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingGroupName) {
      setSelectedGroup(editingGroupName);
    } else if (existingGroups.length > 0) {
      setSelectedGroup((prev) => (existingGroups.includes(prev) ? prev : existingGroups[0]));
    } else {
      setSelectedGroup('');
    }
  }, [isOpen, editingGroupName]);

  if (!isOpen) return null;

  const activeGroupDef = grainMatchGroups.find((g) => g.name === selectedGroup);
  const stripOrientation = activeGroupDef?.stripOrientation || 'along_length';

  const handleSetStripOrientation = (orient: 'along_length' | 'along_width') => {
    if (!selectedGroup) return;
    setGrainMatchGroups((prev) => {
      const exists = prev.some((g) => g.name === selectedGroup);
      if (exists) {
        return prev.map((g) => (g.name === selectedGroup ? { ...g, stripOrientation: orient } : g));
      }
      return [...prev, { name: selectedGroup, stripOrientation: orient }];
    });
  };

  const handleCreateGroup = () => {
    const trimmed = newGroupName.trim() || `Group ${existingGroups.length + 1}`;
    setGrainMatchGroups((prev) =>
      prev.some((g) => g.name === trimmed)
        ? prev
        : [...prev, { name: trimmed, stripOrientation: 'along_length' }]
    );
    if (selectedPanelId) {
      setPanels((prev) =>
        prev.map((p) =>
          p.id === selectedPanelId
            ? {
                ...p,
                grainMatchGroup: trimmed,
                grainMatchPosition: p.grainMatchPosition || '1A',
                grain: p.grain === 'none' ? 'length' : p.grain,
              }
            : p
        )
      );
    }
    setSelectedGroup(trimmed);
    setNewGroupName('');
  };

  const handleAssignPanel = (panelId: string, groupName: string | undefined) => {
    const groupMembers = panels.filter((p) => p.grainMatchGroup === groupName);
    const nextPos = `1${String.fromCharCode(65 + (groupMembers.length % 26))}`;
    setPanels((prev) =>
      prev.map((p) =>
        p.id === panelId
          ? {
              ...p,
              grainMatchGroup: groupName,
              grainMatchPosition: groupName ? p.grainMatchPosition || nextPos : undefined,
              grain: groupName && p.grain === 'none' ? 'length' : p.grain,
            }
          : p
      )
    );
  };

  const handleUpdatePosition = (panelId: string, pos: string) => {
    setPanels((prev) =>
      prev.map((p) =>
        p.id === panelId ? { ...p, grainMatchPosition: pos.toUpperCase().trim() } : p
      )
    );
  };

  const handleDeleteGroup = (groupName: string) => {
    setGrainMatchGroups((prev) => prev.filter((g) => g.name !== groupName));
    setPanels((prev) =>
      prev.map((p) =>
        p.grainMatchGroup === groupName
          ? { ...p, grainMatchGroup: undefined, grainMatchPosition: undefined }
          : p
      )
    );
    if (selectedGroup === groupName) {
      setSelectedGroup(existingGroups.find((g) => g !== groupName) || '');
    }
  };

  const handleSetGroupGrain = (groupName: string, grain: GrainDirection) => {
    setPanels((prev) =>
      prev.map((p) => (p.grainMatchGroup === groupName ? {
        ...p,
        grain,
        rotationMode: grain === 'width' ? 'force_rotated' : 'never_rotate',
      } : p))
    );
  };

  const panelsInSelectedGroup = panels
    .filter((p) => p.grainMatchGroup === selectedGroup)
    .sort((a, b) => (a.grainMatchPosition || '9Z').localeCompare(b.grainMatchPosition || '9Z'));
  const unassignedPanels = panels.filter((p) => p.grainMatchGroup !== selectedGroup);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 select-none font-sans text-[12px] text-[#111]">
      <div className="w-[clamp(700px,56vw,1000px)] max-w-[95vw] min-h-[420px] max-h-[88vh] rounded-[4px] bg-[#f0f0f0] shadow-2xl border border-[#777] overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d0d0d0] shrink-0">
          <div className="flex items-center gap-2">
            <MaxCutLogo className="w-4 h-4 rounded-[1px]" />
            <span className="font-semibold text-[#111]">
              {editingGroupName
                ? `Edit Grain Match Group: ${editingGroupName}`
                : 'Grain Match Groups — 2D Strip & Position Editor (Business Edition)'}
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

        {/* Main Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Column: Group List */}
          <div className="w-[230px] border-r border-[#cccccc] bg-[#f8f8f8] flex flex-col p-3">
            <div className="font-semibold text-[11px] uppercase tracking-wider text-[#555] mb-2">
              Grain Match Groups ({existingGroups.length})
            </div>

            <div className="flex gap-1 mb-3">
              <input
                type="text"
                placeholder="New group name..."
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateGroup();
                }}
                className="flex-1 h-[24px] px-2 bg-white border border-[#999] text-[11px] focus:outline-none focus:border-[#0078d7]"
              />
              <button
                type="button"
                onClick={handleCreateGroup}
                title="Create Grain Match Group"
                className="h-[24px] px-2 bg-[#e1e1e1] hover:bg-[#cce8ff] border border-[#888] rounded-[2px] flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#111]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {existingGroups.length === 0 ? (
                <div className="text-[11px] text-[#777] italic py-4 text-center">
                  No grain match groups yet. Create one above to keep door/drawer grain continuous on sheets.
                </div>
              ) : (
                existingGroups.map((gName) => {
                  const count = panels.filter((p) => p.grainMatchGroup === gName).length;
                  const active = selectedGroup === gName;
                  return (
                    <div
                      key={gName}
                      onClick={() => setSelectedGroup(gName)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-[2px] cursor-pointer ${
                        active
                          ? 'bg-[#cce8ff] border border-[#0078d7] font-semibold'
                          : 'bg-white border border-[#dcdcdc] hover:bg-[#eef6fd]'
                      }`}
                    >
                      <span className="truncate">{gName}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] bg-black/10 px-1.5 py-0.5 rounded-full">
                          {count}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteGroup(gName);
                          }}
                          title="Delete Group"
                          className="text-[#888] hover:text-[#dc2626] p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Group Panel Assignment & Strip/Position Grid */}
          <div className="flex-1 flex flex-col p-3.5 bg-white overflow-y-auto space-y-3">
            {selectedGroup ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e5e5e5]">
                  <div>
                    <div className="text-[14px] font-semibold text-[#111]">{selectedGroup}</div>
                    <div className="text-[11px] text-[#555]">
                      Assign Strip + Position codes (e.g., 1A, 1B for Strip 1; 2A, 2B for Strip 2) — packed as a contiguous block on the sheet.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={stripOrientation}
                      onChange={(e) =>
                        handleSetStripOrientation(e.target.value as 'along_length' | 'along_width')
                      }
                      className="h-[24px] px-1.5 border border-[#999] bg-white text-[11px]"
                    >
                      <option value="along_length">Strips Follow Length</option>
                      <option value="along_width">Strips Follow Width</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleSetGroupGrain(selectedGroup, 'length')}
                      className="px-2 py-1 text-[11px] border border-[#999] bg-[#f4f4f4] hover:bg-[#e5f1fb] rounded-[2px] cursor-pointer"
                    >
                      Length Grain
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetGroupGrain(selectedGroup, 'width')}
                      className="px-2 py-1 text-[11px] border border-[#999] bg-[#f4f4f4] hover:bg-[#e5f1fb] rounded-[2px] cursor-pointer"
                    >
                      Width Grain
                    </button>
                  </div>
                </div>

                {/* Members */}
                <div>
                  <div className="text-[11px] font-semibold text-[#333] mb-1">
                    Panels in &ldquo;{selectedGroup}&rdquo; ({panelsInSelectedGroup.length})
                  </div>
                  <div className="border border-[#d0d0d0] rounded-[2px] max-h-[165px] overflow-y-auto divide-y divide-[#efefef]">
                    {panelsInSelectedGroup.length === 0 ? (
                      <div className="p-3 text-[11px] text-[#888] italic text-center">
                        No panels assigned yet. Click &ldquo;+ Add&rdquo; on any panel below.
                      </div>
                    ) : (
                      panelsInSelectedGroup.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between px-2.5 py-1.5 bg-[#f7fbff] hover:bg-[#e5f3ff]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="text"
                              value={p.grainMatchPosition || '1A'}
                              onChange={(e) => handleUpdatePosition(p.id, e.target.value)}
                              title="Strip & Position code (e.g. 1A, 1B, 2A)"
                              className="w-11 h-[20px] px-1 text-center font-bold text-[11px] bg-[#fef3c7] border border-[#d97706] rounded-[2px]"
                            />
                            <span className="font-medium truncate">{p.name || 'Unnamed Panel'}</span>
                            <span className="text-[11px] text-[#555] shrink-0">
                              ({formatDimension(p.length, unit, true)} × {formatDimension(p.width, unit, true)}) · Qty {p.quantity}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAssignPanel(p.id, undefined)}
                            className="text-[11px] text-[#dc2626] hover:underline cursor-pointer shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Available Panels */}
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="text-[11px] font-semibold text-[#333] mb-1">
                    Available Job Panels ({unassignedPanels.length})
                  </div>
                  <div className="border border-[#d0d0d0] rounded-[2px] flex-1 max-h-[165px] overflow-y-auto divide-y divide-[#efefef]">
                    {unassignedPanels.length === 0 ? (
                      <div className="p-3 text-[11px] text-[#888] italic text-center">
                        All panels are already in this group.
                      </div>
                    ) : (
                      unassignedPanels.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between px-2.5 py-1.5 hover:bg-[#f5f5f5]"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="truncate">{p.name || 'Unnamed Panel'}</span>
                            <span className="text-[11px] text-[#555] shrink-0">
                              ({formatDimension(p.length, unit, true)} × {formatDimension(p.width, unit, true)})
                            </span>
                            {p.grainMatchGroup && (
                              <span className="text-[10px] bg-[#fef3c7] text-[#92400e] px-1.5 rounded">
                                {p.grainMatchGroup}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAssignPanel(p.id, selectedGroup)}
                            className="px-2 py-0.5 text-[11px] bg-[#e5f1fb] hover:bg-[#cce4f7] border border-[#0078d7] text-[#004578] rounded-[2px] cursor-pointer shrink-0"
                          >
                            + Add
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-[#777] italic">
                Create or select a Grain Match Group on the left to arrange panels into a continuous grain block.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#f0f0f0] border-t border-[#d0d0d0] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-[84px] h-[25px] border border-[#0078d7] bg-gradient-to-b from-white to-[#e4e4e4] hover:from-[#e5f1fb] hover:to-[#cce4f7] rounded-[2px] text-[12px] font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
