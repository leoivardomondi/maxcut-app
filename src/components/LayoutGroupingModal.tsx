import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { LayoutGroupingOptions } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface LayoutGroupingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LayoutGroupingModal: React.FC<LayoutGroupingModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const [grouping, setGrouping] = useState<LayoutGroupingOptions>(
    settings.layoutGrouping || {
      size: true,
      grooving: true,
      holes: true,
      edging: true,
      labeling: true,
    }
  );

  useEffect(() => {
    if (isOpen) {
      setGrouping(
        settings.layoutGrouping || {
          size: true,
          grooving: true,
          holes: true,
          edging: true,
          labeling: true,
        }
      );
    }
  }, [isOpen, settings.layoutGrouping]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      layoutGrouping: grouping,
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setGrouping({
      size: true,
      grooving: true,
      holes: true,
      edging: true,
      labeling: true,
    });
  };

  const toggleOption = (key: keyof LayoutGroupingOptions) => {
    if (key === 'size') return;
    setGrouping((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792976679529_73959d61.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Layout Grouping</span>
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
              Layout Grouping
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              How would you like your optimization layouts grouped?
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Layout Grouping Options:\n\n' +
                  'Choose which panel attributes distinguish separate layouts during sheet grouping:\n' +
                  '• Size: Dimensions of panels\n' +
                  '• Grooving: Panel grooves and rebating\n' +
                  '• Holes: Hinge/shelf borehole locations\n' +
                  '• Edging: Applied edge banding types\n' +
                  '• Labeling: Individual panel names and tags'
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
            {/* Left Box: Grouping Checkboxes List */}
            <div className="border border-[#8c8c8c] bg-white h-full p-4 space-y-3">
              <label className="flex items-center gap-2 cursor-default select-none opacity-65">
                <input
                  type="checkbox"
                  checked={true}
                  disabled
                  className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] focus:ring-0 cursor-default"
                />
                <span className="text-[12px] text-[#555]">Size</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={grouping.grooving}
                  onChange={() => toggleOption('grooving')}
                  className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] focus:ring-0 cursor-pointer"
                />
                <span className="text-[12px] text-[#111]">Grooving</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={grouping.holes}
                  onChange={() => toggleOption('holes')}
                  className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] focus:ring-0 cursor-pointer"
                />
                <span className="text-[12px] text-[#111]">Holes</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={grouping.edging}
                  onChange={() => toggleOption('edging')}
                  className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] focus:ring-0 cursor-pointer"
                />
                <span className="text-[12px] text-[#111]">Edging</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={grouping.labeling}
                  onChange={() => toggleOption('labeling')}
                  className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] focus:ring-0 cursor-pointer"
                />
                <span className="text-[12px] text-[#111]">Labeling</span>
              </label>
            </div>

            {/* Right Box: 3D Isometric Panel Graphic (Pixel-perfect recreation of Screenshot 5) */}
            <div className="border border-[#8c8c8c] bg-white h-full flex items-center justify-center p-4">
              <svg viewBox="0 0 240 180" className="w-56 h-44 drop-shadow-lg overflow-visible">
                <defs>
                  {/* Top face gradient */}
                  <linearGradient id="panelTopGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#1a3f68" />
                    <stop offset="100%" stopColor="#152f4e" />
                  </linearGradient>

                  {/* Front edge bevel gradient */}
                  <linearGradient id="bevelFrontGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#5391d4" />
                    <stop offset="100%" stopColor="#4377af" />
                  </linearGradient>

                  {/* Left edge bevel gradient */}
                  <linearGradient id="bevelLeftGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#7cb6f2" />
                    <stop offset="100%" stopColor="#5391d4" />
                  </linearGradient>

                  {/* Soft Drop Shadow */}
                  <filter id="isoDropShadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="3" dy="8" stdDeviation="6" floodColor="#000000" floodOpacity="0.25" />
                  </filter>
                </defs>

                <g filter="url(#isoDropShadow)">
                  {/* Outer Bevel Frame (Edging) */}
                  {grouping.edging && (
                    <g>
                      {/* Front Bevel Edge */}
                      <polygon
                        points="70,140 170,175 170,165 70,130"
                        fill="url(#bevelFrontGrad)"
                        stroke="#3b6998"
                        strokeWidth="0.8"
                      />
                      {/* Right Bevel Edge */}
                      <polygon
                        points="170,175 220,135 220,125 170,165"
                        fill="#355e8a"
                        stroke="#2b4b6e"
                        strokeWidth="0.8"
                      />

                      {/* Outer Bevel Frame (Light Blue) */}
                      <polygon
                        points="70,130 170,165 220,125 120,90"
                        fill="#5391d4"
                        stroke="#3b6998"
                        strokeWidth="1"
                      />
                    </g>
                  )}

                  {/* Inner Recessed Top Face (Dark Navy) */}
                  <polygon
                    points="80,125 162,154 204,120 122,91"
                    fill="url(#panelTopGrad)"
                    stroke="#10253e"
                    strokeWidth="1"
                  />

                  {/* Green Grooving Lines (Matches Screenshot 5) */}
                  {grouping.grooving && (
                    <g>
                      <line
                        x1="92"
                        y1="120"
                        x2="174"
                        y2="149"
                        stroke="#22c55e"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <line
                        x1="184"
                        y1="145"
                        x2="198"
                        y2="134"
                        stroke="#22c55e"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {/* White Hole Dots (Holes feature) */}
                  {grouping.holes && (
                    <g>
                      <circle cx="94" cy="120" r="2.2" fill="#ffffff" stroke="#152f4e" strokeWidth="0.5" />
                      <circle cx="172" cy="148" r="2.2" fill="#ffffff" stroke="#152f4e" strokeWidth="0.5" />
                      <circle cx="112" cy="102" r="2.2" fill="#ffffff" stroke="#152f4e" strokeWidth="0.5" />
                    </g>
                  )}

                  {/* Center Text: "Labeling" */}
                  {grouping.labeling && (
                    <text
                      x="142"
                      y="126"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="14"
                      fontWeight="500"
                      fontFamily="Arial, sans-serif"
                      letterSpacing="0.5"
                    >
                      Labeling
                    </text>
                  )}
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
