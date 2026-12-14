import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, PlusCircle, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';
import { EdgingInputItem, EdgingMaterial } from '../core/types';
import { MaterialSelectorModal, MaterialSelectorTarget } from './MaterialSelectorModal';
import { loadPanelNameHistory, recordPanelNameHistory } from '../core/panelNameHistory';
import { NameHistoryInput } from './NameHistoryInput';

interface AddEdgingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenMaterialsManager: (tab: 'sheets' | 'edging' | 'settings') => void;
  editingItem?: EdgingInputItem | null;
}

const ShortcutBadge: React.FC<{ label: string; className?: string }> = ({
  label,
  className = '',
}) => (
  <span
    className={`pointer-events-none absolute z-40 whitespace-nowrap rounded-[2px] border border-[#8c8c00] bg-[#ffff66] px-1 py-[0.5px] text-[10px] font-bold leading-tight text-[#111] shadow-[1px_1px_2px_rgba(0,0,0,0.3)] ${className}`}
  >
    {label}
  </span>
);

export const AddEdgingModal: React.FC<AddEdgingModalProps> = ({
  isOpen,
  onClose,
  onOpenMaterialsManager,
  editingItem = null,
}) => {
  const {
    unit,
    edgingMaterials,
    setEdgingItems,
  } = useProjectStore();

  const [name, setName] = useState('');
  const [nameHistory, setNameHistory] = useState<string[]>(() => loadPanelNameHistory());
  const [lengthText, setLengthText] = useState('0 mm');
  const [quantity, setQuantity] = useState(1);
  const [edgingMaterialId, setEdgingMaterialId] = useState('');
  const [materialInputText, setMaterialInputText] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const [machiningCharge, setMachiningCharge] = useState('<None>');
  const [notes, setNotes] = useState('');

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [tagText, setTagText] = useState('');

  // Yellow keyboard shortcut badges toggle (hidden by default until user clicks keyboard icon)
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Material Selector submodal
  const [selectorTarget, setSelectorTarget] = useState<MaterialSelectorTarget | null>(null);

  // Field refs for Enter key progression
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const lengthInputRef = useRef<HTMLInputElement | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const materialInputRef = useRef<HTMLInputElement | null>(null);
  const dropdownListRef = useRef<HTMLDivElement | null>(null);
  const machiningSelectRef = useRef<HTMLSelectElement | null>(null);
  const notesInputRef = useRef<HTMLInputElement | null>(null);

  const suffix = unit === 'mm' ? ' mm' : unit === 'cm' ? ' cm' : '"';

  useEffect(() => {
    if (!isOpen) return;

    setNameHistory(loadPanelNameHistory());

    if (editingItem) {
      setName(editingItem.name || '');
      setLengthText(formatDimension(editingItem.length, unit, true));
      setQuantity(editingItem.quantity || 1);
      setEdgingMaterialId(editingItem.edgingMaterialId || '');
      const matched = edgingMaterials.find((m) => m.id === editingItem.edgingMaterialId);
      setMaterialInputText(matched ? matched.name : '');
      setMachiningCharge(editingItem.machiningCharge || '<None>');
      setNotes(editingItem.notes || '');
    } else {
      setName('');
      setLengthText(`0${suffix}`);
      setQuantity(1);
      setEdgingMaterialId('');
      setMaterialInputText('');
      setMachiningCharge('<None>');
      setNotes('');
    }
    setIsDropdownOpen(false);
    setHighlightedIndex(0);

    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 50);
  }, [isOpen, editingItem, unit, suffix, edgingMaterials]);

  // Filtered materials based on active typing in Edging Material field
  const filteredMaterials = useMemo(() => {
    const q = materialInputText.trim().toLowerCase();
    if (!q) return edgingMaterials;
    return edgingMaterials.filter((m) =>
      m.name.toLowerCase().includes(q)
    );
  }, [edgingMaterials, materialInputText]);

  if (!isOpen) return null;

  const parsedLengthInches = parseDimension(lengthText, unit);
  const isLengthInvalid = !parsedLengthInches || parsedLengthInches <= 0;
  const isMaterialInvalid = !edgingMaterialId || edgingMaterialId.trim() === '';

  const handleSelectMaterial = (mat: EdgingMaterial) => {
    setEdgingMaterialId(mat.id);
    setMaterialInputText(mat.name);
    setIsDropdownOpen(false);
    machiningSelectRef.current?.focus();
  };

  const handleSave = (keepOpen: boolean) => {
    const parsedLen = parseDimension(lengthText, unit);
    if (!parsedLen || parsedLen <= 0) {
      lengthInputRef.current?.focus();
      lengthInputRef.current?.select();
      return;
    }

    if (!edgingMaterialId) {
      materialInputRef.current?.focus();
      setIsDropdownOpen(true);
      return;
    }

    const mat = edgingMaterials.find((m) => m.id === edgingMaterialId);
    const finalName = name.trim() || (mat ? mat.name : 'Edging');

    const newItem: EdgingInputItem = {
      id: editingItem ? editingItem.id : `edging-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      length: parsedLen,
      quantity: Math.max(1, quantity),
      edgingMaterialId,
      machiningCharge: machiningCharge !== '<None>' ? machiningCharge : undefined,
      notes: notes.trim() || undefined,
    };

    if (name.trim()) {
      setNameHistory(recordPanelNameHistory(name.trim()));
    }

    if (editingItem) {
      setEdgingItems((prev) =>
        prev.map((item) => (item.id === editingItem.id ? newItem : item))
      );
      onClose();
    } else {
      setEdgingItems((prev) => [...prev, newItem]);
      if (keepOpen) {
        setName('');
        setLengthText(`0${suffix}`);
        setQuantity(1);
        setNotes('');
        setEdgingMaterialId('');
        setMaterialInputText('');
        setTimeout(() => {
          nameInputRef.current?.focus();
        }, 30);
      } else {
        onClose();
      }
    }
  };

  const handleGlobalKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (selectorTarget) return; // let submodal handle its own keys

    // Ctrl+Shift+Enter -> Add Another
    if (e.key === 'Enter' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      handleSave(true);
      return;
    }

    // Ctrl+Enter -> Add
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      handleSave(false);
      return;
    }

    // Escape -> Cancel
    if (e.key === 'Escape') {
      if (isDropdownOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsDropdownOpen(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
  };

  const selectedMat = edgingMaterials.find((m) => m.id === edgingMaterialId);

  return (
    <div
      onKeyDown={handleGlobalKeyDown}
      className="fixed inset-0 z-50 flex items-center justify-center bg-transparent select-none font-sans text-[11px] text-[#111]"
    >
      {/* Dialog Frame - matches Screenshot media_1792964285489_49d404e3.png & media_1792965654797_92936c92.png */}
      <div className="w-[clamp(560px,42vw,760px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[8px] border border-[#a8a8a8] bg-[#f0f0f0] text-[#111] shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <PlusCircle className="w-3.5 h-3.5 text-[#389810] fill-[#dcfce7]" />
            <span className="text-[11px] text-[#222]">
              {editingItem ? 'Edit Edging' : 'Add New Edging'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Gray Header Banner */}
        <div className="flex items-center justify-between bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-3.5 py-2 border-b border-[#bebebe]">
          <div>
            <h2 className="text-[19px] font-normal text-[#111] leading-tight">
              {editingItem ? 'Edit Edging' : 'Add New Edging'}
            </h2>
            <p className="text-[11px] text-[#222] mt-0.5">
              Fill in the details below to add a new item to your job.
            </p>
          </div>
          <HelpCircle className="w-5 h-5 text-[#1765a6] fill-[#1765a6]/15 cursor-pointer" />
        </div>

        {/* Form Body */}
        <div className="p-4 space-y-2 bg-[#f0f0f0]">
          {/* Name */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Name</label>
            <div className="relative col-span-9">
              {showShortcuts && (
                <ShortcutBadge label="Enter" className="-top-2.5 left-0.5" />
              )}
              <NameHistoryInput
                inputRef={nameInputRef}
                value={name}
                onChange={setName}
                history={nameHistory}
                onHistoryChange={setNameHistory}
                onEnterNext={() => {
                  lengthInputRef.current?.focus();
                  lengthInputRef.current?.select();
                }}
                className="w-full h-[22px] border border-[#0078d7] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
          </div>

          {/* Length */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Length</label>
            <div className="col-span-9">
              <input
                ref={lengthInputRef}
                type="text"
                value={lengthText}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setLengthText(e.target.value)}
                onBlur={() => {
                  const p = parseDimension(lengthText, unit);
                  setLengthText(formatDimension(p ?? 0, unit, true));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const p = parseDimension(lengthText, unit);
                    setLengthText(formatDimension(p ?? 0, unit, true));
                    qtyInputRef.current?.focus();
                    qtyInputRef.current?.select();
                  }
                }}
                className={`w-full h-[22px] px-2 text-[11px] focus:outline-none ${
                  isLengthInvalid
                    ? 'border border-[#cc0000] bg-[#ff0000] text-black font-normal'
                    : 'border border-[#7a7a7a] bg-white text-[#111]'
                }`}
              />
            </div>
          </div>

          {/* Quantity */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Quantity</label>
            <div className="col-span-9">
              <input
                ref={qtyInputRef}
                type="number"
                min={1}
                value={quantity}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    materialInputRef.current?.focus();
                    materialInputRef.current?.select();
                  }
                }}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
          </div>

          {/* Edging Material Combobox - Editable & actively searches/prefills (Matches Screenshot 2!) */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Edging Material</label>
            <div className="col-span-9 flex items-center gap-1">
              <div className="relative flex-1">
                <input
                  ref={materialInputRef}
                  type="text"
                  value={materialInputText}
                  onChange={(e) => {
                    const text = e.target.value;
                    setMaterialInputText(text);
                    setIsDropdownOpen(true);
                    setHighlightedIndex(0);

                    // Check exact match
                    const matched = edgingMaterials.find(
                      (m) => m.name.toLowerCase() === text.trim().toLowerCase()
                    );
                    if (matched) {
                      setEdgingMaterialId(matched.id);
                    } else {
                      setEdgingMaterialId('');
                    }
                  }}
                  onFocus={() => {
                    if (!materialInputText) {
                      setIsDropdownOpen(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (!isDropdownOpen) {
                        setIsDropdownOpen(true);
                        return;
                      }
                      setHighlightedIndex((prev) =>
                        Math.min(filteredMaterials.length - 1, prev + 1)
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIndex((prev) => Math.max(0, prev - 1));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isDropdownOpen && filteredMaterials[highlightedIndex]) {
                        handleSelectMaterial(filteredMaterials[highlightedIndex]);
                      } else if (edgingMaterialId) {
                        machiningSelectRef.current?.focus();
                      } else if (filteredMaterials.length > 0) {
                        handleSelectMaterial(filteredMaterials[0]);
                      }
                    } else if (e.key === 'Escape') {
                      setIsDropdownOpen(false);
                    }
                  }}
                  className={`w-full h-[22px] px-2 pr-6 text-[11px] focus:outline-none ${
                    isMaterialInvalid
                      ? 'border border-[#cc0000] bg-[#ff0000] text-black font-normal'
                      : 'border border-[#7a7a7a] bg-white text-[#111]'
                  }`}
                />

                {/* Dropdown trigger arrow button on the right of the input (Matches Screenshot 2) */}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setIsDropdownOpen((v) => !v)}
                  className={`absolute right-0 top-0 bottom-0 w-[20px] flex items-center justify-center border-l cursor-pointer ${
                    isMaterialInvalid
                      ? 'border-[#7a7a7a] bg-[#cde4f7] hover:bg-[#b5d7f3] text-[#111]'
                      : 'border-[#7a7a7a] bg-[#e1e1e1] hover:bg-[#d5d5d5] text-[#222]'
                  }`}
                >
                  <span className="text-[8px] leading-none">▼</span>
                </button>

                {/* Autocomplete / Dropdown list (Matches Screenshot 2 exactly!) */}
                {isDropdownOpen && (
                  <div
                    ref={dropdownListRef}
                    className="absolute left-0 top-full mt-0.5 z-50 w-full max-h-[220px] overflow-y-auto border border-[#8e8f8f] bg-white shadow-[2px_4px_10px_rgba(0,0,0,0.3)] py-0.5 text-[11px] text-[#111]"
                  >
                    {filteredMaterials.length === 0 ? (
                      <div className="px-2.5 py-1 text-[#888] italic">No matching edging materials</div>
                    ) : (
                      filteredMaterials.map((mat, idx) => {
                        const isHighlighted = idx === highlightedIndex;
                        const isSelected = mat.id === edgingMaterialId;
                        return (
                          <div
                            key={mat.id}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => handleSelectMaterial(mat)}
                            className={`px-2 py-1 cursor-pointer flex items-center justify-between ${
                              isHighlighted
                                ? 'bg-[#b5d7f3] text-[#000]'
                                : isSelected
                                ? 'bg-[#dceaf7] text-[#000]'
                                : 'hover:bg-[#f0f6fc]'
                            }`}
                          >
                            <span>{mat.name}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* [...] Button to open MaterialSelectorModal */}
              <button
                type="button"
                onClick={() =>
                  setSelectorTarget({
                    type: 'edging',
                    context: 'Edging Material',
                  })
                }
                title="Select Material..."
                className="w-[23px] h-[22px] shrink-0 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[11px] font-bold text-[#111] flex items-center justify-center cursor-pointer shadow-xs"
              >
                ...
              </button>
            </div>
          </div>

          {/* Machining Charge */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Machining Charge</label>
            <div className="col-span-9 relative">
              <select
                ref={machiningSelectRef}
                value={machiningCharge}
                onChange={(e) => setMachiningCharge(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    notesInputRef.current?.focus();
                  }
                }}
                className="w-full h-[22px] appearance-none border border-[#7a7a7a] bg-white px-2 pr-6 text-[11px] text-[#111] focus:outline-none cursor-pointer"
              >
                <option value="<None>">&lt;None&gt;</option>
                <option value="Edge Trimming">Edge Trimming</option>
                <option value="Corner Rounding">Corner Rounding</option>
                <option value="Bevel Cut">Bevel Cut</option>
              </select>
              <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-[20px] flex items-center justify-center border-l border-[#7a7a7a] bg-[#e1e1e1] text-[#222]">
                <span className="text-[8px]">▼</span>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Notes</label>
            <div className="col-span-9">
              <input
                ref={notesInputRef}
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSave(false);
                  }
                }}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
          </div>

          {/* Advanced Button - Aligned with input fields in col-span-9 (Matches Screenshot 1 & 2!) */}
          <div className="grid grid-cols-12 items-center gap-3 pt-0.5">
            <div className="col-span-3" />
            <div className="col-span-9">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer flex items-center justify-center"
              >
                Advanced
              </button>
              {showAdvanced && (
                <div className="mt-1.5 p-2 border border-[#b0b0b0] bg-white space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span>Wastage Allowance (%):</span>
                    <input
                      type="number"
                      defaultValue={selectedMat?.wastagePercent || 0}
                      className="w-20 border border-[#7a7a7a] px-1 py-0.5 text-right"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Cost Override ({unit}):</span>
                    <input
                      type="number"
                      step="0.05"
                      defaultValue={selectedMat?.costPerFoot || 0}
                      className="w-20 border border-[#7a7a7a] px-1 py-0.5 text-right"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Edging Material Tags Button - Aligned with input fields in col-span-9 (Matches Screenshot 1 & 2!) */}
          <div className="grid grid-cols-12 items-center gap-3">
            <div className="col-span-3" />
            <div className="col-span-9">
              <button
                type="button"
                onClick={() => setShowTags(!showTags)}
                className="w-full h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer flex items-center justify-center"
              >
                Edging Material Tags
              </button>
              {showTags && (
                <div className="mt-1.5 p-2 border border-[#b0b0b0] bg-white space-y-1.5 text-[11px]">
                  <div>Add custom tags for this edging item:</div>
                  <input
                    type="text"
                    value={tagText}
                    onChange={(e) => setTagText(e.target.value)}
                    placeholder="e.g. Front Edging, 1mm Tape, PVC"
                    className="w-full border border-[#7a7a7a] px-1.5 py-0.5"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Toolbar & Action Buttons */}
        <div className="flex items-center justify-between px-3 py-2 bg-[#f0f0f0] border-t border-[#d8d8d8]">
          {/* Bottom Left: Keyboard Icon Button to Toggle Shortcuts (Matches Image 1 & Image 3!) */}
          <button
            type="button"
            onClick={() => setShowShortcuts(!showShortcuts)}
            title="Toggle Keyboard Shortcuts Overlay"
            className={`w-[26px] h-[22px] border flex items-center justify-center cursor-pointer transition ${
              showShortcuts
                ? 'border-[#0078d7] bg-[#cfe5fc]'
                : 'border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:bg-[#e8e8e8]'
            }`}
          >
            <svg viewBox="0 0 16 12" className="w-3.5 h-3 text-[#222]">
              <rect
                x="1"
                y="1"
                width="14"
                height="10"
                rx="1"
                fill="#4a90e2"
                stroke="#2a60a0"
                strokeWidth="1"
              />
              <rect x="3" y="3" width="1.5" height="1.5" fill="#ffffff" />
              <rect x="5.5" y="3" width="1.5" height="1.5" fill="#ffffff" />
              <rect x="8" y="3" width="1.5" height="1.5" fill="#ffffff" />
              <rect x="10.5" y="3" width="2.5" height="1.5" fill="#ffffff" />
              <rect x="3" y="5.5" width="2" height="1.5" fill="#ffffff" />
              <rect x="6" y="5.5" width="4" height="1.5" fill="#ffffff" />
              <rect x="11" y="5.5" width="2" height="1.5" fill="#ffffff" />
              <rect x="4" y="8" width="8" height="1.5" fill="#ffffff" />
            </svg>
          </button>

          {/* Bottom Right: Action Buttons */}
          <div className="flex items-center gap-2">
            {!editingItem && (
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="relative w-[88px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
              >
                {showShortcuts && (
                  <ShortcutBadge
                    label="Ctrl+Shift+Enter"
                    className="-top-2.5 left-1/2 -translate-x-1/2"
                  />
                )}
                Add Another
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSave(false)}
              className="relative w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[11px] text-[#111] cursor-pointer"
            >
              {showShortcuts && (
                <ShortcutBadge
                  label="Ctrl+Enter"
                  className="-top-2.5 left-1/2 -translate-x-1/2"
                />
              )}
              {editingItem ? 'Save' : 'Add'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="relative w-[76px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] cursor-pointer"
            >
              {showShortcuts && (
                <ShortcutBadge
                  label="Esc"
                  className="-top-2.5 left-1/2 -translate-x-1/2"
                />
              )}
              Cancel
            </button>
          </div>
        </div>
      </div>

      {/* Material Selector Submodal */}
      <MaterialSelectorModal
        target={selectorTarget}
        currentSelectedId={edgingMaterialId}
        onSelect={(id) => {
          setEdgingMaterialId(id);
          const matched = edgingMaterials.find((m) => m.id === id);
          if (matched) setMaterialInputText(matched.name);
          setSelectorTarget(null);
        }}
        onClose={() => setSelectorTarget(null)}
        onOpenMaterialsManager={(tab) => onOpenMaterialsManager(tab)}
      />
    </div>
  );
};
