import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export type MaxCutMessageIcon = 'question' | 'info' | 'warning' | 'error';

export interface MaxCutMessageBoxProps {
  isOpen: boolean;
  title: string;
  message: string;
  icon?: MaxCutMessageIcon;
  buttons?: 'yes_no' | 'ok';
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

const GlossyIcon: React.FC<{ icon: MaxCutMessageIcon }> = ({ icon }) => {
  if (icon === 'warning') {
    return (
      <svg width="32" height="32" viewBox="0 0 32 32" className="shrink-0 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.28)]" aria-hidden="true">
        <defs>
          <linearGradient id="mcMsgWarnBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe566" />
            <stop offset="55%" stopColor="#f5b800" />
            <stop offset="100%" stopColor="#d99000" />
          </linearGradient>
        </defs>
        <path
          d="M16 3 L30 27.5 C30.5 28.4 29.9 29.5 28.8 29.5 L3.2 29.5 C2.1 29.5 1.5 28.4 2 27.5 L16 3 Z"
          fill="url(#mcMsgWarnBg)"
          stroke="#9c6800"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="14.5" y="10.5" width="3" height="9.5" rx="1.2" fill="#222" />
        <circle cx="16" cy="24" r="1.8" fill="#222" />
      </svg>
    );
  }

  if (icon === 'error') {
    return (
      <svg width="32" height="32" viewBox="0 0 32 32" className="shrink-0 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.3)]" aria-hidden="true">
        <defs>
          <radialGradient id="mcMsgErrBg" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ff7b7b" />
            <stop offset="48%" stopColor="#d92626" />
            <stop offset="100%" stopColor="#8c1010" />
          </radialGradient>
        </defs>
        <circle cx="16" cy="16" r="14.2" fill="#d0d4da" stroke="#7f8792" strokeWidth="0.9" />
        <circle cx="16" cy="16" r="12.4" fill="url(#mcMsgErrBg)" />
        <ellipse cx="16" cy="9.2" rx="8.2" ry="4.1" fill="#ffffff" fillOpacity="0.32" />
        <path d="M11 11 L21 21 M21 11 L11 21" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }

  // Classic Windows glossy blue sphere for 'question' and 'info'
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" className="shrink-0 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.3)]" aria-hidden="true">
      <defs>
        <radialGradient id="mcMsgBlueBg" cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#6eb4ff" />
          <stop offset="45%" stopColor="#2667cc" />
          <stop offset="100%" stopColor="#123882" />
        </radialGradient>
      </defs>
      {/* Metallic silver outer rim */}
      <circle cx="16" cy="16" r="14.4" fill="#d7dde6" stroke="#7d8794" strokeWidth="0.9" />
      {/* Glossy blue inner orb */}
      <circle cx="16" cy="16" r="12.5" fill="url(#mcMsgBlueBg)" />
      {/* Top specular highlight */}
      <ellipse cx="16" cy="9.2" rx="8.3" ry="4.2" fill="#ffffff" fillOpacity="0.34" />
      {icon === 'question' ? (
        <text
          x="16"
          y="22.4"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="19"
          fontWeight="700"
          fontFamily="Segoe UI, Arial, sans-serif"
        >
          ?
        </text>
      ) : (
        <text
          x="16"
          y="22.2"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="19"
          fontWeight="700"
          fontFamily="Georgia, Times New Roman, serif"
        >
          i
        </text>
      )}
    </svg>
  );
};

