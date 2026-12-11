import React, { useEffect, useRef, useState } from 'react';
import { Box, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { GroupItem } from '../core/types';

interface AddGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddGroupTag?: (groupTag: string) => void;
  editingGroup?: GroupItem | null;
  selectedPanelIds?: string[];
}

export const AddGroupModal: React.FC<AddGroupModalProps> = ({
  isOpen,
  onClose,
  onAddGroupTag,
  editingGroup = null,
  selectedPanelIds = [],
}) => {
  const { groups, setGroups, setPanels } = useProjectStore();
  const [groupName, setGroupName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [parentGroupId, setParentGroupId] = useState<string>('');
  const [useForDescendantGroupName, setUseForDescendantGroupName] = useState(true);
  const [moveSelectedIntoGroup, setMoveSelectedIntoGroup] = useState(true);
  const [notes, setNotes] = useState('');
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingGroup) {
      setGroupName(editingGroup.name);
      setQuantity(editingGroup.quantity || 1);
      setParentGroupId(editingGroup.parentGroupId || '');
      setUseForDescendantGroupName(editingGroup.useForDescendantGroupName !== false);
      setNotes(editingGroup.notes || '');
      setMoveSelectedIntoGroup(false);
    } else {
      setGroupName('');
      setQuantity(1);
      setParentGroupId('');
      setUseForDescendantGroupName(true);
      setNotes('');
      setMoveSelectedIntoGroup(selectedPanelIds.length > 0);
    }
    setTimeout(() => nameRef.current?.focus(), 40);
  }, [isOpen, editingGroup, selectedPanelIds.length]);

  if (!isOpen) return null;

  const handleSave = () => {
    const finalName = groupName.trim() || `Group ${groups.length + 1}`;
    const safeQty = Math.max(1, Math.round(quantity || 1));

    if (editingGroup) {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === editingGroup.id
            ? {
                ...g,
                name: finalName,
                quantity: safeQty,
                parentGroupId: parentGroupId || undefined,
                useForDescendantGroupName,
                notes: notes.trim() || undefined,
              }
            : g
        )
      );
    } else {
      const newId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newGroup: GroupItem = {
        id: newId,
        name: finalName,
        quantity: safeQty,
        parentGroupId: parentGroupId || undefined,
        useForDescendantGroupName,
        notes: notes.trim() || undefined,
        enabled: true,
        collapsed: false,
      };
      setGroups((prev) => [...prev, newGroup]);

      if (moveSelectedIntoGroup && selectedPanelIds.length > 0) {
        const idSet = new Set(selectedPanelIds);
        setPanels((prev) =>
          prev.map((p) => (idSet.has(p.id) ? { ...p, groupId: newId, groupTag: finalName } : p))
        );
      } else if (onAddGroupTag) {
        onAddGroupTag(finalName);
      }
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 select-none text-[12px] text-[#111]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSave();
      }}
    >
      <div className="w-[clamp(440px,34vw,600px)] max-w-[95vw] max-h-[90vh] flex flex-col bg-[#f0f0f0] border border-[#666] shadow-2xl rounded-[3px] overflow-hidden">
        <div className="h-[30px] bg-white border-b border-[#dcdcdc] px-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold">
            <Box className="w-3.5 h-3.5 text-[#b45309]" />
            <span>{editingGroup ? 'Edit Group / Assembly' : 'Add New Group / Assembly'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <div className="grid grid-cols-12 items-center gap-2">
            <label className="col-span-4 text-right">Group Name:</label>
            <input
              ref={nameRef}
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
              placeholder="e.g. Base Cabinet B600"
              className="col-span-8 h-[24px] px-2 bg-white border border-[#0078d7] outline-none"
            />
          </div>

          <div className="grid grid-cols-12 items-center gap-2">
            <label className="col-span-4 text-right">Quantity Multiplier:</label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="col-span-4 h-[24px] px-2 bg-white border border-[#999] outline-none"
            />
            <span className="col-span-4 text-[11px] text-[#555]">Multiplies child items</span>
          </div>

          <div className="grid grid-cols-12 items-center gap-2">
            <label className="col-span-4 text-right">Parent Group:</label>
            <select
              value={parentGroupId}
              onChange={(e) => setParentGroupId(e.target.value)}
              className="col-span-8 h-[24px] px-2 bg-white border border-[#999]"
            >
              <option value="">-- Root Level (No Parent) --</option>
              {groups
                .filter((g) => g.id !== editingGroup?.id)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (×{g.quantity})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-12 items-center gap-2">
            <label className="col-span-4 text-right">Notes:</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="col-span-8 h-[24px] px-2 bg-white border border-[#999] outline-none"
            />
          </div>

          <div className="pl-4 pt-1 space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer text-[11.5px]">
              <input
                type="checkbox"
                checked={useForDescendantGroupName}
                onChange={(e) => setUseForDescendantGroupName(e.target.checked)}
              />
              <span>Use group name on descendant panel labels &amp; reports</span>
            </label>
            {!editingGroup && selectedPanelIds.length > 0 && (
              <label className="flex items-center gap-2 cursor-pointer text-[11.5px]">
                <input
                  type="checkbox"
                  checked={moveSelectedIntoGroup}
                  onChange={(e) => setMoveSelectedIntoGroup(e.target.checked)}
                />
                <span>Move {selectedPanelIds.length} selected panel(s) into this group</span>
              </label>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#e8e8e8] border-t border-[#ccc] flex justify-end gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="h-[26px] px-5 bg-gradient-to-b from-white to-[#e4e4e4] hover:from-[#e5f1fb] hover:to-[#cce4f7] border border-[#0078d7] rounded-[2px] font-semibold"
          >
            {editingGroup ? 'Save Group' : 'Create Group'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[26px] px-4 bg-white border border-[#999] hover:bg-[#eee] rounded-[2px]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
