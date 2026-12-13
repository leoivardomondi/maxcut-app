import React, { useEffect, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { SheetMaterial } from '../core/types';

interface BoardGrainConfirmModalProps {
  boards: SheetMaterial[];
  onConfirm: (choices: Record<string, boolean>) => void;
  onCancel?: () => void;
}

export const BoardGrainConfirmModal: React.FC<BoardGrainConfirmModalProps> = ({
  boards,
  onConfirm,
  onCancel,
}) => {
  const [choices, setChoices] = useState<Record<string, boolean | undefined>>({});

  useEffect(() => {
    setChoices((prev) => {
      const next: Record<string, boolean | undefined> = {};
      for (const b of boards) {
        next[b.id] = prev[b.id];
      }
      return next;
    });
  }, [boards]);

  if (!boards.length) return null;

  const allChosen = boards.every((b) => typeof choices[b.id] === 'boolean');

  const handleConfirm = () => {
    if (!allChosen) return;
    const finalized: Record<string, boolean> = {};
    for (const b of boards) {
      finalized[b.id] = Boolean(choices[b.id]);
    }
    onConfirm(finalized);
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40 p-4 select-none text-[12px] text-[#111]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grain-confirm-title"
        className="w-[clamp(440px,38vw,600px)] max-w-[94vw] max-h-[85vh] border border-[#707070] bg-[#f0f0f0] shadow-[0_10px_30px_rgba(0,0,0,0.4)] rounded-[3px] flex flex-col overflow-hidden"
      >
        {/* Title Bar */}
        <div className="h-[28px] bg-white border-b border-[#dcdcdc] px-2.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 font-normal">
            <HelpCircle className="w-4 h-4 text-[#0078d7]" />
            <span id="grain-confirm-title" className="text-[12.5px] text-[#111]">
              Confirm Board Grain Direction (Imported from Odoo)
            </span>
          </div>
          {onCancel && (
            <button
              type="button"
              aria-label="Cancel"
              onClick={onCancel}
              className="w-6 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Silver Banner */}
        <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d0d0d0] px-4 py-2 border-b border-[#bdbdbd] shrink-0">
          <h2 className="text-[16px] font-normal text-[#111] leading-tight">
            Does {boards.length === 1 ? 'this board' : 'each board'} have wood grain?
          </h2>
          <p className="text-[11px] text-[#333] mt-0.5">
            Boards imported from Odoo do not store grain direction. Please specify whether grain must be respected before using {boards.length === 1 ? 'it' : 'them'} in this job.
          </p>
        </div>

        {/* Board List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#f5f5f5]">
          {boards.map((board) => {
            const thickMm = Math.round(board.thickness * 25.4 * 10) / 10;
            const lenMm = Math.round(board.length * 25.4);
            const widMm = Math.round(board.width * 25.4);
            const val = choices[board.id];
            return (
              <div
                key={board.id}
                className="bg-white border border-[#bdbdbd] rounded-[2px] p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[12.5px] text-[#111]">{board.name}</span>
                  <span className="text-[11px] text-[#555] whitespace-nowrap">
                    {lenMm} × {widMm} × {thickMm} mm
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setChoices((prev) => ({ ...prev, [board.id]: true }))}
                    className={`px-3 py-1.5 text-[12px] border rounded-[2px] text-left cursor-pointer transition-colors ${
                      val === true
                        ? 'bg-[#cce8ff] border-[#0078d7] font-semibold text-[#000]'
                        : 'bg-[#f8f8f8] border-[#b8b8b8] hover:bg-[#e5f1fb] text-[#222]'
                    }`}
                  >
                    <div>Yes — Has Grain</div>
                    <div className="text-[10.5px] font-normal text-[#444]">
                      Panels stay aligned with grain direction
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChoices((prev) => ({ ...prev, [board.id]: false }))}
                    className={`px-3 py-1.5 text-[12px] border rounded-[2px] text-left cursor-pointer transition-colors ${
                      val === false
                        ? 'bg-[#cce8ff] border-[#0078d7] font-semibold text-[#000]'
                        : 'bg-[#f8f8f8] border-[#b8b8b8] hover:bg-[#e5f1fb] text-[#222]'
                    }`}
                  >
                    <div>No — No Grain</div>
                    <div className="text-[10.5px] font-normal text-[#444]">
                      Panels can rotate freely for better yield
                    </div>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-3 py-2 bg-[#f0f0f0] border-t border-[#d0d0d0] shrink-0">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-[26px] min-w-[76px] px-3 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] text-[12px] text-[#111] rounded-[1px] cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={!allChosen}
            onClick={handleConfirm}
            className="h-[26px] min-w-[120px] px-3.5 border border-[#005a9e] bg-[#0078d7] hover:bg-[#006cc1] disabled:bg-[#b5b5b5] disabled:border-[#999] text-white text-[12px] rounded-[1px] cursor-pointer disabled:cursor-not-allowed"
          >
            Confirm &amp; Continue
          </button>
        </div>
      </div>
    </div>
  );
};
