import React, { useEffect, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import { LineFillSettings } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface LineFillSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LINE_THICKNESSES = [1, 2, 3, 4, 5, 6, 8, 10];

const DEFAULT_LINE_FILL: LineFillSettings = {
  screenSheetLineThickness: 6,
  screenSheetLineColor: '#000000',
  screenSheetFillColor: '#ffcc00',
  screenEdgingLineThickness: 6,
  screenEdgingLineColor: '#000000',
  screenPanelLineThickness: 6,
  screenPanelLineColor: '#000000',
  screenPanelFillColor: '#f48636',
  screenDisplayCutLines: true,
  screenCutLineColor: '#0066cc',
  screenDisplayGrooveLines: true,
  screenGrooveLineColor: '#00aa44',
  screenDisplayHoles: true,
  screenHoleLineColor: '#7b2cbf',
  printSheetLineThickness: 1,
  printSheetLineColor: '#000000',
  printSheetFillColor: '#ffffff',
  printEdgingLineThickness: 3,
  printEdgingLineColor: '#000000',
  printPanelLineThickness: 3,
  printPanelLineColor: '#000000',
  printPanelFillColor: '#ffffff',
  printDisplayCutLines: true,
  printCutLineColor: '#000000',
  printDisplayGrooveLines: true,
  printGrooveLineColor: '#000000',
  printDisplayHoles: true,
  printHoleLineColor: '#000000',
};

const ColorPickerRow: React.FC<{
  label: string;
  value: string;
  onChange: (hex: string) => void;
}> = ({ label, value, onChange }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="text-[12px] text-[#111] whitespace-nowrap">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          style={{ backgroundColor: value }}
          className="w-[22px] h-[20px] rounded-[2px] border border-[#707070] cursor-pointer shrink-0"
          title={value}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-[22px] h-[22px] border border-[#adadad] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[11px] leading-none flex items-center justify-center rounded-[2px] cursor-pointer"
        >
          ...
        </button>
        <input
          ref={inputRef}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
        />
      </div>
    </div>
  );
};

export const LineFillSettingsModal: React.FC<LineFillSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();
  const [cfg, setCfg] = useState<LineFillSettings>(settings.lineFillSettings || DEFAULT_LINE_FILL);

  useEffect(() => {
    if (isOpen) {
      setCfg({ ...DEFAULT_LINE_FILL, ...(settings.lineFillSettings || {}) });
    }
  }, [isOpen, settings.lineFillSettings]);

  if (!isOpen) return null;

  const renderSection = (prefix: 'screen' | 'print', title: string) => {
    const k = <S extends string>(suffix: S) => `${prefix}${suffix}` as keyof LineFillSettings;
    return (
      <div className="border border-[#444] bg-[#eeeeee]">
        <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px] text-[#111]">
          {title}
        </div>
        <div className="px-3.5 py-2.5 space-y-2">
          {/* Row 1: Sheet Line Thickness | Line Color | Fill Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <div className="flex items-center justify-end gap-2">
              <span className="text-[12px] text-[#111]">Sheet Line Thickness</span>
              <select
                value={cfg[k('SheetLineThickness')] as number}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, [k('SheetLineThickness')]: Number(e.target.value) }))
                }
                className="w-[56px] h-[23px] px-1.5 border border-[#adadad] bg-white text-[12px]"
              >
                {LINE_THICKNESSES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <ColorPickerRow
              label="Line Color"
              value={cfg[k('SheetLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('SheetLineColor')]: v }))}
            />
            <ColorPickerRow
              label="Fill Color"
              value={cfg[k('SheetFillColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('SheetFillColor')]: v }))}
            />
          </div>

          {/* Row 2: Edging Line Thickness | Line Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <div className="flex items-center justify-end gap-2">
              <span className="text-[12px] text-[#111]">Edging Line Thickness</span>
              <select
                value={cfg[k('EdgingLineThickness')] as number}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, [k('EdgingLineThickness')]: Number(e.target.value) }))
                }
                className="w-[56px] h-[23px] px-1.5 border border-[#adadad] bg-white text-[12px]"
              >
                {LINE_THICKNESSES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <ColorPickerRow
              label="Line Color"
              value={cfg[k('EdgingLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('EdgingLineColor')]: v }))}
            />
            <div />
          </div>

          {/* Row 3: Panel Line Thickness | Line Color | Fill Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <div className="flex items-center justify-end gap-2">
              <span className="text-[12px] text-[#111]">Panel Line Thickness</span>
              <select
                value={cfg[k('PanelLineThickness')] as number}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, [k('PanelLineThickness')]: Number(e.target.value) }))
                }
                className="w-[56px] h-[23px] px-1.5 border border-[#adadad] bg-white text-[12px]"
              >
                {LINE_THICKNESSES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <ColorPickerRow
              label="Line Color"
              value={cfg[k('PanelLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('PanelLineColor')]: v }))}
            />
            <ColorPickerRow
              label="Fill Color"
              value={cfg[k('PanelFillColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('PanelFillColor')]: v }))}
            />
          </div>

          {/* Row 4: Display Cut Lines | Cut Line Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <label className="flex items-center justify-end gap-2 cursor-pointer">
              <span className="text-[12px] text-[#111]">Display Cut Lines</span>
              <span className="w-[56px] flex items-center">
                <input
                  type="checkbox"
                  checked={Boolean(cfg[k('DisplayCutLines')])}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, [k('DisplayCutLines')]: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 accent-[#0078d7] cursor-pointer"
                />
              </span>
            </label>
            <ColorPickerRow
              label="Cut Line Color"
              value={cfg[k('CutLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('CutLineColor')]: v }))}
            />
            <div />
          </div>

          {/* Row 5: Display Groove Lines | Groove Line Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <label className="flex items-center justify-end gap-2 cursor-pointer">
              <span className="text-[12px] text-[#111]">Display Groove Lines</span>
              <span className="w-[56px] flex items-center">
                <input
                  type="checkbox"
                  checked={Boolean(cfg[k('DisplayGrooveLines')])}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, [k('DisplayGrooveLines')]: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 accent-[#0078d7] cursor-pointer"
                />
              </span>
            </label>
            <ColorPickerRow
              label="Groove Line Color"
              value={cfg[k('GrooveLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('GrooveLineColor')]: v }))}
            />
            <div />
          </div>

          {/* Row 6: Display Holes | Hole Line Color */}
          <div className="grid grid-cols-[210px_175px_1fr] items-center gap-3">
            <label className="flex items-center justify-end gap-2 cursor-pointer">
              <span className="text-[12px] text-[#111]">Display Holes</span>
              <span className="w-[56px] flex items-center">
                <input
                  type="checkbox"
                  checked={Boolean(cfg[k('DisplayHoles')])}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, [k('DisplayHoles')]: e.target.checked }))
                  }
                  className="w-3.5 h-3.5 accent-[#0078d7] cursor-pointer"
                />
              </span>
            </label>
            <ColorPickerRow
              label="Hole Line Color"
              value={cfg[k('HoleLineColor')] as string}
              onChange={(v) => setCfg((p) => ({ ...p, [k('HoleLineColor')]: v }))}
            />
            <div />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 select-none text-[12px] text-[#111]">
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[3px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#dcdcdc]">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#111]">Line / Fill Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-7 h-6 flex items-center justify-center text-[#333] hover:bg-[#e81123] hover:text-white rounded-[2px] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3 overflow-y-auto max-h-[78vh]">
          {renderSection('screen', 'Screen Line Fill Settings')}
          {renderSection('print', 'Print Line Fill Settings')}
        </div>

        {/* Footer */}
        <div className="px-3.5 py-2.5 flex items-center justify-between bg-[#f0f0f0]">
          <button
            type="button"
            onClick={() => setCfg({ ...DEFAULT_LINE_FILL })}
            className="text-[12px] text-[#0066cc] hover:underline ml-[130px] cursor-pointer"
          >
            Restore Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSettings((prev) => ({ ...prev, lineFillSettings: { ...cfg } }));
                onClose();
              }}
              className="w-[78px] h-[24px] border border-[#adadad] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[2px] cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[78px] h-[24px] border border-[#adadad] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[2px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
