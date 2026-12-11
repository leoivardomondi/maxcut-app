import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface SaveUnsavedChangesModalProps {
  isOpen: boolean;
  onYes: () => void;
  onNo: () => void;
  onCancel: () => void;
}

export const SaveUnsavedChangesModal: React.FC<SaveUnsavedChangesModalProps> = ({
  isOpen,
  onYes,
  onNo,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onYes();
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        onYes();
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        onNo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onYes, onNo, onCancel]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/25 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Frame - matches media_1793055646814_764e996a.png 1:1 */}
      <div className="w-[clamp(460px,34vw,600px)] max-w-[94vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#ffffff] shadow-[0_10px_35px_rgba(0,0,0,0.35)] overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-3 py-1.5 border-b border-[#e5e5e5]">
          <span className="text-[12px] text-[#111] font-normal tracking-wide">
            Save Changes
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white transition rounded-[2px] cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content Area (White background) */}
        <div className="flex items-center gap-4 px-6 py-6 bg-white">
          {/* 3D Glossy Blue Sphere Question Mark */}
          <div className="shrink-0">
            <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
              <defs>
                <radialGradient id="blueSphere" cx="35%" cy="32%" r="68%">
                  <stop offset="0%" stopColor="#70aaff" />
                  <stop offset="40%" stopColor="#2b6cb0" />
                  <stop offset="85%" stopColor="#1e4e8c" />
                  <stop offset="100%" stopColor="#143666" />
                </radialGradient>
                <linearGradient id="sphereBorder" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#9ec5fe" />
                  <stop offset="100%" stopColor="#0d2440" />
                </linearGradient>
              </defs>
              {/* Soft Drop Shadow */}
              <circle cx="24" cy="25" r="21" fill="rgba(0,0,0,0.18)" />
              {/* Outer Bevel */}
              <circle
                cx="24"
                cy="24"
                r="21"
                fill="url(#blueSphere)"
                stroke="url(#sphereBorder)"
                strokeWidth="1.2"
              />
              {/* Specular Highlight Arc */}
              <ellipse
                cx="24"
                cy="14"
                rx="14"
                ry="6.5"
                fill="rgba(255,255,255,0.38)"
              />
              {/* White Question Mark */}
              <text
                x="24"
                y="33"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="27"
                fontWeight="bold"
                fontFamily="Segoe UI, Arial, sans-serif"
                style={{ textShadow: '0 1px 2px rgba(0,0,0,0.6)' }}
              >
                ?
              </text>
            </svg>
          </div>

          {/* Prompt Message */}
          <div className="text-[12.5px] text-[#111] leading-[1.45] font-normal">
            The current job has unsaved changes, would you like to save them now?
          </div>
        </div>

        {/* Bottom Button Bar (Light Grey background) */}
        <div className="flex items-center justify-end gap-2.5 px-4 py-3 bg-[#f0f0f0] border-t border-[#dfdfdf]">
          <button
            type="button"
            autoFocus
            onClick={onYes}
            className="w-[88px] h-[26px] border border-[#707070] bg-gradient-to-b from-[#f4f4f4] to-[#dfdfdf] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] active:from-[#cce4f7] active:to-[#b8d8f0] text-[11.5px] text-[#111] rounded-[2px] cursor-pointer shadow-[0_1px_1px_rgba(0,0,0,0.08)] ring-1 ring-[#0078d7]"
          >
            Yes
          </button>
          <button
            type="button"
            onClick={onNo}
            className="w-[88px] h-[26px] border border-[#707070] bg-gradient-to-b from-[#f4f4f4] to-[#dfdfdf] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] active:from-[#cce4f7] active:to-[#b8d8f0] text-[11.5px] text-[#111] rounded-[2px] cursor-pointer shadow-[0_1px_1px_rgba(0,0,0,0.08)]"
          >
            No
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-[88px] h-[26px] border border-[#707070] bg-gradient-to-b from-[#f4f4f4] to-[#dfdfdf] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] active:from-[#cce4f7] active:to-[#b8d8f0] text-[11.5px] text-[#111] rounded-[2px] cursor-pointer shadow-[0_1px_1px_rgba(0,0,0,0.08)]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
