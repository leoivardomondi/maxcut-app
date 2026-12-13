import React from 'react';
import { MaxCutLogo } from './MaxCutLogo';

interface ReOptimizationOverlayProps {
  onReOptimize: () => void;
}

export const ReOptimizationOverlay: React.FC<ReOptimizationOverlayProps> = ({
  onReOptimize,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="reopt-required-title"
      className="absolute inset-0 z-30 bg-white/75 flex items-center justify-center select-none"
    >
      <div className="w-[404px] max-w-[92vw] border border-[#3a3a3a] bg-[#efefef] shadow-[0_2px_10px_rgba(0,0,0,0.18)]">
        {/* Classic Silver Title Bar */}
        <div
          id="reopt-required-title"
          className="h-[24px] px-2.5 border-b border-[#4a4a4a] bg-gradient-to-b from-[#d8d8d8] to-[#c4c4c4] flex items-center text-[12px] text-[#111] font-normal"
        >
          Re-Optimization Required
        </div>

        {/* Body */}
        <div className="px-3.5 pt-4 pb-6 flex flex-col items-center">
          <p className="w-full text-[12px] text-[#111] leading-snug mb-3.5">
            Changes have been made that will effect the optimization layout. Click the button below to re-optimize.
          </p>

          <button
            type="button"
            onClick={onReOptimize}
            className="w-[198px] h-[96px] border border-[#e3b94b] bg-gradient-to-b from-[#fcfcfc] via-[#ededed] to-[#c2c2c2] hover:from-[#fff8e1] hover:via-[#f8e4a6] hover:to-[#e9c568] active:from-[#e6e6e6] active:to-[#b8b8b8] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] flex flex-col items-center justify-center gap-2 cursor-pointer"
          >
            <MaxCutLogo size={24} className="w-[24px] h-[24px] rounded-[1px] block" />
            <span className="text-[13px] font-bold text-[#111]">Re-Optimize</span>
          </button>
        </div>
      </div>
    </div>
  );
};
