import React, { useMemo, useState } from 'react';
import { removePanelNameHistory } from '../core/panelNameHistory';

export interface NameHistoryInputProps {
  inputRef?: React.Ref<HTMLInputElement>;
  value: string;
  onChange: (value: string) => void;
  history: string[];
  onHistoryChange: (nextHistory: string[]) => void;
  onEnterNext?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}

export const NameHistoryInput: React.FC<NameHistoryInputProps> = ({
  inputRef,
  value,
  onChange,
  history,
  onHistoryChange,
  onEnterNext,
  autoFocus = false,
  placeholder,
  className = 'w-full h-[21px] border border-[#0078d7] bg-white px-1.5 text-[11px] text-[#111] focus:outline-none',
}) => {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);

  const suggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return history;
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const item of history) {
      const lower = item.toLowerCase();
      if (lower.startsWith(q)) startsWith.push(item);
      else if (lower.includes(q)) contains.push(item);
    }
    return [...startsWith, ...contains];
  }, [value, history]);

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        type="text"
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          const nextVal = e.target.value;
          onChange(nextVal);
          setOpen(nextVal.trim().length > 0);
          setHighlightIdx(-1);
        }}
        onBlur={() => {
          setOpen(false);
          setHighlightIdx(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            if (suggestions.length > 0) {
              e.preventDefault();
              setOpen(true);
              setHighlightIdx((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
            }
            return;
          }
          if (e.key === 'ArrowUp') {
            if (open && suggestions.length > 0) {
              e.preventDefault();
              setHighlightIdx((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
            }
            return;
          }
          if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            setHighlightIdx(-1);
            return;
          }
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            if (open && highlightIdx >= 0 && suggestions[highlightIdx]) {
              onChange(suggestions[highlightIdx]);
              setOpen(false);
              setHighlightIdx(-1);
              return;
            }
            setOpen(false);
            onEnterNext?.();
          }
        }}
        className={className}
      />
      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8c8c8c] border-t-0 shadow-[0_3px_8px_rgba(0,0,0,0.16)] max-h-[210px] overflow-y-auto">
          {suggestions.map((entry, idx) => {
            const isHighlighted = idx === highlightIdx;
            return (
              <div
                key={entry}
                onMouseEnter={() => setHighlightIdx(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(entry);
                  setOpen(false);
                  setHighlightIdx(-1);
                }}
                className={`h-[29px] px-2 flex items-center justify-between text-[12px] text-[#111] cursor-pointer ${
                  isHighlighted
                    ? 'bg-[#e5f3fb] border border-[#70c0e7]'
                    : 'border border-transparent hover:bg-[#e5f3fb] hover:border-[#70c0e7]'
                }`}
              >
                <span className="truncate pr-2">{entry}</span>
                <button
                  type="button"
                  tabIndex={-1}
                  title="Remove from history"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const next = removePanelNameHistory(entry);
                    onHistoryChange(next);
                    setHighlightIdx((prev) => (prev >= next.length ? next.length - 1 : prev));
                  }}
                  className="w-[18px] h-[18px] shrink-0 bg-[#dedede] hover:bg-[#e81123] hover:text-white border border-[#7a7a7a] hover:border-[#b91c1c] rounded-[1px] text-[11px] leading-none text-[#111] flex items-center justify-center cursor-pointer"
                >
                  x
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
