import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { detectRegionalCurrency } from '../core/currency';

interface CurrencySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CurrencySettingsModal: React.FC<CurrencySettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const detected = detectRegionalCurrency();
  const regionalDefaultSymbol = detected.symbol || 'Ksh';
  const regionalDefaultPosition: 'Before' | 'After' = detected.position;

  const initialSettings = settings.currencySettings ?? {
    useRegionalSettings: true,
    currencySymbol: settings.currencySymbol || regionalDefaultSymbol,
    symbolPosition: 'Before',
  };

  const [useRegional, setUseRegional] = useState<boolean>(initialSettings.useRegionalSettings);
  const [customSymbol, setCustomSymbol] = useState<string>(
    initialSettings.currencySymbol || regionalDefaultSymbol
  );
  const [customPosition, setCustomPosition] = useState<'Before' | 'After'>(
    initialSettings.symbolPosition || 'Before'
  );

  useEffect(() => {
    if (isOpen) {
      const cur = settings.currencySettings ?? {
        useRegionalSettings: true,
        currencySymbol: settings.currencySymbol || regionalDefaultSymbol,
        symbolPosition: 'Before',
      };
      setUseRegional(cur.useRegionalSettings);
      setCustomSymbol(cur.currencySymbol || regionalDefaultSymbol);
      setCustomPosition(cur.symbolPosition || 'Before');
    }
  }, [isOpen, settings.currencySettings, settings.currencySymbol]);

  if (!isOpen) return null;

  const effectiveSymbol = useRegional ? regionalDefaultSymbol : customSymbol.trim() || '$';
  const effectivePosition = useRegional ? regionalDefaultPosition : customPosition;

  const previewFormatted =
    effectivePosition === 'Before'
      ? `${effectiveSymbol}100,000.00`
      : `100,000.00 ${effectiveSymbol}`;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      currencySymbol: effectiveSymbol,
      currencySettings: {
        useRegionalSettings: useRegional,
        currencySymbol: effectiveSymbol,
        symbolPosition: effectivePosition,
      },
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setUseRegional(true);
    setCustomSymbol(regionalDefaultSymbol);
    setCustomPosition('Before');
  };

  const handleOpenWindowsRegional = () => {
    try {
      window.open('ms-settings:regionformatting', '_blank');
    } catch {
      // Ignore if protocol is not registered
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 select-none font-sans text-[12px]">
      <div className="relative w-[clamp(500px,38vw,700px)] max-w-[95vw] max-h-[90vh] border border-[#555] bg-[#f0f0f0] shadow-2xl rounded-[1px] flex flex-col overflow-hidden">
        {/* 1. Classic Windows Forms Dialog Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 grid grid-cols-2 gap-0.5">
              <div className="bg-[#0284c7]" />
              <div className="bg-[#e11d48]" />
              <div className="bg-[#16a34a]" />
              <div className="bg-[#f59e0b]" />
            </div>
            <span className="text-[12px] text-[#222]">Currency</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2. Modal Body Content */}
        <div className="p-4 bg-[#f0f0f0] flex-1">
          {/* Top Labels Row: "Select your currency settings" | "Preview" */}
          <div className="grid grid-cols-12 mb-1.5 text-[12px] text-[#111]">
            <div className="col-span-7">Select your currency settings</div>
            <div className="col-span-5 pl-2">Preview</div>
          </div>

          {/* Outer Bordered Container (1:1 with media_1793047901559_7b52f421.png) */}
          <div className="border border-[#7f9db9] bg-white rounded-[1px] grid grid-cols-12 min-h-[250px]">
            {/* Left Column: Radio Options & Inputs */}
            <div className="col-span-7 p-4 border-r border-[#c0c0c0] flex flex-col justify-start">
              {/* Radio 1: Use windows regional settings */}
              <div>
                <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-[#111]">
                  <input
                    type="radio"
                    name="currencyMode"
                    checked={useRegional}
                    onChange={() => setUseRegional(true)}
                    className="h-3.5 w-3.5 accent-[#0078d7]"
                  />
                  <span>Use windows regional settings</span>
                </label>
                <div className="pl-6 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenWindowsRegional}
                    className="text-[11px] text-[#0000ee] underline hover:text-[#0000aa] cursor-pointer"
                  >
                    Open Windows Regional Settings
                  </button>
                </div>
              </div>

              {/* Radio 2: Custom */}
              <div className="mt-5">
                <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-[#111]">
                  <input
                    type="radio"
                    name="currencyMode"
                    checked={!useRegional}
                    onChange={() => setUseRegional(false)}
                    className="h-3.5 w-3.5 accent-[#0078d7]"
                  />
                  <span>Custom</span>
                </label>

                {/* Indented Form Controls */}
                <div className="pl-6 pt-2.5 space-y-2.5">
                  {/* Currency Symbol */}
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className={`text-[11px] shrink-0 ${
                        useRegional ? 'text-[#888]' : 'text-[#111]'
                      }`}
                    >
                      Currency Symbol
                    </label>
                    <input
                      type="text"
                      disabled={useRegional}
                      value={useRegional ? regionalDefaultSymbol : customSymbol}
                      onChange={(e) => setCustomSymbol(e.target.value)}
                      className={`w-[130px] h-[21px] border px-1.5 text-[11px] ${
                        useRegional
                          ? 'border-[#c8c8c8] bg-[#f5f5f5] text-[#888]'
                          : 'border-[#7f9db9] bg-white text-[#111] focus:border-[#0078d7] focus:outline-none'
                      }`}
                    />
                  </div>

                  {/* Symbol Position */}
                  <div className="flex items-center justify-between gap-2">
                    <label
                      className={`text-[11px] shrink-0 ${
                        useRegional ? 'text-[#888]' : 'text-[#111]'
                      }`}
                    >
                      Symbol Position
                    </label>
                    <select
                      disabled={useRegional}
                      value={useRegional ? regionalDefaultPosition : customPosition}
                      onChange={(e) =>
                        setCustomPosition(e.target.value as 'Before' | 'After')
                      }
                      className={`w-[130px] h-[21px] border px-1 text-[11px] ${
                        useRegional
                          ? 'border-[#c8c8c8] bg-[#f5f5f5] text-[#888]'
                          : 'border-[#7f9db9] bg-white text-[#111] focus:border-[#0078d7] focus:outline-none'
                      }`}
                    >
                      <option value="Before">Before</option>
                      <option value="After">After</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Preview Sub-Box */}
            <div className="col-span-5 p-2.5 bg-white flex flex-col">
              <div className="w-full h-full border border-[#404040] bg-white flex flex-col rounded-[1px] overflow-hidden">
                {/* Preview Box Title Bar */}
                <div className="border-b border-[#8a8a8a] bg-gradient-to-b from-[#dedede] to-[#cccccc] px-2 py-0.5 text-[11px] text-[#111] font-normal shrink-0">
                  Preview
                </div>

                {/* Preview Box Body */}
                <div className="p-3 flex-1 bg-white">
                  <div className="text-[28px] font-normal text-[#111] leading-none tracking-tight">
                    {previewFormatted}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Footer Bar */}
          <div className="pt-3.5 flex items-center justify-between select-none">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="text-[11px] text-[#0000ee] underline hover:text-[#0000aa] cursor-pointer"
            >
              Restore Defaults
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] active:from-[#c8e2ff] active:to-[#99cbff] text-[11px] text-[#111] rounded-[1px] shadow-[0_1px_1px_rgba(0,0,0,0.1)] cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e8e8e8] hover:to-[#cecece] text-[11px] text-[#111] rounded-[1px] shadow-[0_1px_1px_rgba(0,0,0,0.1)] cursor-pointer"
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
