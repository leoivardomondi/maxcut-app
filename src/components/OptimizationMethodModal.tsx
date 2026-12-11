import React, { useState, useEffect } from 'react';
import { Settings, X, ChevronUp, ChevronDown } from 'lucide-react';
import { OptimizationMode } from '../core/types';
import { MAX_SHEET_TURNS, normalizeSheetTurns } from '../core/optimizationMethod';
import { useProjectStore } from '../store/useProjectStore';

interface OptimizationMethodModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OptimizationMethodModal: React.FC<OptimizationMethodModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const [selectedMethod, setSelectedMethod] = useState<OptimizationMode>(
    settings.mode || 'normal'
  );
  const [multiStageLevels, setMultiStageLevels] = useState<number>(
    settings.multiStageLevels ?? 3
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedMethod(settings.mode || 'normal');
      setMultiStageLevels(settings.multiStageLevels ?? 3);
    }
  }, [isOpen, settings.mode, settings.multiStageLevels]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      mode: selectedMethod,
      multiStageLevels: normalizeSheetTurns(multiStageLevels),
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setSelectedMethod('normal');
    setMultiStageLevels(3);
  };

  const methodsList: { id: OptimizationMode; label: string }[] = [
    { id: 'normal', label: 'Normal' },
    { id: 'length_first', label: 'Multistage - First cut follows sheet length' },
    { id: 'width_first', label: 'Multistage - First cut follows sheet width' },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792976128775_9e03d8bc.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Optimization Method</span>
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
              Optimization Method
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              Choose your optimization preferences
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Optimization Methods:\n\n' +
                  '• Normal: Optimizes freely in all directions for maximum material yield and minimum waste.\n\n' +
                  '• Multistage (Length First): Forces the first cutting phase into continuous rip cuts along the sheet length. Ideal for panel saws with limited crosscut clearance.\n\n' +
                  '• Multistage (Width First): Forces initial cuts across the sheet width.'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area */}
        <div className="p-4 bg-[#f0f0f0] space-y-4 flex-1">
          {/* Question 1: Which optimization method do you prefer? */}
          <div>
            <div className="text-[12px] text-[#111] font-normal mb-2">
              Which optimization method do you prefer?
            </div>

            <div className="grid grid-cols-2 gap-3 items-stretch">
              {/* Left Box: List of Methods */}
              <div className="border border-[#7a7a7a] bg-white h-[200px] overflow-y-auto">
                {methodsList.map((m) => {
                  const isSelected = selectedMethod === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedMethod(m.id)}
                      className={`px-2.5 py-1.5 cursor-pointer text-[12px] select-none border ${
                        isSelected
                          ? 'bg-[#cde4f7] border-[#7da2ce] text-[#000]'
                          : 'border-transparent hover:bg-[#f0f6fc] text-[#111]'
                      }`}
                    >
                      {m.label}
                    </div>
                  );
                })}
              </div>

              {/* Right Box: Authentic MaxCut Visual Diagram Preview */}
              <div className="border border-[#7a7a7a] bg-white h-[200px] flex flex-col items-center justify-center p-3 overflow-hidden shadow-inner">
                <div className="text-[12px] text-[#222] font-normal mb-2 text-center">
                  {selectedMethod === 'normal'
                    ? 'Normal'
                    : selectedMethod === 'length_first'
                      ? 'Multistage - First cut follows sheet length'
                      : 'Multistage - First cut follows sheet width'}
                </div>
                <img
                  src={
                    selectedMethod === 'normal'
                      ? '/icons/maxcut/combooptimizationnormal.png'
                      : selectedMethod === 'length_first'
                        ? '/icons/maxcut/combooptimizationmultistagelengthfirstcut.png'
                        : '/icons/maxcut/combooptimizationmultistage.png'
                  }
                  alt={selectedMethod}
                  className="w-[180px] h-[118px] object-contain border border-[#555] bg-white shadow-xs"
                />
              </div>
            </div>
          </div>

          {/* Question 2: What is the maximum number of turns per sheet? */}
          <div className={`pt-1 ${selectedMethod === 'normal' ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="text-[12px] text-[#111] font-normal mb-2">
              What is the maximum number of turns per sheet?
            </div>

            <div className="flex items-center gap-3">
              <label className="text-[12px] text-[#111] w-36">
                Multi Stage Levels
              </label>

              {/* Windows Spinner Input */}
              <div className="flex items-center border border-[#7a7a7a] bg-white h-[22px] w-[58px] rounded-[1px] overflow-hidden focus-within:border-[#0078d7]">
                <input
                  type="number"
                  min={1}
                  max={MAX_SHEET_TURNS}
                  disabled={selectedMethod === 'normal'}
                  value={multiStageLevels}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!isNaN(v)) setMultiStageLevels(normalizeSheetTurns(v));
                  }}
                  className="w-full h-full text-[11px] text-[#111] px-1.5 text-left focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <div className="flex flex-col border-l border-[#d0d0d0] bg-[#f0f0f0] w-[16px] h-full shrink-0 select-none">
                  <button
                    type="button"
                    onClick={() => setMultiStageLevels((prev) => normalizeSheetTurns(prev + 1))}
                    className="flex-1 flex items-center justify-center hover:bg-[#e0e0e0] border-b border-[#d0d0d0] text-[#333] cursor-pointer"
                  >
                    <ChevronUp className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMultiStageLevels((prev) => Math.max(1, prev - 1))}
                    className="flex-1 flex items-center justify-center hover:bg-[#e0e0e0] text-[#333] cursor-pointer"
                  >
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions: Restore Defaults on Left | Save, Cancel on Right */}
        <div className="bg-[#f0f0f0] px-4 py-2.5 flex items-center justify-between border-t border-[#d8d8d8] shrink-0">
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
              className="w-[78px] h-[24px] border border-[#707070] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#fcfcfc] hover:to-[#e0e0e0] text-[11px] text-[#111] rounded-[2px] shadow-xs cursor-pointer font-normal"
            >
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[78px] h-[24px] border border-[#707070] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#fcfcfc] hover:to-[#e0e0e0] text-[11px] text-[#111] rounded-[2px] shadow-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
