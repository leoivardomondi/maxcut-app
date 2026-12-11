import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, Wrench, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { HardwareItem } from '../core/types';

interface AddHardwareModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: HardwareItem | null;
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

export const AddHardwareModal: React.FC<AddHardwareModalProps> = ({
  isOpen,
  onClose,
  editingItem = null,
}) => {
  const { settings, setHardware, hardwareCatalog } = useProjectStore();

  const [catalogId, setCatalogId] = useState<string>('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [unitDescription, setUnitDescription] = useState('each');
  const [quantity, setQuantity] = useState(1);
  const [unitCost, setUnitCost] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [notes, setNotes] = useState('');
  const [showShortcuts, setShowShortcuts] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const costInputRef = useRef<HTMLInputElement | null>(null);
  const notesInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setCatalogId(editingItem.catalogId || '');
      setName(editingItem.name || '');
      setCode(editingItem.code || '');
      setUnitDescription(editingItem.unitDescription || 'each');
      setQuantity(editingItem.quantity || 1);
      setUnitCost(editingItem.unitCost || 0);
      setSellPrice(editingItem.sellPrice ?? editingItem.unitCost ?? 0);
      setNotes(editingItem.notes || '');
    } else {
      setCatalogId('');
      setName('');
      setCode('');
      setUnitDescription('each');
      setQuantity(1);
      setUnitCost(0);
      setSellPrice(0);
      setNotes('');
    }
    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 50);
  }, [isOpen, editingItem]);

  if (!isOpen) return null;

  const handleSelectCatalog = (id: string) => {
    setCatalogId(id);
    const cat = hardwareCatalog.find((h) => h.id === id);
    if (!cat) return;
    setName(cat.name);
    setCode(cat.code || '');
    setUnitDescription(cat.unitDescription || 'each');
    setUnitCost(cat.costPerUnit);
    setSellPrice(cat.pricePerUnit);
    if (cat.notes) setNotes(cat.notes);
  };

  const handleSave = (keepOpen: boolean) => {
    const finalName = name.trim() || 'Hardware Item';
    const payload: HardwareItem = {
      id: editingItem ? editingItem.id : `hw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      catalogId: catalogId || editingItem?.catalogId,
      name: finalName,
      code: code.trim() || undefined,
      unitDescription: unitDescription.trim() || 'each',
      quantity: Math.max(1, quantity),
      unitCost: Math.max(0, unitCost),
      sellPrice: Math.max(0, sellPrice),
      groupId: editingItem?.groupId,
      enabled: editingItem?.enabled ?? true,
      taxApply1: editingItem?.taxApply1 ?? true,
      taxApply2: editingItem?.taxApply2 ?? false,
      notes: notes.trim() || undefined,
    };

    if (editingItem) {
      setHardware((prev) =>
        prev.map((item) => (item.id === editingItem.id ? payload : item))
      );
      onClose();
    } else {
      setHardware((prev) => [...prev, payload]);
      if (keepOpen) {
        setName('');
        setQuantity(1);
        setNotes('');
        setTimeout(() => {
          nameInputRef.current?.focus();
        }, 30);
      } else {
        onClose();
      }
    }
  };

  const handleGlobalKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && e.shiftKey && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      handleSave(true);
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      handleSave(false);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
  };

  return (
    <div
      onKeyDown={handleGlobalKeyDown}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 select-none font-sans text-[11px] text-[#111]"
    >
      <div className="w-[clamp(500px,38vw,680px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-[#f0f0f0] text-[#111] shadow-[0_8px_28px_rgba(0,0,0,0.38)] overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[11px] text-[#222]">
              {editingItem ? 'Edit Hardware' : 'Add New Hardware'}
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
              {editingItem ? 'Edit Hardware' : 'Add New Hardware'}
            </h2>
            <p className="text-[11px] text-[#222] mt-0.5">
              Fill in the details below to add a new hardware item to your job.
            </p>
          </div>
          <HelpCircle className="w-5 h-5 text-[#1765a6] fill-[#1765a6]/15 cursor-pointer" />
        </div>

        {/* Form Body */}
        <div className="p-4 space-y-2.5 bg-[#f0f0f0]">
          {/* Catalog Picker */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">From Catalog</label>
            <div className="col-span-9">
              <select
                value={catalogId}
                onChange={(e) => handleSelectCatalog(e.target.value)}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              >
                <option value="">-- Custom / Select Hardware Catalog Item --</option>
                {hardwareCatalog.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} {h.code ? `(${h.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Name */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Name</label>
            <div className="relative col-span-9">
              {showShortcuts && (
                <ShortcutBadge label="Enter" className="-top-2.5 left-0.5" />
              )}
              <input
                ref={nameInputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    qtyInputRef.current?.focus();
                    qtyInputRef.current?.select();
                  }
                }}
                placeholder="e.g. 110° Concealed Hinge"
                className="w-full h-[22px] border border-[#0078d7] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
          </div>

          {/* Code & Unit */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">Code / SKU</label>
            <div className="col-span-4">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. HNG-110"
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
            <label className="col-span-2 text-right text-[#111]">Unit</label>
            <div className="col-span-3">
              <input
                type="text"
                value={unitDescription}
                onChange={(e) => setUnitDescription(e.target.value)}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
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
                    costInputRef.current?.focus();
                    costInputRef.current?.select();
                  }
                }}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
          </div>

          {/* Unit Cost & Selling Price */}
          <div className="grid grid-cols-12 items-center gap-3">
            <label className="col-span-3 text-right text-[#111]">
              Cost ({settings.currencySymbol})
            </label>
            <div className="col-span-4">
              <input
                ref={costInputRef}
                type="number"
                step="0.05"
                min={0}
                value={unitCost}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setUnitCost(parseFloat(e.target.value) || 0)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    notesInputRef.current?.focus();
                  }
                }}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
            </div>
            <label className="col-span-2 text-right text-[#111]">
              Price ({settings.currencySymbol})
            </label>
            <div className="col-span-3">
              <input
                type="number"
                step="0.05"
                min={0}
                value={sellPrice}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setSellPrice(parseFloat(e.target.value) || 0)}
                className="w-full h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
              />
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
        </div>

        {/* Bottom Toolbar & Action Buttons */}
        <div className="flex items-center justify-between px-3 py-2 bg-[#f0f0f0] border-t border-[#d8d8d8]">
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
    </div>
  );
};
