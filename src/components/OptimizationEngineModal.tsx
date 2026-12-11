import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { OptimizationEngine } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface OptimizationEngineModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OptimizationEngineModal: React.FC<OptimizationEngineModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { settings, setSettings } = useProjectStore();

  const [selectedEngine, setSelectedEngine] = useState<OptimizationEngine>(
    settings.engine || 'legacy'
  );
  const [seed, setSeed] = useState<number>(settings.optimizationSeed ?? 1854737584);

  useEffect(() => {
    if (isOpen) {
      setSelectedEngine(settings.engine || 'legacy');
      setSeed(settings.optimizationSeed ?? 1854737584);
    }
  }, [isOpen, settings.engine, settings.optimizationSeed]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => {
      const prevSeeds = prev.previousSeeds || [];
      const nextSeeds = prevSeeds.includes(seed) ? prevSeeds : [seed, ...prevSeeds].slice(0, 12);
      return {
        ...prev,
        engine: selectedEngine,
        optimizationSeed: seed,
        previousSeeds: nextSeeds,
      };
    });
    onClose();
  };

  const handleRestoreDefaults = () => {
    setSelectedEngine('legacy');
    setSeed(1854737584);
  };

  const engines: { id: OptimizationEngine; label: string; desc: string }[] = [
    {
      id: 'legacy',
      label: 'MaxCut Legacy Optimization Engine',
      desc: 'Chooses an efficient cutting strategy for each sheet',
    },
    {
      id: 'new_beta',
      label: 'MaxCut New Optimization Engine (beta)',
      desc: 'Tries additional panel orders to improve sheet use',
    },
    {
      id: 'packing_solver',
      label: 'MaxCut PackingSolver Optimization Engine (beta)',
      desc: 'Explores more panel orders; takes longer on large jobs',
    },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792976206279_32510b8c.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">Optimization Engine</span>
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
              Optimization Engine
            </h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              Which optimization engine would you like to use?
            </p>
          </div>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Optimization Engine Selection:\n\n' +
                  '• MaxCut Legacy Optimization Engine: Highly stable deterministic guillotine nesting algorithm with proven workshop yield.\n\n' +
                  '• MaxCut New Optimization Engine (beta): Tries additional panel orders and selects efficient strategies for each sheet.'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area */}
        <div className="p-4 bg-[#f0f0f0] flex-1 space-y-3">
          {/* Engine Listbox */}
          <div className="border border-[#8c8c8c] bg-white h-[280px] p-0.5 overflow-y-auto">
            {engines.map((eng) => {
              const isSelected = selectedEngine === eng.id;
              return (
                <div
                  key={eng.id}
                  onClick={() => setSelectedEngine(eng.id)}
                  className={`px-2.5 py-1.5 text-[12px] cursor-pointer transition select-none ${
                    isSelected
                      ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                      : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                  }`}
                >
                  <div className="font-medium">{eng.label}</div>
                  <div className="text-[11px] text-[#555]">{eng.desc}</div>
                </div>
              );
            })}
          </div>

          {/* Seed Control */}
          <div className="flex items-center justify-between bg-white border border-[#b5b5b5] px-3 py-2 text-[12px]">
            <div className="flex items-center gap-2">
              <span className="font-medium">Optimization Seed:</span>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(parseInt(e.target.value, 10) || 1)}
                className="w-36 h-[24px] px-2 border border-[#999] bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setSeed(Math.floor(Math.random() * 2_000_000_000))}
              className="px-2.5 py-1 bg-[#f0f0f0] hover:bg-[#e5f1fb] border border-[#8e8f8f] rounded-[2px] text-[11px] cursor-pointer"
            >
              Generate Random Seed
            </button>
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
