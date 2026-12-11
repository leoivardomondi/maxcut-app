import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';

interface SawKerfModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SawKerfModal: React.FC<SawKerfModalProps> = ({ isOpen, onClose }) => {
  const { unit, materials, setMaterials } = useProjectStore();

  const currentKerf = materials[0]?.kerf ?? 3.5 / 25.4;
  const [kerfInput, setKerfInput] = useState<string>(
    formatDimension(currentKerf, unit, true)
  );

  useEffect(() => {
    if (isOpen) {
      setKerfInput(formatDimension(currentKerf, unit, true));
    }
  }, [isOpen, currentKerf, unit]);

  if (!isOpen) return null;

  const handleSave = () => {
    const parsed = parseDimension(kerfInput, unit);
    if (parsed !== null && parsed >= 0) {
      setMaterials((prev) =>
        prev.map((m) => (m.overrideKerf ? m : { ...m, kerf: parsed }))
      );
    }
    onClose();
  };

  const handleRestoreDefaults = () => {
    const defaultKerfMm = 3.5;
    const defaultKerfInches = defaultKerfMm / 25.4;
    setKerfInput(formatDimension(defaultKerfInches, unit, true));
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792976845595_19faaf67.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Saw Kerf</span>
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
              Saw Kerf
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              What is your saw kerf?
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Saw Kerf:\n\n' +
                  'The saw kerf is the width of material removed by the saw blade during each cut.\n\n' +
                  'Standard cabinet saw blades typically have a 3.2 mm to 3.5 mm kerf (approx 1/8").'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area - 2 Columns */}
        <div className="p-4 bg-[#f0f0f0] flex-1">
          <div className="grid grid-cols-2 gap-3 h-[320px]">
            {/* Left Box: Kerf Text Input */}
            <div className="border border-[#8c8c8c] bg-white h-full p-2">
              <input
                type="text"
                value={kerfInput}
                onChange={(e) => setKerfInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                  if (e.key === 'Escape') onClose();
                }}
                className="w-full border border-[#0078d7] bg-white px-2 py-1 text-[12px] text-[#111] outline-none"
                autoFocus
              />
            </div>

            {/* Right Box: 3D Illustration of Two Wooden Boards and Orange Kerf Arrow */}
            <div className="border border-[#8c8c8c] bg-white h-full flex items-center justify-center p-4">
              <svg viewBox="0 0 240 180" className="w-56 h-44 drop-shadow-md overflow-visible">
                <defs>
                  {/* Wood top surface gradient */}
                  <linearGradient id="woodSurfaceGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#3d2817" />
                    <stop offset="50%" stopColor="#2c1d10" />
                    <stop offset="100%" stopColor="#22160b" />
                  </linearGradient>

                  {/* Wood bevel edge gradient */}
                  <linearGradient id="woodBevelGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#1a0f07" />
                    <stop offset="100%" stopColor="#0d0703" />
                  </linearGradient>

                  {/* Orange Arrow Gradient */}
                  <linearGradient id="orangeArrowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#f97316" />
                    <stop offset="50%" stopColor="#ea580c" />
                    <stop offset="100%" stopColor="#c2410c" />
                  </linearGradient>
                </defs>

                {/* Left Wood Board in 3D Isometric Tilt */}
                <g>
                  {/* Left Board Bevel Edges */}
                  <polygon points="50,90 75,128 75,134 50,96" fill="url(#woodBevelGrad)" />
                  <polygon points="75,134 112,118 112,112 75,128" fill="url(#woodBevelGrad)" />
                  {/* Left Board Top Face */}
                  <polygon
                    points="50,90 88,74 112,112 75,128"
                    fill="url(#woodSurfaceGrad)"
                    stroke="#1a0f07"
                    strokeWidth="0.8"
                  />
                  {/* Subtle wood grain streaks */}
                  <path d="M58,88 Q80,94 102,114" stroke="#4a331f" strokeWidth="0.75" fill="none" opacity="0.6" />
                  <path d="M66,85 Q88,91 106,110" stroke="#4a331f" strokeWidth="0.75" fill="none" opacity="0.6" />
                </g>

                {/* Right Wood Board in 3D Isometric Tilt */}
                <g>
                  {/* Right Board Bevel Edges */}
                  <polygon points="120,70 148,110 148,116 120,76" fill="url(#woodBevelGrad)" />
                  <polygon points="148,116 186,100 186,94 148,110" fill="url(#woodBevelGrad)" />
                  {/* Right Board Top Face */}
                  <polygon
                    points="120,70 158,54 186,94 148,110"
                    fill="url(#woodSurfaceGrad)"
                    stroke="#1a0f07"
                    strokeWidth="0.8"
                  />
                  {/* Subtle wood grain streaks */}
                  <path d="M128,68 Q150,74 176,96" stroke="#4a331f" strokeWidth="0.75" fill="none" opacity="0.6" />
                  <path d="M136,65 Q158,71 180,92" stroke="#4a331f" strokeWidth="0.75" fill="none" opacity="0.6" />
                </g>

                {/* Orange 3D Arrow Pointing up into the Kerf Gap */}
                <g>
                  {/* Arrow Shadow */}
                  <path
                    d="M132,142 L132,130 L126,130 L135,114 L144,130 L138,130 L138,142 Z"
                    fill="#000000"
                    opacity="0.2"
                    transform="translate(2, 3)"
                  />
                  {/* 3D Arrow Extrusion / Right Side */}
                  <polygon points="138,140 141,142 141,131 138,130" fill="#9a3412" />
                  <polygon points="144,129 147,131 141,131 138,130" fill="#7c2d12" />
                  <polygon points="135,112 137,114 147,131 144,129" fill="#9a3412" />
                  {/* Main Orange Arrow Face */}
                  <polygon
                    points="132,140 132,129 126,129 135,112 144,129 138,129 138,140"
                    fill="url(#orangeArrowGrad)"
                    stroke="#c2410c"
                    strokeWidth="0.8"
                  />
                </g>
              </svg>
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
