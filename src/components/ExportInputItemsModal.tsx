import React, { useState } from 'react';
import { Settings, X } from 'lucide-react';

interface ExportInputItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (format: 'csv' | 'excel', dontAskAgain: boolean) => void;
}

export const ExportInputItemsModal: React.FC<ExportInputItemsModalProps> = ({
  isOpen,
  onClose,
  onExport,
}) => {
  const [selectedFormat, setSelectedFormat] = useState<'csv' | 'excel'>('csv');
  const [dontAskAgain, setDontAskAgain] = useState(false);

  if (!isOpen) return null;

  const handleOk = () => {
    onExport(selectedFormat, dontAskAgain);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 font-sans text-[11px] text-[#111] select-none">
      {/* Modal Dialog Window - Exact Replica of media_1793052889796_85a56b43.png */}
      <div className="w-[clamp(500px,38vw,700px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Export Input Items</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Header Container */}
        <div className="p-3">
          <div className="rounded-[4px] border border-[#c4c4c4] bg-[#e6e6e6] p-4 flex flex-col gap-3">
            <h2 className="text-[20px] font-normal text-[#111] leading-none tracking-tight">
              Export Input Items
            </h2>

            {/* List Box with Selection */}
            <div className="h-[210px] border border-[#7f9db9] bg-white overflow-y-auto">
              {[
                { id: 'csv', label: 'Export Input Items to CSV' },
                { id: 'excel', label: 'Export Input Items to Excel' },
              ].map((item) => {
                const isSelected = selectedFormat === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedFormat(item.id as 'csv' | 'excel')}
                    className={`px-2 py-1 text-[11px] cursor-pointer ${
                      isSelected
                        ? 'bg-[#d9ecff] border border-[#7da2ce] text-[#111]'
                        : 'border border-transparent hover:bg-[#f0f6fc]'
                    }`}
                  >
                    {item.label}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#f0f0f0] border-t border-[#dcdcdc] flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-[11px] text-[#222] cursor-pointer">
            <input
              type="checkbox"
              checked={dontAskAgain}
              onChange={(e) => setDontAskAgain(e.target.checked)}
              className="w-3.5 h-3.5 rounded-[2px] border-[#7f9db9]"
            />
            <span>Don't ask again</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOk}
              className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#efefef] to-[#cccccc] hover:from-[#ffffff] hover:to-[#dcdcdc] text-[11px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer active:from-[#dcdcdc] active:to-[#b8b8b8]"
            >
              Ok
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#efefef] to-[#cccccc] hover:from-[#ffffff] hover:to-[#dcdcdc] text-[11px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer active:from-[#dcdcdc] active:to-[#b8b8b8]"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
