import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DxfExportOptions } from '../core/dxfExporter';

export type MachineExportFormat = 'dxf_generic' | 'dxf_biesse' | 'png';

interface SendToMachineModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (
    format: MachineExportFormat,
    scope: 'all' | 'current',
    dxfOptions: DxfExportOptions
  ) => void;
}

interface DxfLayerConfig {
  key: 'panels' | 'cuts' | 'holes' | 'grooving';
  layer: string;
  prefix: string;
  color: string;
  generate: boolean;
}

const DEFAULT_LAYERS: DxfLayerConfig[] = [
  { key: 'panels', layer: 'Panels', prefix: 'PANELS', color: '#ff0000', generate: true },
  { key: 'cuts', layer: 'Cuts', prefix: 'CUTS', color: '#0000ff', generate: false },
  { key: 'holes', layer: 'Holes', prefix: 'HOLES', color: '#800080', generate: true },
  { key: 'grooving', layer: 'Grooving', prefix: 'GROOVING', color: '#00ff00', generate: true },
];

export const SendToMachineModal: React.FC<SendToMachineModalProps> = ({
  isOpen,
  onClose,
  onExport,
}) => {
  const [fileFormat, setFileFormat] = useState<MachineExportFormat>('dxf_generic');
  const [layoutScope, setLayoutScope] = useState<'all' | 'current'>('all');
  const [exportLegacyDxf, setExportLegacyDxf] = useState(false);
  const [layers, setLayers] = useState<DxfLayerConfig[]>(() =>
    DEFAULT_LAYERS.map((l) => ({ ...l }))
  );

  const handleExport = () => {
    const byKey = Object.fromEntries(layers.map((l) => [l.key, l]));
    const dxfOptions: DxfExportOptions = {
      preset: 'generic',
      legacyDxfLayers: exportLegacyDxf,
      panelsPrefix: byKey.panels.prefix,
      generatePanels: byKey.panels.generate,
      cutsPrefix: byKey.cuts.prefix,
      generateCuts: byKey.cuts.generate,
      holesPrefix: byKey.holes.prefix,
      generateHoles: byKey.holes.generate,
      groovingPrefix: byKey.grooving.prefix,
      generateGrooving: byKey.grooving.generate,
      generateLabels: false,
      generateOffcuts: false,
    };
    onExport(fileFormat, layoutScope, dxfOptions);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        handleExport();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen) return null;

  const handleRestoreDefaults = () => {
    setFileFormat('dxf_generic');
    setLayoutScope('all');
    setExportLegacyDxf(false);
    setLayers(DEFAULT_LAYERS.map((l) => ({ ...l })));
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 font-sans text-[12px] text-[#111] select-none">
      <div className="w-[clamp(520px,40vw,740px)] max-w-[95vw] max-h-[90vh] rounded-[3px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#dcdcdc]">
          <div className="flex items-center gap-2">
            <img
              src="/icons/maxcut/sendtomachine.png"
              alt=""
              className="w-4 h-4 object-contain"
            />
            <span className="text-[12px] text-[#111]">Send to Machine</span>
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

        {/* Main Content */}
        <div className="px-4 pt-3 pb-1">
          <h2 className="text-[22px] font-normal text-[#111] mb-3 leading-tight">
            Send to Machine
          </h2>

          {/* File Format & Layout */}
          <div className="space-y-2 mb-3">
            <div className="flex items-center gap-3">
              <label
                htmlFor="stm-file-format"
                className="w-[72px] shrink-0 text-[12px] text-[#111]"
              >
                File Format
              </label>
              <select
                id="stm-file-format"
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value as MachineExportFormat)}
                className="flex-1 h-[24px] px-1.5 border border-[#adadad] bg-white text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none"
              >
                <option value="dxf_generic">Dxf</option>
              </select>
            </div>

            <div className="flex items-center gap-3">
              <label
                htmlFor="stm-layout-scope"
                className="w-[72px] shrink-0 text-[12px] text-[#111]"
              >
                Layout
              </label>
              <select
                id="stm-layout-scope"
                value={layoutScope}
                onChange={(e) => setLayoutScope(e.target.value as 'all' | 'current')}
                className="flex-1 h-[24px] px-1.5 border border-[#adadad] bg-white text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none"
              >
                <option value="all">All Layouts</option>
                <option value="current">Current Layout</option>
              </select>
            </div>
          </div>

          {/* Dxf Export Settings */}
          <div className="border border-[#b8b8b8] bg-[#f0f0f0]">
            <div className="bg-gradient-to-b from-[#e4e4e4] to-[#cecece] border-b border-[#b8b8b8] px-2.5 py-1 text-[12px] text-[#111]">
              Dxf Export Settings
            </div>

            <div className="p-3">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr>
                    <th className="text-left font-normal pb-1.5 w-[78px]">Layer</th>
                    <th className="text-left font-normal pb-1.5">Layer Name Prefix</th>
                    <th className="text-center font-normal pb-1.5 w-[56px]">Color</th>
                    <th className="text-center font-normal pb-1.5 w-[64px]">Generate</th>
                  </tr>
                </thead>
                <tbody>
                  {layers.map((l, idx) => (
                    <tr key={l.key}>
                      <td className="py-1 pr-2 text-[#111]">{l.layer}</td>
                      <td className="py-1 pr-3">
                        <input
                          type="text"
                          value={l.prefix}
                          onChange={(e) =>
                            setLayers((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, prefix: e.target.value } : x))
                            )
                          }
                          className="w-full h-[23px] px-1.5 border border-[#adadad] bg-white text-[12px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                        />
                      </td>
                      <td className="py-1 text-center">
                        <label className="inline-flex items-center justify-center w-[22px] h-[20px] rounded-[2px] border border-[#707070] cursor-pointer overflow-hidden align-middle"
                          style={{ backgroundColor: l.color }}
                        >
                          <input
                            type="color"
                            value={l.color}
                            onChange={(e) =>
                              setLayers((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x))
                              )
                            }
                            className="opacity-0 w-0 h-0 cursor-pointer"
                          />
                        </label>
                      </td>
                      <td className="py-1 text-center">
                        <input
                          type="checkbox"
                          checked={l.generate}
                          onChange={(e) =>
                            setLayers((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, generate: e.target.checked } : x))
                            )
                          }
                          className="w-3.5 h-3.5 accent-[#0078d7] cursor-pointer align-middle"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-3">
                <label
                  className="inline-flex items-center gap-1.5 text-[12px] text-[#111] cursor-pointer"
                  title="When enabled, exports using legacy layer naming conventions for compatibility with older CAM software"
                >
                  <input
                    type="checkbox"
                    checked={exportLegacyDxf}
                    onChange={(e) => setExportLegacyDxf(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#0078d7] cursor-pointer"
                  />
                  <span>Export Legacy DXF Layers</span>
                </label>
              </div>
            </div>
          </div>

          {/* Machine Integration Info Card */}
          <div className="mt-3 bg-[#dcdcdc] border border-[#c4c4c4] rounded-[3px] px-4 py-3.5 text-[#111]">
            <div className="text-[15px] font-normal mb-2">
              Need a Different Machine Integration?
            </div>
            <p className="text-[12px] leading-[1.45]">
              Our aim is to support a wide range of machine formats including G-code and proprietary formats.
            </p>
            <p className="text-[12px] leading-[1.45] mb-2.5">
              If your CNC, saw, or nesting machine uses a format that we don&apos;t currently support, we&apos;d love to hear from you!
            </p>
            <a
              href="mailto:support@maxcutsoftware.com?subject=Request%20a%20New%20Machine%20File%20Format"
              className="text-[12px] font-semibold underline text-[#111] hover:text-[#0066cc] cursor-pointer"
            >
              Request a New Machine File Format
            </a>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 flex items-center justify-between bg-[#f0f0f0]">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="text-[12px] text-[#0066cc] hover:underline cursor-pointer"
          >
            Restore Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              title="Ctrl+Enter"
              className="min-w-[76px] h-[24px] px-4 border border-[#adadad] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[2px] cursor-pointer"
            >
              Export
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[76px] h-[24px] px-4 border border-[#adadad] bg-[#e1e1e1] hover:bg-[#e5f1fb] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[2px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
