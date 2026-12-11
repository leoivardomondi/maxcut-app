import React, { useRef, useState } from 'react';
import { MaxCutLogo } from './MaxCutLogo';
import { X } from 'lucide-react';

interface ImportCsvModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportFileSelected: (file: File, delimiter: string, qualifier: string) => void;
}

export const ImportCsvModal: React.FC<ImportCsvModalProps> = ({
  isOpen,
  onClose,
  onImportFileSelected,
}) => {
  const [tabChecked, setTabChecked] = useState(false);
  const [semicolonChecked, setSemicolonChecked] = useState(false);
  const [commaChecked, setCommaChecked] = useState(true);
  const [spaceChecked, setSpaceChecked] = useState(false);
  const [useRegionalChecked, setUseRegionalChecked] = useState(true);
  const [otherChecked, setOtherChecked] = useState(false);
  const [otherChar, setOtherChar] = useState('');
  const [qualifier, setQualifier] = useState('"');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleRestoreDefaults = () => {
    setTabChecked(false);
    setSemicolonChecked(false);
    setCommaChecked(true);
    setSpaceChecked(false);
    setUseRegionalChecked(true);
    setOtherChecked(false);
    setOtherChar('');
    setQualifier('"');
  };

  const getEffectiveDelimiter = (): string => {
    if (tabChecked) return '\t';
    if (semicolonChecked) return ';';
    if (spaceChecked) return ' ';
    if (otherChecked && otherChar) return otherChar;
    return ',';
  };

  const handleTriggerImport = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportFileSelected(file, getEffectiveDelimiter(), qualifier || '"');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 select-none font-sans text-[11px] text-[#111]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.txt"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Window Frame - 1:1 with Screenshot media_1792968597028_afc19723.png */}
      <div className="w-[clamp(520px,40vw,740px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <MaxCutLogo className="w-3.5 h-3.5" />
            <span className="text-[11px] text-[#222]">Import CSV</span>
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
            Select Your Import Delimiter Settings
          </p>

          {/* GroupBox */}
          <div className="border border-[#7a7a7a] bg-[#f0f0f0] rounded-[2px] overflow-hidden">
            <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111]">
              Delimiters
            </div>
            <div className="p-3.5 space-y-3.5">
              {/* Checkboxes row */}
              <div className="flex items-center gap-4 flex-wrap text-[11px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tabChecked}
                    onChange={(e) => setTabChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Tab</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={semicolonChecked}
                    onChange={(e) => setSemicolonChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Semicolon</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={commaChecked}
                    onChange={(e) => setCommaChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Comma</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spaceChecked}
                    onChange={(e) => setSpaceChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Space</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useRegionalChecked}
                    onChange={(e) => setUseRegionalChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Use Regional Setting</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={otherChecked}
                    onChange={(e) => setOtherChecked(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Other</span>
                  <input
                    type="text"
                    maxLength={1}
                    value={otherChar}
                    onChange={(e) => {
                      setOtherChar(e.target.value);
                      if (e.target.value) setOtherChecked(true);
                    }}
                    className="w-9 h-[20px] border border-[#7a7a7a] bg-white px-1 text-center"
                  />
                </label>
              </div>

              {/* Text Qualifier Input */}
              <div className="flex items-center gap-3">
                <label className="text-[11px] text-[#111] w-24">Text Qualifier:</label>
                <input
                  type="text"
                  maxLength={1}
                  value={qualifier}
                  onChange={(e) => setQualifier(e.target.value)}
                  className="w-48 h-[22px] border border-[#7a7a7a] bg-white px-2 text-[11px] text-[#111] focus:outline-none"
                />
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
                onClick={handleTriggerImport}
                className="w-20 h-[24px] border border-[#7a7a7a] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#f9f9f9] hover:to-[#e2e2e2] text-[11px] text-[#111] shadow-xs cursor-pointer"
              >
                Import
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
