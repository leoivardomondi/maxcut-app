import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  MoreVertical,
  RotateCw,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { edgingPattern, jobEdgingPatternMap, layoutEdges, sheetEdgingIds } from '../core/layoutEdging';
import { PANEL_TEXT_FONT, placePanelText } from '../core/panelTextLayout';
import { formatDimension } from '../core/units';
import { computeTotalGrooveLengthMeters } from '../core/costingEngine';
import { PanelItem, PlacedPart } from '../core/types';
import { SettingsDialogMode } from './MaxCutSettingsDialog';
import { LayoutComparison } from './LayoutComparison';
import { LayoutPanelActions } from './LayoutPanelActions';
import { ReOptimizationOverlay } from './ReOptimizationOverlay';
import { ShortcutBadge } from './TopToolbar';
import { prefetchOdooPrintGuard } from '../core/odooQuantityAudit';

interface SheetLayoutTabProps {
  selectedSheetIndex: number;
  onSelectSheetIndex?: (idx: number) => void;
  zoom: number;
  onZoomChange?: React.Dispatch<React.SetStateAction<number>>;
  showShortcuts?: boolean;
  rotateLayout: boolean;
  flipLayout: boolean;
  onOpenMaxCutSettings: (mode: SettingsDialogMode, subTab?: string) => void;
  onGoToPanelInputItem?: (panelId: string) => void;
  onEditPanel?: (panel: PanelItem) => void;
  onEditSheetMaterial?: (materialId: string) => void;
  onExportLayouts?: () => void;
  onOpenAddPanel?: () => void;
}

function indexToExcelLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export const SheetLayoutTab: React.FC<SheetLayoutTabProps> = ({
  selectedSheetIndex,
  onSelectSheetIndex,
  zoom,
  onZoomChange,
  showShortcuts = false,
  rotateLayout,
  flipLayout,
  onOpenMaxCutSettings,
  onGoToPanelInputItem,
  onEditPanel,
  onEditSheetMaterial,
  onExportLayouts,
  onOpenAddPanel,
}) => {
  const {
    unit,
    materials,
    edgingMaterials,
    panels,
    setPanels,
    groups,
    jobDetails,
    settings,
    setSettings,
    optimizationResult,
    isOptimizationStale,
    isOptimizing,
    reOptimize,
    optimizeWithoutReference,
  } = useProjectStore();

  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [panelMenu, setPanelMenu] = useState<{
    anchor?: HTMLButtonElement;
    point?: { x: number; y: number };
    sheet: number;
    instanceId: string;
  } | null>(null);
  const [showCutSteps, setShowCutSteps] = useState(false);
  const [showOffcuts, setShowOffcuts] = useState(false);
  const [showComparison, setShowComparison] = useState(false);

  // Prefetch Odoo print guard status in the background so clicking Print is instant (0ms)
  useEffect(() => {
    const odooCfg = settings.odooAddon;
    const linkedOrder = jobDetails.odooLink;
    if (odooCfg?.enabled && odooCfg.serverUrl?.trim() && odooCfg.apiKey?.trim() && linkedOrder) {
      prefetchOdooPrintGuard(odooCfg, linkedOrder);
    }
  }, [settings.odooAddon, jobDetails.odooLink]);
  const machiningTotals = useMemo(
    () =>
      computeTotalGrooveLengthMeters(panels, groups, {
        includeNameTagGrooves: Boolean(settings.odooAddon?.enabled),
      }),
    [panels, groups, settings.odooAddon?.enabled]
  );
  const [dragState, setDragState] = useState<{
    instanceId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    rotated: boolean;
    w: number;
    h: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const sheets = optimizationResult.sheets;
  const safeIndex = Math.min(Math.max(0, selectedSheetIndex), Math.max(0, sheets.length - 1));
  const activeSheet = sheets[safeIndex] ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onZoomChange) return;
    function zoomWithWheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (!event.deltaY) return;
      setPanelMenu(null);
      const rect = canvas!.getBoundingClientRect();
      const relX = (canvas!.scrollLeft + (event.clientX - rect.left)) / Math.max(1, canvas!.scrollWidth);
      const relY = (canvas!.scrollTop + (event.clientY - rect.top)) / Math.max(1, canvas!.scrollHeight);
      const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
      onZoomChange?.((value) => {
        const next = Math.max(0.4, Math.min(20, +(value * factor).toFixed(3)));
        requestAnimationFrame(() => {
          if (!canvas) return;
          canvas.scrollLeft = Math.max(0, relX * canvas.scrollWidth - (event.clientX - rect.left));
          canvas.scrollTop = Math.max(0, relY * canvas.scrollHeight - (event.clientY - rect.top));
        });
        return next;
      });
    }
    canvas.addEventListener('wheel', zoomWithWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', zoomWithWheel);
  }, [activeSheet, onZoomChange]);

  const lf = settings.lineFillSettings!;
  const fs = settings.fontSettings!;
  const ts = settings.textSettings!;

  const activeMaterial = useMemo(
    () => (activeSheet ? materials.find((m) => m.id === activeSheet.materialId) ?? null : null),
    [activeSheet, materials]
  );

  const selectedPart = useMemo<PlacedPart | null>(
    () => activeSheet?.parts.find((p) => p.instanceId === selectedInstanceId) ?? null,
    [activeSheet, selectedInstanceId]
  );

  const selectedSourcePanel = useMemo<PanelItem | null>(
    () => (selectedPart ? panels.find((p) => p.id === selectedPart.panelId) ?? null : null),
    [selectedPart, panels]
  );

  const sheetCutLengthInches = useMemo(() => {
    if (!activeSheet) return 0;
    return activeSheet.cuts.reduce((sum, c) => sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
  }, [activeSheet]);

  const edgingPatterns = useMemo(() => jobEdgingPatternMap(sheets, edgingMaterials), [sheets, edgingMaterials]);
  const usedEdgingOnSheet = useMemo(() => {
    if (!activeSheet) return [];
    const ids = sheetEdgingIds(activeSheet.parts).sort((a, b) => (edgingPatterns.get(a) ?? 0) - (edgingPatterns.get(b) ?? 0));
    return ids.map(id => ({ id, name: edgingMaterials.find(material => material.id === id)?.name ?? id }));
  }, [activeSheet, edgingMaterials, edgingPatterns]);

  const uniqueSheetMaterialCount = useMemo(
    () => new Set(sheets.map((s) => s.materialId)).size,
    [sheets]
  );

  const sheetsForActiveMaterial = useMemo(
    () =>
      activeSheet
        ? sheets
            .filter((s) => s.materialId === activeSheet.materialId)
            .reduce((sum, s) => sum + s.repeatCount, 0)
        : 0,
    [sheets, activeSheet]
  );

  const formatPartLabel = (part: PlacedPart, idx: number): string => {
    const mode = settings.diagramLabelling || 'numbers';
    const uid = part.panelUniqueNumber ?? idx + 1;
    if (mode === 'numbers') return String(uid);
    let base = String(idx + 1);
    if (mode === 'letters') base = indexToExcelLetters(uid - 1);
    else if (mode === 'name') base = part.name || String(idx + 1);
    else if (mode === 'name_group') {
      base = part.groupTag ? `${part.name} [${part.groupTag}]` : part.name || String(idx + 1);
    }
    if (settings.panelIdDisplay === 'before') return `#${uid} ${base}`;
    if (settings.panelIdDisplay === 'after') return `${base} #${uid}`;
    return base;
  };

  const handleGenerateNewSeed = () => {
    const newSeed = Math.floor(100_000_000 + Math.random() * 1_900_000_000);
    setSettings((prev) => ({
      ...prev,
      engine: prev.engine === 'legacy' ? 'new_beta' : prev.engine,
      optimizationSeed: newSeed,
      previousSeeds: [newSeed, ...(prev.previousSeeds || []).filter((s) => s !== newSeed)].slice(0, 10),
    }));
  };

  const handleRotateSelectedInstance = () => {
    if (!selectedPart || !activeSheet) return;
    if (activeSheet.locked) return;
    setSettings((prev) => ({
      ...prev,
      manualPlacementOverrides: {
        ...(prev.manualPlacementOverrides || {}),
        [selectedPart.instanceId]: {
          x: selectedPart.x,
          y: selectedPart.y,
          rotated: !selectedPart.rotated,
        },
      },
    }));
  };

  const trimIsUniform = useMemo(() => {
    if (!activeSheet) return true;
    const vals = [activeSheet.trimTop, activeSheet.trimBottom, activeSheet.trimLeft, activeSheet.trimRight];
    return vals.every((v) => Math.abs(v - vals[0]) < 1e-4);
  }, [activeSheet]);

  if (isOptimizing) return <div className="flex-1 bg-[#f4f4f4]" aria-busy="true" />;

  if (!activeSheet && isOptimizationStale) {
    return (
      <div className="relative flex-1 bg-[#f4f4f4] select-none">
        <ReOptimizationOverlay onReOptimize={reOptimize} />
      </div>
    );
  }

  if (!activeSheet) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#f4f4f4] select-none p-8">
        <div className="max-w-md bg-white border border-[#c0c0c0] p-6 text-center space-y-3 shadow-xs">
          <h2 className="text-[16px] font-semibold text-[#222]">No Optimized Sheet Layouts Yet</h2>
          <p className="text-[12px] text-[#555]">
            Add panels on the Input Items tab to automatically generate guillotine cutting diagrams.
          </p>
          {optimizationResult.unplacedParts.length > 0 && (
            <div className="text-left bg-[#fef2f2] border border-[#dc2626] p-2.5 text-[11px] text-[#991b1b] space-y-1">
              <div className="font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Unplaced Parts ({optimizationResult.unplacedParts.length})
              </div>
              {optimizationResult.unplacedParts.map((u) => (
                <div key={u.panelId}>
                  • <strong>{u.name}</strong> (×{u.count}): {u.reason}
                </div>
              ))}
            </div>
          )}
          {onOpenAddPanel && (
            <button
              type="button"
              onClick={onOpenAddPanel}
              className="px-4 py-1.5 bg-gradient-to-b from-white to-[#e2e2e2] hover:from-[#e5f1fb] hover:to-[#cce4f7] border border-[#0078d7] text-[12px] font-medium rounded-[2px] cursor-pointer"
            >
              Add Panel...
            </button>
          )}
        </div>
      </div>
    );
  }

  // Coordinate mapping: Sheet X = sheetLength, Sheet Y = sheetWidth
  // Portrait view (default in Real MaxCut) maps Sheet X vertically and Sheet Y horizontally
  const isPortrait = !rotateLayout;
  const viewW = isPortrait ? activeSheet.sheetWidth : activeSheet.sheetLength;
  const viewH = isPortrait ? activeSheet.sheetLength : activeSheet.sheetWidth;
  const margin = Math.max(viewW, viewH) * 0.06;
  const vbW = viewW + margin * 2;
  const vbH = viewH + margin * 2;
  // At 100%, leave room for dimensions and the controls around the sheet.
  const fitHeight = Math.min(96, 86 * vbH / viewH);
  const fittedWidth = `min(${fitHeight * vbW / vbH * zoom}cqh, ${78 * zoom}cqw)`;

  const mapRect = (sx: number, sy: number, sw: number, sh: number) => {
    const rawX = isPortrait ? sy : sx;
    const rawY = isPortrait ? sx : sy;
    const rw = isPortrait ? sh : sw;
    const rh = isPortrait ? sw : sh;
    const vx = flipLayout ? margin + (viewW - rawX - rw) : margin + rawX;
    const vy = margin + rawY;
    return { vx, vy, vw: rw, vh: rh };
  };

  const mapPoint = (sx: number, sy: number) => {
    const rawX = isPortrait ? sy : sx;
    const rawY = isPortrait ? sx : sy;
    return {
      vx: flipLayout ? margin + (viewW - rawX) : margin + rawX,
      vy: margin + rawY,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || !svgRef.current || activeSheet.locked) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxView = ((e.clientX - dragState.startClientX) / rect.width) * vbW * (flipLayout ? -1 : 1);
    const dyView = ((e.clientY - dragState.startClientY) / rect.height) * vbH;
    const dxSheet = isPortrait ? dyView : dxView;
    const dySheet = isPortrait ? dxView : dyView;

    const minX = activeSheet.trimLeft;
    const minY = activeSheet.trimTop;
    const maxX = Math.max(minX, activeSheet.sheetLength - activeSheet.trimRight - dragState.w);
    const maxY = Math.max(minY, activeSheet.sheetWidth - activeSheet.trimBottom - dragState.h);

    const newX = Math.max(minX, Math.min(maxX, dragState.origX + dxSheet));
    const newY = Math.max(minY, Math.min(maxY, dragState.origY + dySheet));

    setSettings((prev) => ({
      ...prev,
      manualPlacementOverrides: {
        ...(prev.manualPlacementOverrides || {}),
        [dragState.instanceId]: {
          x: newX,
          y: newY,
          rotated: dragState.rotated,
        },
      },
    }));
  };

  const strokeUnit = Math.max(viewW, viewH) / 700;
  const panelFontScale = (fs.screenPanelFontSize || 48) / 48;
  const dimFontScale = (fs.screenPanelDimFontSize || 42) / 42;
  const sheetDimFontScale = (fs.screenSheetDimFontSize || 42) / 42;
  const jobWastagePct = Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0));
  const edgingTotalsList = Object.values(optimizationResult.edgingTotalsByMaterial);
  const panelFill =
    !lf.screenPanelFillColor || lf.screenPanelFillColor.toLowerCase() === '#d2691e'
      ? '#F79646'
      : lf.screenPanelFillColor;

  return (
    <div className="relative flex-1 flex flex-col min-h-0 bg-[#ffffff] text-[#000] select-none overflow-hidden p-[4px] gap-[4px]">
      {isOptimizationStale && <ReOptimizationOverlay onReOptimize={reOptimize} />}
      {showComparison && optimizationResult.usesReferenceLayouts && <LayoutComparison
        reference={optimizationResult} optimize={optimizeWithoutReference} unit={unit}
        onClose={() => setShowComparison(false)}
      />}
      {/* Unplaced Parts Warning Banner */}
      {optimizationResult.unplacedParts.length > 0 && (
        <div className="bg-[#fef2f2] border border-[#dc2626] px-3 py-1 text-[11.5px] text-[#991b1b] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 truncate">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">
              {optimizationResult.unplacedParts.length} panel type(s) could not be placed:
            </span>
            <span className="truncate">
              {optimizationResult.unplacedParts.map((u) => `${u.name} (${u.reason})`).join(' · ')}
            </span>
          </div>
        </div>
      )}

      {/* Main 2-Column Split: Left Optimization Diagram + Right 4-Card Summary Sidebar */}
      <div className="flex-1 min-h-0 flex gap-[5px] overflow-hidden">
        {/* LEFT: Optimization Diagram Frame (1:1 Match to Real MaxCut) */}
        <section className="relative flex-1 min-w-0 flex flex-col border border-[#444444] rounded-[2px] bg-[#ffffff] overflow-hidden">
          {/* Diagram Caption Bar */}
          <div className="mc-dock-header flex items-center justify-between px-[6px] h-[22px] shrink-0">
            <span className="text-[12px] text-[#000] font-normal truncate">
              Optimization Diagram - {activeSheet.materialName} (
              {formatDimension(activeSheet.sheetLength, unit, true)} x{' '}
              {formatDimension(activeSheet.sheetWidth, unit, true)} x{' '}
              {formatDimension(activeMaterial?.thickness ?? 18 / 25.4, unit, true)})
              {activeSheet.subSizeLabel ? ` [${activeSheet.subSizeLabel}]` : ''}
            </span>
            <div className="flex items-center gap-2 text-[10.5px] text-[#333] shrink-0">
              {optimizationResult.usesReferenceLayouts && (
                <button type="button" onClick={() => setShowComparison(true)}
                  className="cursor-pointer border border-[#8e8e8e] bg-white px-1.5 py-0.5">
                  Compare arrangements
                </button>
              )}
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCutSteps}
                  onChange={(e) => setShowCutSteps(e.target.checked)}
                />
                <span>Cut Steps</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOffcuts}
                  onChange={(e) => setShowOffcuts(e.target.checked)}
                />
                <span>Offcuts</span>
              </label>
            </div>
          </div>

          {/* Radial Studio-Grey Canvas Area */}
          <div
            ref={canvasRef}
            data-layout-canvas
            className="flex-1 min-h-0 relative overflow-auto flex"
            style={{
              containerType: 'size',
              alignItems: 'safe center',
              justifyContent: 'safe center',
              background: 'radial-gradient(circle at 52% 48%, #d8d4d4 0%, #b8b0b0 55%, #aba2a2 100%)',
            }}
            onClick={() => setSelectedInstanceId(null)}
          >
            {/* Floating Left Translucent Cards (x=22, y=18) */}
            <div
              className="absolute left-[22px] top-[18px] z-20 w-[216px] flex flex-col gap-3 pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Card A: Layout Details */}
              <div className="bg-[#e6e3e3]/92 rounded-[6px] px-4 py-3 shadow-[0_1px_4px_rgba(0,0,0,0.14)] text-[11.5px] text-[#111] space-y-1.5">
                <div className="text-center font-bold text-[12px] text-[#000] pb-1">
                  Layout Details
                </div>
                <div>Copies of Layout : {activeSheet.repeatCount}</div>
                <div>Panels Per Layout : {activeSheet.parts.length}</div>
                <div>Layout Wastage : {activeSheet.wastePercent.toFixed(2)}%</div>
                <div>Layout Cut Length : {formatDimension(sheetCutLengthInches, unit, true)}</div>
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenMaxCutSettings('layout', 'Saw Kerf')}
                    className="text-[#0028c8] hover:underline cursor-pointer text-left"
                  >
                    Saw Kerf : {formatDimension(activeSheet.kerf, unit, true)}
                  </button>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenMaxCutSettings('layout', 'Sheet Trim Settings')}
                    className="text-[#0028c8] hover:underline cursor-pointer text-left leading-snug"
                  >
                    Sheet Trim : ↑ {formatDimension(activeSheet.trimTop, unit, true)}, ←{' '}
                    {formatDimension(activeSheet.trimLeft, unit, true)}, ↓{' '}
                    {formatDimension(activeSheet.trimBottom, unit, true)}, →{' '}
                    {formatDimension(activeSheet.trimRight, unit, true)}{' '}
                    {trimIsUniform ? '(General)' : '(Custom)'}
                  </button>
                </div>
              </div>

              {/* Card B: Edging Legend */}
              {usedEdgingOnSheet.length > 0 && (
                <div className="bg-[#e6e3e3]/92 rounded-[6px] px-4 py-3 shadow-[0_1px_4px_rgba(0,0,0,0.14)] text-[11.5px] text-[#111] space-y-2">
                  <div className="text-center font-bold text-[12px] text-[#000]">
                    Edging Legend
                  </div>
                  {usedEdgingOnSheet.map(ed => (
                    <div key={ed.id} className="space-y-1">
                      <div className="text-[#111]">{ed.name}</div>
                      <svg viewBox="0 0 150 6" className="w-full h-[6px]">
                        <line
                          x1="0"
                          y1="3"
                          x2="150"
                          y2="3"
                          stroke={lf.screenEdgingLineColor || '#111'}
                          strokeWidth="1.2"
                          strokeDasharray={edgingPattern(edgingPatterns.get(ed.id) ?? 0)}
                        />
                      </svg>
                    </div>
                  ))}
                </div>
              )}

              {/* Card C: Selected Panel Inspector (Appears cleanly when user clicks any panel) */}
              {selectedPart && (
                <div className="bg-[#e6e3e3]/95 rounded-[6px] px-3.5 py-2.5 shadow-[0_1px_4px_rgba(0,0,0,0.18)] text-[11px] text-[#111] space-y-1.5 border border-[#8e8e8e]">
                  <div className="font-bold text-[#0c2d83] truncate">{selectedPart.name}</div>
                  <div>
                    Cut: {formatDimension(selectedPart.cutLength, unit, true)} ×{' '}
                    {formatDimension(selectedPart.cutWidth, unit, true)}
                  </div>
                  <div>
                    Pos: ({formatDimension(selectedPart.x, unit)}, {formatDimension(selectedPart.y, unit)})
                    {selectedPart.rotated ? ' · Rotated 90°' : ''}
                  </div>
                  <div className="flex flex-col gap-1 pt-0.5">
                    <button
                      type="button"
                      disabled={activeSheet.locked}
                      onClick={handleRotateSelectedInstance}
                      className="w-full py-1 px-2 bg-white hover:bg-[#e5f3ff] border border-[#0284c7] text-[#0369a1] rounded-[2px] flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" /> Rotate 90°
                    </button>
                    <div className="grid grid-cols-2 gap-1">
                      {onGoToPanelInputItem && (
                        <button
                          type="button"
                          onClick={() => onGoToPanelInputItem(selectedPart.panelId)}
                          className="py-1 px-1.5 bg-white hover:bg-[#e5f3ff] border border-[#8e8e8e] rounded-[2px] flex items-center justify-center gap-0.5 cursor-pointer"
                        >
                          <ArrowUpRight className="w-3 h-3" /> Input
                        </button>
                      )}
                      {onEditPanel && selectedSourcePanel && (
                        <button
                          type="button"
                          onClick={() => onEditPanel(selectedSourcePanel)}
                          className="py-1 px-1.5 bg-white hover:bg-[#e5f3ff] border border-[#8e8e8e] rounded-[2px] cursor-pointer"
                        >
                          Edit Panel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Center Interactive Sheet SVG */}
            <svg
              ref={svgRef}
              data-sheet-diagram
              style={{ width: fittedWidth, height: 'auto', aspectRatio: `${vbW} / ${vbH}` }}
              viewBox={`0 0 ${vbW} ${vbH}`}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={() => setDragState(null)}
              onPointerLeave={() => setDragState(null)}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedInstanceId(null);
              }}
              className="shrink-0"
            >
              <defs>
                <pattern
                  id="offcutHatch"
                  width={strokeUnit * 10}
                  height={strokeUnit * 10}
                  patternTransform="rotate(45 0 0)"
                  patternUnits="userSpaceOnUse"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={strokeUnit * 10}
                    stroke="#78350f"
                    strokeOpacity="0.28"
                    strokeWidth={strokeUnit * 1.2}
                  />
                </pattern>
              </defs>

              {/* Sheet Outer Dimensions (Top & Left) */}
              <text
                x={margin + viewW / 2}
                y={margin * 0.62}
                textAnchor="middle"
                fill={fs.screenFontColor || '#000000'}
                fontSize={strokeUnit * 12 * sheetDimFontScale}
                fontWeight="500"
              >
                {formatDimension(isPortrait ? activeSheet.sheetWidth : activeSheet.sheetLength, unit, true)}
              </text>
              <text
                x={margin * 0.52}
                y={margin + viewH / 2}
                textAnchor="middle"
                fill={fs.screenFontColor || '#000000'}
                fontSize={strokeUnit * 12 * sheetDimFontScale}
                fontWeight="500"
                transform={`rotate(-90 ${margin * 0.52} ${margin + viewH / 2})`}
              >
                {formatDimension(isPortrait ? activeSheet.sheetLength : activeSheet.sheetWidth, unit, true)}
              </text>

              {/* Raw Sheet Background */}
              <rect
                data-sheet-outline
                x={margin}
                y={margin}
                width={viewW}
                height={viewH}
                fill={lf.screenSheetFillColor || '#ffc000'}
                stroke={lf.screenSheetLineColor || '#000000'}
                strokeWidth={strokeUnit * Math.max(1.2, (lf.screenSheetLineThickness || 6) * 0.35)}
              />

              {/* Sheet Trim Inner Cutting Line (Blue saw-kerf boundary matching Original MaxCut) */}
              {(activeSheet.trimLeft > 0 || activeSheet.trimTop > 0 || activeSheet.trimRight > 0 || activeSheet.trimBottom > 0) && (
                <rect
                  x={margin + (isPortrait ? activeSheet.trimTop : activeSheet.trimLeft)}
                  y={margin + (isPortrait ? activeSheet.trimLeft : activeSheet.trimTop)}
                  width={
                    viewW -
                    (isPortrait
                      ? activeSheet.trimTop + activeSheet.trimBottom
                      : activeSheet.trimLeft + activeSheet.trimRight)
                  }
                  height={
                    viewH -
                    (isPortrait
                      ? activeSheet.trimLeft + activeSheet.trimRight
                      : activeSheet.trimTop + activeSheet.trimBottom)
                  }
                  fill="none"
                  stroke={lf.screenDisplayCutLines !== false ? (lf.screenCutLineColor || '#0078d7') : '#000000'}
                  strokeWidth={Math.max(strokeUnit * 0.7, activeSheet.kerf * 0.55)}
                />
              )}

              {/* Usable Offcuts Hatching (optional toggle) */}
              {showOffcuts &&
                activeSheet.offcuts.map((off, idx) => {
                  const { vx, vy, vw, vh } = mapRect(off.x, off.y, off.width, off.height);
                  return (
                    <g key={`off-${idx}`}>
                      <rect
                        x={vx}
                        y={vy}
                        width={vw}
                        height={vh}
                        fill="url(#offcutHatch)"
                        stroke={off.isReusable ? '#15803d' : '#92400e'}
                        strokeDasharray={`${strokeUnit * 4} ${strokeUnit * 3}`}
                        strokeWidth={strokeUnit * 0.9}
                      />
                      {vw > viewW * 0.09 && vh > viewH * 0.05 && (
                        <text
                          x={vx + vw / 2}
                          y={vy + vh / 2}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={off.isReusable ? '#14532d' : '#78350f'}
                          fontSize={strokeUnit * 9}
                        >
                          {formatDimension(off.width, unit)}×{formatDimension(off.height, unit)}
                        </text>
                      )}
                    </g>
                  );
                })}

              {/* Placed Panels */}
              {activeSheet.parts.map((part, idx) => {
                const { vx, vy, vw, vh } = mapRect(part.x, part.y, part.width, part.height);
                const isSelected = part.instanceId === selectedInstanceId;
                const actionSize = Math.min(vw * 0.8, vh * 0.8, strokeUnit * 34);
                const menuOpen = panelMenu?.sheet === safeIndex && panelMenu.instanceId === part.instanceId;
                const hDimVal = isPortrait ? part.height : part.width;
                const vDimVal = isPortrait ? part.width : part.height;
                const annotations = placePanelText({
                  x: vx, y: vy, width: vw, height: vh, label: formatPartLabel(part, idx),
                  horizontal: formatDimension(hDimVal, unit, true), vertical: formatDimension(vDimVal, unit, true),
                  labelSize: strokeUnit * 11 * panelFontScale, dimensionSize: strokeUnit * 9.5 * dimFontScale,
                  inset: strokeUnit * 4, rotateLabel: ts.screenRotateLabelToLongestSide,
                  hideDimensions: ts.screenHideDimensionsThatDoNotFit,
                });

                const grooves = part.groovesList || [];
                const holes = part.holesList || [];

                return (
                  <g
                    key={part.instanceId}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedInstanceId(part.instanceId);
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedInstanceId(part.instanceId);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedInstanceId(part.instanceId);
                      setPanelMenu({
                        point: { x: e.clientX, y: e.clientY },
                        sheet: safeIndex,
                        instanceId: part.instanceId,
                      });
                    }}
                    style={{ cursor: 'default' }}
                  >
                    <rect
                      x={vx}
                      y={vy}
                      width={vw}
                      height={vh}
                      fill={isSelected ? '#facc15' : panelFill}
                      stroke={isSelected ? '#005a9e' : lf.screenPanelLineColor || '#000000'}
                      strokeWidth={strokeUnit * Math.max(1.1, (lf.screenPanelLineThickness || 6) * 0.3)}
                    />

                    {/* Edging indicators on all 4 edges (accounts for part.rotated, isPortrait & flipLayout) */}
                    {(() => {
                      const inset = Math.min(strokeUnit * 3, vw / 5, vh / 5);
                      const edgeStroke = lf.screenEdgingLineColor || '#111';
                      const edgeWidth =
                        strokeUnit * Math.max(1.2, (lf.screenEdgingLineThickness || 6) * 0.28);

                      const renderEdge = (
                        sx1: number,
                        sy1: number,
                        sx2: number,
                        sy2: number,
                        key: string,
                        edgingId: string,
                      ) => {
                        const edgeDash = edgingPattern(edgingPatterns.get(edgingId) ?? 0, strokeUnit);
                        const a = mapPoint(sx1, sy1);
                        const b = mapPoint(sx2, sy2);
                        const isHoriz = Math.abs(a.vy - b.vy) < 1e-4;
                        if (isHoriz) {
                          const isTop = Math.abs(a.vy - vy) <= Math.abs(a.vy - (vy + vh));
                          const yPos = isTop ? vy + inset : vy + vh - inset;
                          return (
                            <line
                              key={key}
                              x1={Math.min(a.vx, b.vx)}
                              y1={yPos}
                              x2={Math.max(a.vx, b.vx)}
                              y2={yPos}
                              stroke={edgeStroke}
                              strokeWidth={edgeWidth}
                              strokeDasharray={edgeDash}
                            />
                          );
                        }
                        const isLeft = Math.abs(a.vx - vx) <= Math.abs(a.vx - (vx + vw));
                        const xPos = isLeft ? vx + inset : vx + vw - inset;
                        return (
                          <line
                            key={key}
                            x1={xPos}
                            y1={Math.min(a.vy, b.vy)}
                            x2={xPos}
                            y2={Math.max(a.vy, b.vy)}
                            stroke={edgeStroke}
                            strokeWidth={edgeWidth}
                            strokeDasharray={edgeDash}
                          />
                        );
                      };

                      return layoutEdges(part).map((edge, index) => edge.id &&
                        renderEdge(edge.x1, edge.y1, edge.x2, edge.y2, String(index), edge.id));
                    })()}

                    {/* Grooves Overlay */}
                    {lf.screenDisplayGrooveLines &&
                      grooves.map((g) => {
                        const isHoriz = g.edge === 'length1' || g.edge === 'length2';
                        const gRect = isHoriz
                          ? mapRect(
                              part.x + (g.autoLength ? 0 : g.startOffset),
                              g.edge === 'length1'
                                ? part.y + g.edgeOffset
                                : part.y + part.height - g.edgeOffset - g.width,
                              Math.max(0.1, part.width - (g.autoLength ? 0 : g.startOffset + g.endOffset)),
                              g.width
                            )
                          : mapRect(
                              g.edge === 'width1'
                                ? part.x + g.edgeOffset
                                : part.x + part.width - g.edgeOffset - g.width,
                              part.y + (g.autoLength ? 0 : g.startOffset),
                              g.width,
                              Math.max(0.1, part.height - (g.autoLength ? 0 : g.startOffset + g.endOffset))
                            );
                        return (
                          <rect
                            key={g.id}
                            x={gRect.vx}
                            y={gRect.vy}
                            width={Math.max(strokeUnit * 2, gRect.vw)}
                            height={Math.max(strokeUnit * 2, gRect.vh)}
                            fill={lf.screenGrooveLineColor || '#16a34a'}
                            fillOpacity="0.6"
                          />
                        );
                      })}

                    {/* Holes Overlay */}
                    {lf.screenDisplayHoles &&
                      holes.map((h) => {
                        const hx =
                          h.edge === 'width1'
                            ? part.x + h.yPos
                            : h.edge === 'width2'
                              ? part.x + part.width - h.yPos
                              : part.x + h.xPos;
                        const hy =
                          h.edge === 'length1'
                            ? part.y + h.yPos
                            : h.edge === 'length2'
                              ? part.y + part.height - h.yPos
                              : part.y + h.xPos;
                        const pt = mapPoint(hx, hy);
                        return (
                          <circle
                            key={h.id}
                            cx={pt.vx}
                            cy={pt.vy}
                            r={Math.max(strokeUnit * 2.5, h.diameter / 2)}
                            fill="white"
                            fillOpacity="0.55"
                            stroke={lf.screenHoleLineColor || '#7c3aed'}
                            strokeWidth={strokeUnit * 1.4}
                          />
                        );
                      })}

                    {annotations.map((annotation, i) => (
                      <text
                        key={i}
                        x={annotation.x}
                        y={annotation.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={fs.screenFontColor || '#000000'}
                        fontFamily={PANEL_TEXT_FONT}
                        fontSize={annotation.fontSize}
                        transform={annotation.rotated ? `rotate(-90 ${annotation.x} ${annotation.y})` : undefined}
                      >
                        {annotation.text}
                      </text>
                    ))}
                    {isSelected && (
                      <foreignObject x={vx + vw - actionSize - strokeUnit * 2} y={vy + strokeUnit * 2}
                        width={actionSize} height={actionSize}>
                        <button type="button" aria-label="Panel actions" aria-expanded={menuOpen}
                          title="Panel actions"
                          className="grid size-full cursor-pointer place-items-center rounded-full border border-sky-300 bg-white/90 text-sky-900 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-700"
                          onPointerDown={event => event.stopPropagation()}
                          onClick={event => {
                            event.stopPropagation();
                            setPanelMenu(menuOpen ? null : { anchor: event.currentTarget, sheet: safeIndex, instanceId: part.instanceId });
                          }}>
                          <MoreVertical aria-hidden="true" className="size-4/5" />
                        </button>
                      </foreignObject>
                    )}
                  </g>
                );
              })}

              {/* Blue Saw-Kerf Cutting Lines (Always visible when Display Cut Lines is on; numbered circles when Cut Steps is on) */}
              {lf.screenDisplayCutLines !== false &&
                activeSheet.cuts.map((c) => {
                  const isVert = Math.abs(c.x1 - c.x2) < 1e-4;
                  const halfKerf = (activeSheet.kerf || 0) / 2;
                  const dx = isVert ? halfKerf : 0;
                  const dy = isVert ? 0 : halfKerf;
                  const p1 = mapPoint(c.x1 + dx, c.y1 + dy);
                  const p2 = mapPoint(c.x2 + dx, c.y2 + dy);
                  const mx = (p1.vx + p2.vx) / 2;
                  const my = (p1.vy + p2.vy) / 2;
                  const cutColor = lf.screenCutLineColor || '#0078d7';
                  return (
                    <g key={`cut-${c.step}`} style={{ pointerEvents: 'none' }}>
                      <line
                        x1={p1.vx}
                        y1={p1.vy}
                        x2={p2.vx}
                        y2={p2.vy}
                        stroke={cutColor}
                        strokeWidth={
                          showCutSteps
                            ? Math.max(strokeUnit * 1.2, activeSheet.kerf * 0.65)
                            : Math.max(strokeUnit * 0.65, activeSheet.kerf * 0.55)
                        }
                        strokeDasharray={showCutSteps ? `${strokeUnit * 6} ${strokeUnit * 3}` : undefined}
                      />
                      {showCutSteps && (
                        <>
                          <circle
                            cx={mx}
                            cy={my}
                            r={strokeUnit * 6.5}
                            fill="#ffffff"
                            stroke={cutColor}
                            strokeWidth={strokeUnit * 1.1}
                          />
                          <text
                            x={mx}
                            y={my}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={cutColor}
                            fontSize={strokeUnit * 7.5}
                            fontWeight="700"
                          >
                            {c.step}
                          </text>
                        </>
                      )}
                    </g>
                  );
                })}

              {/* Copy count and grain direction belong to the sheet, not the viewport. */}
              {(() => {
                const markerX = margin + viewW / 2;
                const markerTop = margin + viewH * 0.37;
                const markerFontSize = strokeUnit * 26;
                const markerSize = strokeUnit * 52;
                const markerGap = strokeUnit * 7;
                const grainRotation = isPortrait ? 0 : (flipLayout ? -90 : 90);
                const grainTransform = grainRotation
                  ? `rotate(${grainRotation} ${markerX} ${markerTop + markerSize + markerGap + markerSize / 2})`
                  : undefined;
                return (
                  <g
                    aria-label={`Layout copy count X${activeSheet.repeatCount}`}
                    pointerEvents="none"
                  >
                    <text
                      x={markerX}
                      y={markerTop + markerFontSize * 0.82}
                      textAnchor="middle"
                      fill="#ffffff"
                      fillOpacity="0.55"
                      fontSize={markerFontSize}
                      fontWeight="700"
                      letterSpacing="-1"
                    >
                      X{activeSheet.repeatCount}
                    </text>
                    <g transform={grainTransform}>
                      <image
                        href={activeMaterial?.hasGrain ? '/icons/maxcut/grainupdown.png' : '/icons/maxcut/grainanydirection.png'}
                        x={markerX - markerSize / 2}
                        y={markerTop + markerFontSize + markerGap}
                        width={markerSize}
                        height={markerSize}
                        preserveAspectRatio="xMidYMid meet"
                        opacity="0.95"
                      />
                      <text
                        x={markerX}
                        y={markerTop + markerFontSize + markerGap + markerSize * (activeMaterial?.hasGrain ? 0.57 : 0.44)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#ffffff"
                        fontSize={strokeUnit * 8}
                        fontWeight={activeMaterial?.hasGrain ? '600' : '400'}
                        style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.3)', strokeWidth: strokeUnit * 0.35 }}
                      >
                        {activeMaterial?.hasGrain ? 'Grain' : 'No Grain'}
                      </text>
                    </g>
                  </g>
                );
              })()}
            </svg>
          </div>
          {selectedPart && panelMenu?.sheet === safeIndex && panelMenu.instanceId === selectedPart.instanceId && (
            <LayoutPanelActions
              anchor={panelMenu.anchor}
              point={panelMenu.point}
              label={`${selectedPart.name || 'Panel'} · ${formatPartLabel(selectedPart, activeSheet.parts.indexOf(selectedPart))}`}
              materialName={activeSheet.materialName}
              panel={selectedSourcePanel}
              onClose={() => setPanelMenu(null)}
              onUpdate={changes => {
                if (!selectedSourcePanel || Object.entries(changes).every(([key, value]) =>
                  selectedSourcePanel[key as keyof PanelItem] === value)) return;
                setPanels(items => items.map(panel => panel.id === selectedSourcePanel.id ? { ...panel, ...changes } : panel));
              }}
              onGoToInput={onGoToPanelInputItem ? () => onGoToPanelInputItem(selectedPart.panelId) : undefined}
              onEditPanel={onEditPanel && selectedSourcePanel ? () => onEditPanel(selectedSourcePanel) : undefined}
              onEditMaterial={onEditSheetMaterial ? () => onEditSheetMaterial(activeSheet.materialId) : undefined}
              onExport={onExportLayouts}
            />
          )}
          {sheets.length > 1 && onSelectSheetIndex && (
            <nav aria-label="Layout navigation" className="pointer-events-none absolute inset-x-[clamp(8px,2vw,30px)] top-[62%] z-30 flex -translate-y-1/2 justify-between">
              {([
                { label: 'Previous layout', shortcut: 'Left Arrow', key: 'ArrowLeft', index: safeIndex - 1, Icon: ArrowLeft },
                { label: 'Next layout', shortcut: 'Right Arrow', key: 'ArrowRight', index: safeIndex + 1, Icon: ArrowRight },
              ]).map(({ label, shortcut, key, index, Icon }) => (
                <button
                  key={key}
                  type="button"
                  disabled={index < 0 || index >= sheets.length}
                  onClick={() => onSelectSheetIndex(index)}
                  title={`${label} (${shortcut})`}
                  aria-label={label}
                  aria-keyshortcuts={key}
                  className="pointer-events-auto relative grid size-[clamp(54px,5vw,76px)] place-items-center rounded-full border-2 border-white/80 bg-[#716969]/80 text-white enabled:cursor-pointer enabled:hover:bg-[#575151] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-35"
                >
                  <Icon aria-hidden="true" className="size-1/2" />
                  {showShortcuts && <ShortcutBadge label={shortcut} className="-top-2 left-1/2 -translate-x-1/2 whitespace-nowrap" />}
                </button>
              ))}
            </nav>
          )}
        </section>

        {/* Scroll the summary cards as a single column. */}
        <aside className="w-[clamp(220px,16vw,300px)] shrink-0 flex flex-col gap-[5px] overflow-y-auto bg-[#ffffff] text-[12px] text-[#000]">
          {/* Card 1: Total Quantity of Sheets */}
          <div className="border border-[#444444] rounded-[1px] bg-[#ededed] shrink-0">
            <div className="mc-dock-header px-1.5 h-[22px] flex items-center text-[12px] text-[#000]">
              Total Quantity of Sheets
            </div>
            <div className="py-2 text-center text-[32px] font-bold leading-none text-[#000]">
              {optimizationResult.totalPhysicalSheets}
            </div>
          </div>

          {/* Card 2: Job Summary */}
          <div className="border border-[#444444] rounded-[1px] bg-[#ededed] shrink-0">
            <div className="mc-dock-header px-1.5 h-[22px] flex items-center text-[12px] text-[#000]">
              Job Summary
            </div>
            <div className="p-2 space-y-1.5 text-[12px] text-[#000]">
              <div>Total Sheet Materials : {uniqueSheetMaterialCount}</div>
              <div>Unique Layouts : {sheets.length}</div>
              <div>Job Wastage : {jobWastagePct.toFixed(2)}%</div>
              <div>Total Panels : {optimizationResult.totalPartsPlaced}</div>
              {machiningTotals.totalGrooveInches > 0 && (
                <div>
                  Total Grooving : {formatDimension(machiningTotals.totalGrooveInches, unit, true)}
                </div>
              )}
              {machiningTotals.totalHoleCount > 0 && (
                <div>Total Holes : {machiningTotals.totalHoleCount}</div>
              )}
              <div>
                <button
                  type="button"
                  onClick={handleGenerateNewSeed}
                  title="Click to try a new random optimization seed"
                  className="text-[#0028c8] hover:underline cursor-pointer text-left"
                >
                  Optimization Seed : {optimizationResult.seedUsed ?? settings.optimizationSeed ?? 1854737584}
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: Job Edging */}
          <div className="border border-[#444444] rounded-[1px] bg-[#ededed] shrink-0">
            <div className="mc-dock-header px-1.5 h-[22px] flex items-center text-[12px] text-[#000]">
              Job Edging
            </div>
            <div className="p-2 space-y-2.5 text-[12px] text-[#000]">
              {edgingTotalsList.length === 0 ? (
                <div className="text-[#666] italic text-[11px]">No edging used</div>
              ) : (
                edgingTotalsList.map((ed) => {
                  const totalMm = ed.withWastageFeet * 12 * 25.4;
                  const formatted =
                    unit === 'mm' || unit === 'cm' || unit === 'm'
                      ? `${Math.round(totalMm)} mm`
                      : `${ed.withWastageFeet.toFixed(2)} ft`;
                  return (
                    <div key={ed.edgingId} className="leading-snug">
                      <div>{ed.name}</div>
                      <div>Total Length: {formatted}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Card 4: Selected Material Summary */}
          <div className="border border-[#444444] rounded-[1px] bg-[#ededed] flex flex-col shrink-0">
            <div className="mc-dock-header px-1.5 h-[22px] flex items-center text-[12px] text-[#000] shrink-0">
              Selected Material Summary
            </div>
            <div className="p-2 space-y-1 text-[12px] text-[#000]">
              <div>
                <button
                  type="button"
                  onClick={() => onEditSheetMaterial?.(activeSheet.materialId)}
                  className="text-[#0028c8] hover:underline cursor-pointer text-left"
                >
                  {activeSheet.materialName}
                </button>
              </div>
              <div>Number of Sheets : {sheetsForActiveMaterial}</div>
              <div>Length : {formatDimension(activeSheet.sheetLength, unit, true)}</div>
              <div>Width : {formatDimension(activeSheet.sheetWidth, unit, true)}</div>
              <div>
                Thickness : {formatDimension(activeMaterial?.thickness ?? 18 / 25.4, unit, true)}
              </div>
            </div>
          </div>

          {/* Card 5: Layout Settings */}
          <div className="border border-[#444444] rounded-[1px] bg-[#ededed] shrink-0">
            <div className="mc-dock-header px-1.5 h-[22px] flex items-center text-[12px] text-[#000] shrink-0">
              Layout Settings
            </div>
            <div className="p-2 space-y-1.5 text-[12px] text-[#000]">
              <div>
                Optimization Method :{' '}
                <button
                  type="button"
                  onClick={() => onOpenMaxCutSettings('layout', 'Optimization Method')}
                  className="text-[#0028c8] hover:underline cursor-pointer"
                >
                  {settings.mode === 'length_first'
                    ? 'Multistage - Length First'
                    : settings.mode === 'width_first'
                      ? 'Multistage - Width First'
                      : 'Normal'}
                </button>
              </div>
              <div>
                Panel Labeling :{' '}
                <button
                  type="button"
                  onClick={() => onOpenMaxCutSettings('layout', 'Panel Labeling')}
                  className="text-[#0028c8] hover:underline cursor-pointer"
                >
                  {settings.diagramLabelling === 'letters'
                    ? 'Letters'
                    : settings.diagramLabelling === 'name'
                      ? 'Panel Name'
                      : settings.diagramLabelling === 'name_group'
                        ? 'Panel Name + Group Name'
                        : 'Numbers'}
                </button>
              </div>
              <div>
                Wastage Placement :{' '}
                <button
                  type="button"
                  onClick={() => onOpenMaxCutSettings('layout', 'Wastage Placement')}
                  className="text-[#0028c8] hover:underline cursor-pointer"
                >
                  {settings.wastagePlacement === 'group_bottom' ? 'Group at Bottom' : 'Maximize'}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