export const MaxCutMessageBox: React.FC<MaxCutMessageBoxProps> = ({
  isOpen,
  title,
  message,
  icon = 'question',
  buttons = 'yes_no',
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setTimeout(() => primaryBtnRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (onCancel) onCancel();
        else onConfirm();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, onConfirm, onCancel]);

  if (!isOpen) return null;

  const handleClose = onCancel || onConfirm;
  const primaryText = confirmLabel || (buttons === 'yes_no' ? 'Yes' : 'OK');
  const secondaryText = cancelLabel || 'No';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-transparent select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="maxcut-msgbox-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          // Classic Windows modal: keep open on backdrop click
          e.stopPropagation();
        }
      }}
    >
      <div className="min-w-[360px] max-w-[460px] rounded-[8px] border border-[#b0b0b0] bg-white shadow-[0_8px_28px_rgba(0,0,0,0.24),0_1px_4px_rgba(0,0,0,0.12)] overflow-hidden font-sans">
        {/* Native Windows Title Bar */}
        <div className="h-[32px] px-3.5 bg-white flex items-center justify-between">
          <span id="maxcut-msgbox-title" className="text-[12px] font-normal text-[#111] truncate pr-4">
            {title}
          </span>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="w-[28px] h-[24px] -mr-2 flex items-center justify-center text-[#a6a6a6] hover:bg-[#e81123] hover:text-white rounded-[3px] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.4} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pt-4 pb-6 bg-white flex items-center gap-3.5">
          <GlossyIcon icon={icon} />
          <div className="text-[12px] leading-[1.45] text-[#111] whitespace-pre-line break-words">
            {message}
          </div>
        </div>

        {/* Bottom Action Strip */}
        <div className="px-5 py-3 bg-[#f0f0f0] flex items-center justify-end gap-2">
          <button
            ref={primaryBtnRef}
            type="button"
            onClick={onConfirm}
            className="min-w-[82px] h-[25px] px-3 bg-gradient-to-b from-[#f6f6f6] to-[#e4e4e4] hover:from-[#eaf3fc] hover:to-[#d4e7fa] border border-[#5f5f5f] focus:border-[#0078d7] focus:shadow-[inset_0_0_0_1px_#0078d7] rounded-[1px] text-[12px] text-[#111] cursor-pointer outline-none"
          >
            {primaryText}
          </button>
          {buttons === 'yes_no' && (
            <button
              type="button"
              onClick={handleClose}
              className="min-w-[82px] h-[25px] px-3 bg-gradient-to-b from-[#f5f5f5] to-[#e9e9e9] hover:from-[#eaf3fc] hover:to-[#d4e7fa] border border-[#c2c2c2] hover:border-[#0078d7] rounded-[1px] text-[12px] text-[#111] cursor-pointer outline-none"
            >
              {secondaryText}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface QueuedNotification {
  title: string;
  message: string;
  icon: MaxCutMessageIcon;
}

type NotifyListener = (item: QueuedNotification) => void;
const listeners = new Set<NotifyListener>();

function inferAlertIconAndTitle(message: string): { title: string; icon: MaxCutMessageIcon } {
  const lower = message.toLowerCase();
  if (
    lower.includes('could not') ||
    lower.includes('failed') ||
    lower.includes('error') ||
    lower.includes('invalid')
  ) {
    return { title: 'MaxCut', icon: 'error' };
  }
  if (lower.includes('warning') || lower.includes('blocked') || lower.includes('empty')) {
    return { title: 'MaxCut', icon: 'warning' };
  }
  return { title: 'MaxCut', icon: 'info' };
}

export function showMaxCutAlert(
  message: string,
  title?: string,
  icon?: MaxCutMessageIcon
): void {
  const inferred = inferAlertIconAndTitle(message);
  const payload: QueuedNotification = {
    title: title || inferred.title,
    message,
    icon: icon || inferred.icon,
  };
  if (listeners.size > 0) {
    listeners.forEach((fn) => fn(payload));
  }
}

export const MaxCutMessageBoxHost: React.FC = () => {
  const [queue, setQueue] = useState<QueuedNotification[]>([]);

  useEffect(() => {
    const handler: NotifyListener = (item) => {
      setQueue((prev) => [...prev, item]);
    };
    listeners.add(handler);

    // Route browser window.alert() calls through the native-styled MaxCut dialog
    const originalAlert = window.alert.bind(window);
    window.alert = (msg?: unknown) => {
      const text = msg === undefined || msg === null ? '' : String(msg);
      showMaxCutAlert(text);
    };

    return () => {
      listeners.delete(handler);
      window.alert = originalAlert;
    };
  }, []);

  const current = queue[0] || null;
  if (!current) return null;

  return (
    <MaxCutMessageBox
      isOpen={true}
      title={current.title}
      message={current.message}
      icon={current.icon}
      buttons="ok"
      onConfirm={() => setQueue((prev) => prev.slice(1))}
    />
  );
};
