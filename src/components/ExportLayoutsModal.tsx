import React, { useState } from 'react';
import { Settings, X } from 'lucide-react';

interface ExportLayoutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (
    format: 'png' | 'dxf',
    scope: 'all' | 'current',
    dxfOptions?: {
      panelsPrefix: string;
      generatePanels: boolean;
      cutsPrefix: string;
      generateCuts: boolean;
      holesPrefix: string;
      generateHoles: boolean;
      groovingPrefix: string;
      generateGrooving: boolean;
      legacyDxf: boolean;
    }
  ) => void;
}

interface DxfLayerConfig {
  layer: string;
  prefix: string;
  color: string;
  generate: boolean;
}

export const ExportLayoutsModal: React.FC<ExportLayoutsModalProps> = ({
  isOpen,
  onClose,
  onExport,
}) => {
  const [fileFormat, setFileFormat] = useState<'png' | 'dxf'>('dxf');
  const [layoutScope, setLayoutScope] = useState<'all' | 'current'>('all');
  const [exportLegacyDxf, setExportLegacyDxf] = useState(false);

  const [layers, setLayers] = useState<DxfLayerConfig[]>([
    { layer: 'Panels', prefix: 'PANELS', color: '#ff0000', generate: true },
    { layer: 'Cuts', prefix: 'CUTS', color: '#0000ff', generate: false },
    { layer: 'Holes', prefix: 'HOLES', color: '#800080', generate: true },
    { layer: 'Grooving', prefix: 'GROOVING', color: '#00ff00', generate: true },
  ]);

  if (!isOpen) return null;

  const handleRestoreDefaults = () => {
    setFileFormat('dxf');
    setLayoutScope('all');
    setExportLegacyDxf(false);
    setLayers([
      { layer: 'Panels', prefix: 'PANELS', color: '#ff0000', generate: true },
      { layer: 'Cuts', prefix: 'CUTS', color: '#0000ff', generate: false },
      { layer: 'Holes', prefix: 'HOLES', color: '#800080', generate: true },
      { layer: 'Grooving', prefix: 'GROOVING', color: '#00ff00', generate: true },
    ]);
  };

  const handleExport = () => {
    const panelsCfg = layers.find((l) => l.layer === 'Panels');
    const cutsCfg = layers.find((l) => l.layer === 'Cuts');
    const holesCfg = layers.find((l) => l.layer === 'Holes');
    const groovingCfg = layers.find((l) => l.layer === 'Grooving');

    onExport(fileFormat, layoutScope, {
      panelsPrefix: panelsCfg?.prefix || 'PANELS',
      generatePanels: panelsCfg?.generate ?? true,
      cutsPrefix: cutsCfg?.prefix || 'CUTS',
      generateCuts: cutsCfg?.generate ?? false,
      holesPrefix: holesCfg?.prefix || 'HOLES',
      generateHoles: holesCfg?.generate ?? true,
      groovingPrefix: groovingCfg?.prefix || 'GROOVING',
      generateGrooving: groovingCfg?.generate ?? true,
      legacyDxf: exportLegacyDxf,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 font-sans text-[11px] text-[#111] select-none">
      {/* Modal Dialog Window - Exact Replica of media_1793053649877_6b893e4b.png */}
      <div className="w-[clamp(520px,40vw,740px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8]">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Export Layouts</span>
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
        <div className="p-3">
          <div className="rounded-[4px] border border-[#c4c4c4] bg-[#e6e6e6] p-4 flex flex-col gap-3 min-h-[260px]">
            <h2 className="text-[20px] font-normal text-[#111] leading-none tracking-tight pb-1">
              Export Layouts
            </h2>

            {/* Top Form Rows */}
            <div className="space-y-2">
              <div className="flex items-center gap-4">
                <label className="w-20 text-right text-[11px] text-[#111]">
                  File Format
                </label>
                <div className="flex-1">
                  <select
                    value={fileFormat}
                    onChange={(e) => setFileFormat(e.target.value as 'png' | 'dxf')}
                    className="w-full h-[22px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  >
                    <option value="dxf">Dxf</option>
                    <option value="png">Png</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <label className="w-20 text-right text-[11px] text-[#111]">
                  Layout
                </label>
                <div className="flex-1">
                  <select
                    value={layoutScope}
                    onChange={(e) =>
                      setLayoutScope(e.target.value as 'all' | 'current')
                    }
                    className="w-full h-[22px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  >
                    <option value="all">All Layouts</option>
                    <option value="current">Current Layout</option>
                  </select>
                </div>
              </div>
            </div>

            {/* DXF Export Settings Section (Only shown when File Format === 'dxf') */}
            {fileFormat === 'dxf' && (
              <div className="mt-1 space-y-1.5">
                <div className="bg-gradient-to-b from-[#f0f0f0] to-[#dbdbdb] border-y border-[#c5c5c5] px-2 py-0.5 text-[11px] text-[#333]">
                  Dxf Export Settings
                </div>

                {/* Layers Table */}
                <div className="border border-[#7f9db9] bg-white overflow-hidden">
                  <div className="grid grid-cols-12 border-b border-[#d4d4d4] bg-[#f5f5f5] text-[11px] font-normal text-[#111] py-0.5">
                    <div className="col-span-3 px-2">Layer</div>
                    <div className="col-span-5 px-2">Layer Name Prefix</div>
                    <div className="col-span-2 px-2 text-center">Color</div>
                    <div className="col-span-2 px-2 text-center">Generate</div>
                  </div>

                  <div className="divide-y divide-[#ececec] text-[11px] text-[#111]">
                    {layers.map((layer, idx) => (
                      <div
                        key={layer.layer}
                        className="grid grid-cols-12 items-center py-1 hover:bg-[#f8f9fa]"
                      >
                        <div className="col-span-3 px-2">{layer.layer}</div>
                        <div className="col-span-5 px-2">
                          <input
                            type="text"
                            value={layer.prefix}
                            onChange={(e) => {
                              const val = e.target.value;
                              setLayers((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, prefix: val } : l
                                )
                              );
                            }}
                            className="w-full h-[20px] border border-[#7f9db9] px-1.5 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                          />
                        </div>
                        <div className="col-span-2 flex justify-center">
                          <span
                            className="w-4 h-4 rounded-[2px] border border-[#333] shadow-2xs"
                            style={{ backgroundColor: layer.color }}
                          />
                        </div>
                        <div className="col-span-2 flex justify-center">
                          <input
                            type="checkbox"
                            checked={layer.generate}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setLayers((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, generate: checked } : l
                                )
                              );
                            }}
                            className="w-3.5 h-3.5 rounded-[2px] border-[#7f9db9]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Export Legacy DXF Layers Checkbox */}
                <label className="flex items-center gap-1.5 pt-1 text-[11px] text-[#222] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportLegacyDxf}
                    onChange={(e) => setExportLegacyDxf(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px] border-[#7f9db9]"
                  />
                  <span>Export Legacy DXF Layers</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#f0f0f0] border-t border-[#dcdcdc] flex items-center justify-between">
          <div>
            {fileFormat === 'dxf' && (
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="text-[11px] text-[#0066cc] hover:underline cursor-pointer"
              >
                Restore Defaults
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#efefef] to-[#cccccc] hover:from-[#ffffff] hover:to-[#dcdcdc] text-[11px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer active:from-[#dcdcdc] active:to-[#b8b8b8]"
            >
              Export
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
