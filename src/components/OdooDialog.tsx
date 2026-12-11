import { type ReactNode, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface OdooDialogProps {
  title: string;
  icon: ReactNode;
  sizeClassName: string;
  onClose: () => void;
  children: ReactNode;
}

export function OdooDialog({ title, icon, sizeClassName, onClose, children }: OdooDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/25 p-2 select-none font-sans text-[12px] text-[#111]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key === 'Tab') {
            const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]'
            )).filter((element) => element.getClientRects().length > 0);
            const first = controls[0];
            const last = controls[controls.length - 1];
            const focused = document.activeElement;
            if (event.shiftKey && (focused === first || focused === event.currentTarget)) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && focused === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
        className={`${sizeClassName} max-w-[95vw] max-h-[92vh] flex flex-col overflow-hidden rounded-[4px] border border-[#707070] bg-[#f0f0f0] shadow-[0_8px_32px_rgba(0,0,0,0.38)] outline-none`}
      >
        <div className="flex h-[29px] shrink-0 items-center justify-between border-b border-[#dcdcdc] bg-white pl-2.5 pr-1">
          <div className="flex items-center gap-2">
            <span aria-hidden="true">{icon}</span>
            <span id={titleId}>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-6 w-7 cursor-pointer items-center justify-center text-[#333] hover:bg-[#e81123] hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
