import React, { useState } from 'react';
import { MaxCutLogo } from './MaxCutLogo';
import { X } from 'lucide-react';

interface ExportCsvModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (delimiter: string, includeQualifier: boolean, qualifier: string) => void;
  materialType?: 'sheets' | 'edging';
}

export const ExportCsvModal: React.FC<ExportCsvModalProps> = ({
  isOpen,
  onClose,
  onExport,
  materialType = 'sheets',
}) => {
  const [delimiter, setDelimiter] = useState(',');
  const [includeQualifier, setIncludeQualifier] = useState(true);
  const [qualifier, setQualifier] = useState('"');

  if (!isOpen) return null;

  const handleRestoreDefaults = () => {
    setDelimiter(',');
    setIncludeQualifier(true);
    setQualifier('"');
  };

  const handleConfirm = () => {
    onExport(delimiter || ',', includeQualifier, qualifier || '"');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 select-none font-sans text-[11px] text-[#111]">
      {/* Window Frame - 1:1 with Screenshot media_1792968549213_a466b4e6.png */}
      <div className="w-[clamp(500px,38vw,700px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <MaxCutLogo className="w-3.5 h-3.5" />
            <span className="text-[11px] text-[#222]">
              Export {materialType === 'sheets' ? 'Sheet Materials' : 'Edging'} CSV
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 space-y-4">
          <p className="text-[11px] text-[#222]">
            Select how the values will be separated in the exported file.
          </p>

          {/* GroupBox */}
          <div className="border border-[#7a7a7a] bg-[#f0f0f0] rounded-[2px] overflow-hidden">
            <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111]">
              Export CSV
            </div>
            <div className="p-3.5 space-y-3">
              {/* Export Delimiter */}
              <div className="flex items-center gap-3">
                <label className="text-[11px] text-[#111] w-28">Export Delimiter</label>
                <input
                  type="text"
                  maxLength={1}
                  value={delimiter}
                  onChange={(e) => setDelimiter(e.target.value)}
                  className="w-10 h-[22px] border border-[#7a7a7a] bg-white px-1.5 text-center text-[11px] text-[#111] focus:outline-none"
                />
              </div>

              {/* Include Text Qualifier */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeQualifier}
                    onChange={(e) => setIncludeQualifier(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Include Text Qualifier on Export</span>
                </label>

                {/* Text Qualifier Input */}
                <div className="flex items-center gap-3 pl-5">
                  <label className="text-[11px] text-[#111] w-24">Text Qualifier:</label>
                  <input
                    type="text"
                    maxLength={1}
                    disabled={!includeQualifier}
                    value={qualifier}
                    onChange={(e) => setQualifier(e.target.value)}
                    className="w-48 h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none disabled:bg-[#e9e9e9]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="text-[#0055ff] hover:underline cursor-pointer text-[11px]"
            >
              Restore Defaults
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirm}
                className="w-20 h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer"
              >
                Export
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
