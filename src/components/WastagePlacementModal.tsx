import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { WastagePlacement } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';
import { NormalStripOption } from './NormalStripOption';

interface WastagePlacementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WastagePlacementModal: React.FC<WastagePlacementModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();
  const [preferStrips, setPreferStrips] = useState(false);

  const [selectedPlacement, setSelectedPlacement] = useState<WastagePlacement>(
    settings.wastagePlacement || 'maximize'
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedPlacement(settings.wastagePlacement || 'maximize');
      setPreferStrips(!!settings.preferNormalStripCuts);
    }
  }, [isOpen, settings.wastagePlacement, settings.preferNormalStripCuts]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      wastagePlacement: selectedPlacement,
      preferNormalStripCuts: preferStrips,
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setSelectedPlacement('maximize');
    setPreferStrips(false);
  };

  const placementOptions: { id: WastagePlacement; label: string }[] = [
    { id: 'maximize', label: 'Maximize' },
    { id: 'group_bottom', label: 'Group at Bottom' },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshots media_1792976576791_f4bcd71b.png & media_1792976601175_6c2f1d03.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Wastage Placement</span>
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
              Wastage Placement
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              Where would you like your wastage placed?
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Wastage Placement Options:\n\n' +
                  '• Maximize: Arranges parts to leave the largest single usable remnant offcut for future jobs.\n\n' +
                  '• Group at Bottom: Pushes parts to the top edges of the sheet so remaining wastage is grouped along the bottom edge.'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area - 2 Columns */}
        <div className="p-4 bg-[#f0f0f0] flex-1">
          <div className="grid grid-cols-2 gap-3 h-[360px]">
            {/* Left Box: Selection Listbox */}
            <div className="border border-[#8c8c8c] bg-white h-full p-0.5 overflow-y-auto">
              {placementOptions.map((opt) => {
                const isSelected = selectedPlacement === opt.id;
                return (
                  <div
                    key={opt.id}
                    onClick={() => setSelectedPlacement(opt.id)}
                    className={`px-2 py-1 text-[12px] cursor-pointer transition select-none ${
                      isSelected
                        ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                        : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                    }`}
                  >
                    {opt.label}
                  </div>
                );
              })}
              {settings.mode === 'normal' && selectedPlacement === 'maximize' && (
                <div className="p-2">
                  <NormalStripOption checked={preferStrips} onChange={setPreferStrips} />
                </div>
              )}
            </div>

            {/* Right Box: Dynamic 1:1 Diagram Preview */}
            <div className="border border-[#8c8c8c] bg-white h-full flex flex-col items-center justify-center p-4 relative">
              {/* Centered Title */}
              <div className="absolute top-8 text-[13px] text-[#222] font-normal text-center">
                {selectedPlacement === 'maximize' ? 'Maximize' : 'Group at Bottom'}
              </div>

              {/* Authentic MaxCut Wastage Placement PNG */}
              <div className="mt-8">
                <img
                  src={
                    selectedPlacement === 'group_bottom'
                      ? '/icons/maxcut/combowasteageatend.png'
                      : '/icons/maxcut/combowasteagemaximize.png'
                  }
                  alt={selectedPlacement}
                  className="w-[180px] h-[120px] object-contain border border-[#555] bg-white shadow-xs"
                />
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
