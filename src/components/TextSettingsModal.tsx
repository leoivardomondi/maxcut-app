import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { TextSettings } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface TextSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TextSettingsModal: React.FC<TextSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const [textConfig, setTextConfig] = useState<TextSettings>(
    settings.textSettings || {
      screenHideDimensionsThatDoNotFit: true,
      screenRotateLabelToLongestSide: true,
      printHideDimensionsThatDoNotFit: true,
      printRotateLabelToLongestSide: true,
      displayLengthBeforeWidth: true,
    }
  );

  useEffect(() => {
    if (isOpen) {
      setTextConfig(
        settings.textSettings || {
          screenHideDimensionsThatDoNotFit: true,
          screenRotateLabelToLongestSide: true,
          printHideDimensionsThatDoNotFit: true,
          printRotateLabelToLongestSide: true,
          displayLengthBeforeWidth: true,
        }
      );
    }
  }, [isOpen, settings.textSettings]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      textSettings: textConfig,
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setTextConfig({
      screenHideDimensionsThatDoNotFit: true,
      screenRotateLabelToLongestSide: true,
      printHideDimensionsThatDoNotFit: true,
      printRotateLabelToLongestSide: true,
      displayLengthBeforeWidth: true,
    });
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792977066943_c8defd91.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Text Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Silver Header Banner */}
        <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[20px] font-normal text-[#111] leading-tight">
              Text Settings
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              Select your text preferences.
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Text Preferences:\n\n' +
                  '• Hide panel dimensions that do not fit: Automatically suppresses dimension labels on small cut pieces where text would overflow the panel boundaries.\n\n' +
                  '• Rotate relative to longest side: Aligns text orientation along the length axis for maximum readability.\n\n' +
                  '• Display length before width: Standardizes formatting convention to Length x Width.'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area */}
        <div className="p-4 bg-[#f0f0f0] flex-1">
          <div className="border border-[#8c8c8c] bg-white rounded-[2px] p-6 space-y-6">
            {/* Section 1: Screen Text Settings */}
            <div>
              <div className="relative flex items-center justify-center mb-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#d8d8d8]" />
                </div>
                <span className="relative bg-white px-3 text-[13px] text-[#111]">
                  Screen Text Settings
                </span>
              </div>
              <div className="space-y-2.5 pl-20">
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className="text-[12px] text-[#111]">
                    Hide panel dimensions that do not fit
                  </span>
                  <input
                    type="checkbox"
                    checked={textConfig.screenHideDimensionsThatDoNotFit}
                    onChange={(e) =>
                      setTextConfig((p) => ({
                        ...p,
                        screenHideDimensionsThatDoNotFit: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className="text-[12px] text-[#111]">
                    Panel label should rotate relative to the longest side
                  </span>
                  <input
                    type="checkbox"
                    checked={textConfig.screenRotateLabelToLongestSide}
                    onChange={(e) =>
                      setTextConfig((p) => ({
                        ...p,
                        screenRotateLabelToLongestSide: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Print Text Settings */}
            <div>
              <div className="relative flex items-center justify-center mb-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#d8d8d8]" />
                </div>
                <span className="relative bg-white px-3 text-[13px] text-[#111]">
                  Print Text Settings
                </span>
              </div>
              <div className="space-y-2.5 pl-20">
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className="text-[12px] text-[#111]">
                    Hide panel dimensions that do not fit
                  </span>
                  <input
                    type="checkbox"
                    checked={textConfig.printHideDimensionsThatDoNotFit}
                    onChange={(e) =>
                      setTextConfig((p) => ({
                        ...p,
                        printHideDimensionsThatDoNotFit: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className="text-[12px] text-[#111]">
                    Panel label should rotate relative to the longest side
                  </span>
                  <input
                    type="checkbox"
                    checked={textConfig.printRotateLabelToLongestSide}
                    onChange={(e) =>
                      setTextConfig((p) => ({
                        ...p,
                        printRotateLabelToLongestSide: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: General Text Settings */}
            <div>
              <div className="relative flex items-center justify-center mb-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#d8d8d8]" />
                </div>
                <span className="relative bg-white px-3 text-[13px] text-[#111]">
                  General Text Settings
                </span>
              </div>
              <div className="space-y-2.5 pl-20">
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className="text-[12px] text-[#111]">
                    Display length before width
                  </span>
                  <input
                    type="checkbox"
                    checked={textConfig.displayLengthBeforeWidth}
                    onChange={(e) =>
                      setTextConfig((p) => ({
                        ...p,
                        displayLengthBeforeWidth: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dialog Footer */}
        <div className="bg-white px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="text-[#0066cc] text-[12px] hover:underline cursor-pointer"
          >
            Restore Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] active:bg-[#cce8ff] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] active:bg-[#cce8ff] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
