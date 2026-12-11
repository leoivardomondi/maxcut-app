import React, { useState } from 'react';
import { Settings, X } from 'lucide-react';

interface ImportInputItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectImportSource: (source: 'cab_master' | 'csv' | 'excel' | 'kd_max_prev61' | 'kd_max_v61' | 'sketchup') => void;
}

const IMPORT_OPTIONS = [
  { id: 'cab_master', label: 'Import from Cab Master' },
  { id: 'csv', label: 'Import from CSV' },
  { id: 'excel', label: 'Import from Excel (xlsx)' },
  { id: 'kd_max_prev61', label: 'Import from KD Max (Poland) pre-v6.1' },
  { id: 'kd_max_v61', label: 'Import from KD Max (Poland) v6.1' },
  { id: 'sketchup', label: 'Import from SketchUp' },
] as const;

export const ImportInputItemsModal: React.FC<ImportInputItemsModalProps> = ({
  isOpen,
  onClose,
  onSelectImportSource,
}) => {
  const [selectedSource, setSelectedSource] = useState<string>(() => {
    try {
      return localStorage.getItem('maxcut_import_last_source') || 'excel';
    } catch {
      return 'excel';
    }
  });
  const [dontAskAgain, setDontAskAgain] = useState(false);

  if (!isOpen) return null;

  const handleSelect = () => {
    try {
      localStorage.setItem('maxcut_import_last_source', selectedSource);
      if (dontAskAgain) {
        localStorage.setItem('maxcut_import_dont_ask_source', selectedSource);
      }
    } catch {
      // ignore storage errors
    }
    onSelectImportSource(selectedSource as any);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 select-none font-sans text-[11px] text-[#111]">
      {/* Window Frame - 1:1 with Screenshot media_1792968424588_5e746412.png */}
      <div className="w-[clamp(500px,38vw,700px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[11px] text-[#222]">Import Input Items</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Gray Header Banner */}
        <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-3.5 py-2 border-b border-[#bebebe]">
          <h2 className="text-[19px] font-normal text-[#111] leading-tight">
            Import Input Items
          </h2>
        </div>

        {/* Content Body */}
        <div className="p-4 space-y-4 bg-[#f0f0f0]">
          {/* Options Box with light blue selection highlight */}
          <div className="h-[220px] border border-[#7a7a7a] bg-white overflow-y-auto">
            {IMPORT_OPTIONS.map((opt) => {
              const isSelected = selectedSource === opt.id;
              return (
                <div
                  key={opt.id}
                  onClick={() => setSelectedSource(opt.id)}
                  onDoubleClick={handleSelect}
                  className={`px-3 py-1.5 cursor-pointer text-[12px] border ${
                    isSelected
                      ? 'bg-[#cde4f7] border-[#7da2ce] text-[#000]'
                      : 'border-transparent hover:bg-[#f0f6fc] text-[#111]'
                  }`}
                >
                  {opt.label}
                </div>
              );
            })}
          </div>

          {/* Footer Bar */}
          <div className="pt-2 flex items-center justify-between">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={dontAskAgain}
                onChange={(e) => setDontAskAgain(e.target.checked)}
                className="w-3.5 h-3.5 rounded-[2px]"
              />
              <span>Don't ask again</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelect}
                className="w-20 h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer"
              >
                Select
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-20 h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer"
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
