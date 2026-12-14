import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import type { PanelItem } from '../core/types';

interface Props {
  anchor?: HTMLButtonElement | null;
  point?: { x: number; y: number } | null;
  label: string;
  materialName: string;
  panel: PanelItem | null;
  onClose: () => void;
  onUpdate: (changes: Partial<PanelItem>) => void;
  onGoToInput?: () => void;
  onEditPanel?: () => void;
  onEditMaterial?: () => void;
  onExport?: () => void;
}

const rotationOptions = [
  { label: 'Allow when sheet has no grain', rotationMode: 'allow_when_no_grain', grain: 'length' },
  { label: 'Allow rotation', rotationMode: 'always_allow', grain: 'none' },
  { label: 'Do not rotate', rotationMode: 'never_rotate', grain: 'length' },
  { label: 'Grain along width', rotationMode: 'force_rotated', grain: 'width' },
] as const;

const edgingOptions = [
  { label: 'Use job default', value: 'default' },
  { label: 'Include edging thickness', value: 'include' },
  { label: 'Exclude edging thickness', value: 'exclude' },
] as const;

export function LayoutPanelActions({ anchor, point, label, materialName, panel, onClose, onUpdate,
  onGoToInput, onEditPanel, onEditMaterial, onExport }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [expanded, setExpanded] = useState<'rotation' | 'edging'>();
  const footprint = anchor?.getBoundingClientRect();
  const rawLeft = point ? point.x : footprint ? footprint.right - 12 : 8;
  const rawTop = point ? point.y : footprint ? footprint.bottom + 4 : 8;
  const left = Math.max(8, Math.min(rawLeft, window.innerWidth - 272));
  const top = Math.max(8, Math.min(rawTop, window.innerHeight - 278));

  useEffect(() => {
    const close = () => closeRef.current();
    function handleOutside(event: PointerEvent) {
      if (event.target instanceof Node &&
        !anchor?.contains(event.target) && !menuRef.current?.contains(event.target)) close();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
      anchor?.focus();
    }
    function handleScroll(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      close();
    }
    menuRef.current?.querySelector('button')?.focus();
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [anchor]);

  const item = (name: string, action: () => void, selected = false) => (
    <button key={name} type="button"
      className={`block w-full rounded px-3 py-1.5 text-left hover:bg-sky-100 focus-visible:bg-sky-100 ${selected ? 'font-semibold text-[#075985]' : ''}`}
      onClick={() => { onClose(); action(); }}>
      {name}
    </button>
  );
  const section = (name: string, key: typeof expanded, content: ReactNode) => (
    <>
      <button type="button" aria-expanded={expanded === key}
        className="flex w-full items-center justify-between rounded px-3 py-1.5 text-left hover:bg-sky-100 focus-visible:bg-sky-100"
        onClick={() => setExpanded(value => value === key ? undefined : key)}>
        {name}
        <ChevronRight aria-hidden="true" className={`size-4 ${expanded === key ? 'rotate-90' : ''}`} />
      </button>
      {expanded === key && <div className="ml-2 border-l border-slate-200 pl-1">{content}</div>}
    </>
  );

  return createPortal(
    <div ref={menuRef} role="group" aria-label="Panel actions" data-layout-panel-menu
      className="fixed z-[80] w-[264px] overflow-y-auto rounded-md border border-slate-300 bg-white p-1 text-[13px] text-slate-900 shadow-lg"
      style={{ left, top, maxHeight: `calc(100vh - ${top + 8}px)` }}>
      <div className="truncate border-b border-slate-200 px-3 py-2 font-semibold text-slate-700" title={label}>{label}</div>
      {onGoToInput && item('Go to Panel Input Item', onGoToInput)}
      {onEditPanel && item('Edit Panel', onEditPanel)}
      {panel && section('Panel Rotation', 'rotation', rotationOptions.map(({ label: name, rotationMode, grain }) =>
        item(name, () => onUpdate({ rotationMode, grain }), panel.rotationMode === rotationMode ||
          (!panel.rotationMode && ((panel.grain === 'length' && rotationMode === 'never_rotate') ||
            (panel.grain === 'width' && rotationMode === 'force_rotated') ||
            (panel.grain === 'none' && rotationMode === 'allow_when_no_grain'))))))}
      {panel && section('Panel Edging Thickness', 'edging', edgingOptions.map(({ label: name, value }) =>
        item(name, () => onUpdate({ includeEdgingThicknessOverride: value }),
          (panel.includeEdgingThicknessOverride || 'default') === value)))}
      <div className="truncate border-y border-slate-200 px-3 py-2 text-slate-600" title={materialName}>{materialName}</div>
      {onEditMaterial && item('Edit Sheet Material', onEditMaterial)}
      {onExport && item('Export Layouts', onExport)}
    </div>,
    document.body
  );
}
