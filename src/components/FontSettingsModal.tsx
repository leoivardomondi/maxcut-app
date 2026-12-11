import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { FontSettings } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface FontSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FONT_SIZES = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 42, 48, 54, 60, 72,
];

export const FontSettingsModal: React.FC<FontSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const [fontConfig, setFontConfig] = useState<FontSettings>(
    settings.fontSettings || {
      screenPanelFontSize: 48,
      screenPanelDimFontSize: 42,
      screenSheetDimFontSize: 42,
      screenFontColor: '#000000',
      printPanelFontSize: 30,
      printPanelDimFontSize: 26,
      printSheetDimFontSize: 26,
      printFontColor: '#000000',
    }
  );

  useEffect(() => {
    if (isOpen) {
      setFontConfig(
        settings.fontSettings || {
          screenPanelFontSize: 48,
          screenPanelDimFontSize: 42,
          screenSheetDimFontSize: 42,
          screenFontColor: '#000000',
          printPanelFontSize: 30,
          printPanelDimFontSize: 26,
          printSheetDimFontSize: 26,
          printFontColor: '#000000',
        }
      );
    }
  }, [isOpen, settings.fontSettings]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      fontSettings: fontConfig,
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setFontConfig({
      screenPanelFontSize: 48,
      screenPanelDimFontSize: 42,
      screenSheetDimFontSize: 42,
      screenFontColor: '#000000',
      printPanelFontSize: 30,
      printPanelDimFontSize: 26,
      printSheetDimFontSize: 26,
      printFontColor: '#000000',
    });
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792977013926_d89aee44.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Font Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Main Content Area - Two Group Boxes */}
        <div className="p-3 bg-[#f0f0f0] space-y-3 flex-1 overflow-y-auto">
          {/* Box 1: Screen Font Settings */}
          <div className="border border-[#8c8c8c] bg-white rounded-[2px] overflow-hidden">
            <div className="bg-gradient-to-b from-[#e8e8e8] to-[#d8d8d8] px-2 py-1 border-b border-[#a0a0a0] text-[12px] text-[#111]">
              Screen Font Settings
            </div>
            <div className="p-3 space-y-2.5">
              {/* Row 1: Panel Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Panel Font Size
                </span>
                <select
                  value={fontConfig.screenPanelFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      screenPanelFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.screenFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, screenFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
                  />
                </div>
              </div>

              {/* Row 2: Panel Dimension Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Panel Dimension Font Size
                </span>
                <select
                  value={fontConfig.screenPanelDimFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      screenPanelDimFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.screenFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, screenFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
                  />
                </div>
              </div>

              {/* Row 3: Sheet Dimension Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Sheet Dimension Font Size
                </span>
                <select
                  value={fontConfig.screenSheetDimFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      screenSheetDimFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.screenFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, screenFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Box 2: Print Font Settings */}
          <div className="border border-[#8c8c8c] bg-white rounded-[2px] overflow-hidden">
            <div className="bg-gradient-to-b from-[#e8e8e8] to-[#d8d8d8] px-2 py-1 border-b border-[#a0a0a0] text-[12px] text-[#111]">
              Print Font Settings
            </div>
            <div className="p-3 space-y-2.5">
              {/* Row 1: Panel Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Panel Font Size
                </span>
                <select
                  value={fontConfig.printPanelFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      printPanelFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.printFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, printFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
                  />
                </div>
              </div>

              {/* Row 2: Panel Dimension Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Panel Dimension Font Size
                </span>
                <select
                  value={fontConfig.printPanelDimFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      printPanelDimFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.printFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, printFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
                  />
                </div>
              </div>

              {/* Row 3: Sheet Dimension Font Size */}
              <div className="flex items-center justify-between">
                <span className="w-52 text-right pr-3 text-[12px] text-[#111]">
                  Sheet Dimension Font Size
                </span>
                <select
                  value={fontConfig.printSheetDimFontSize}
                  onChange={(e) =>
                    setFontConfig((p) => ({
                      ...p,
                      printSheetDimFontSize: Number(e.target.value),
                    }))
                  }
                  className="flex-1 max-w-[280px] border border-[#a0a0a0] bg-white px-2 py-0.5 text-[12px] text-[#111] rounded-[2px] outline-none"
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 pl-4 w-36">
                  <span className="text-[12px] text-[#111]">Font Color</span>
                  <input
                    type="color"
                    value={fontConfig.printFontColor}
                    onChange={(e) => setFontConfig((p) => ({ ...p, printFontColor: e.target.value }))}
                    className="w-6 h-5 border border-[#555] rounded-[2px] cursor-pointer"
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
