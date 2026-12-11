import React, { useEffect, useState } from 'react';
import { Copy, Plus, Trash2, X } from 'lucide-react';
import { PanelGrooveItem, PanelHoleItem, UnitSystem } from '../core/types';
import { formatDimension, parseDimension } from '../core/units';
import { useProjectStore } from '../store/useProjectStore';

interface GroovesHolesModalProps {
  isOpen: boolean;
  initialTab: 'grooves' | 'holes';
  panelLength: number; // canonical inches
  panelWidth: number;  // canonical inches
  unit: UnitSystem;
  grooves: PanelGrooveItem[];
  holes: PanelHoleItem[];
  onSave: (grooves: PanelGrooveItem[], holes: PanelHoleItem[]) => void;
  onClose: () => void;
}

const EDGE_LABELS: Record<PanelGrooveItem['edge'], string> = {
  length1: 'Length 1 (Top)',
  length2: 'Length 2 (Bottom)',
  width1: 'Width 1 (Left)',
  width2: 'Width 2 (Right)',
};

export const GroovesHolesModal: React.FC<GroovesHolesModalProps> = ({
  isOpen,
  initialTab,
  panelLength,
  panelWidth,
  unit,
  grooves,
  holes,
  onSave,
  onClose,
}) => {
  const { settings } = useProjectStore();
  const [tab, setTab] = useState<'grooves' | 'holes'>(initialTab);
  const [localGrooves, setLocalGrooves] = useState<PanelGrooveItem[]>(grooves);
  const [localHoles, setLocalHoles] = useState<PanelHoleItem[]>(holes);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setLocalGrooves(grooves.map((g) => ({ ...g })));
    setLocalHoles(holes.map((h) => ({ ...h })));
  }, [isOpen, initialTab, grooves, holes]);

  if (!isOpen) return null;

  const defGroove = settings.defaultGroove || { widthMm: 4, depthMm: 8, offsetMm: 18 };
  const defHole = settings.defaultHole || { diameterMm: 35, depthMm: 12, edgeOffsetMm: 22, endDistanceMm: 100 };

  const addGroove = () => {
    setLocalGrooves((prev) => [
      ...prev,
      {
        id: `grv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        edge: 'length1',
        edgeOffset: defGroove.offsetMm / 25.4,
        width: defGroove.widthMm / 25.4,
        depth: defGroove.depthMm / 25.4,
        startOffset: 0,
        endOffset: 0,
        autoLength: true,
        label: `Groove ${prev.length + 1}`,
      },
    ]);
  };

  const addHole = () => {
    setLocalHoles((prev) => [
      ...prev,
      {
        id: `hol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        edge: 'length1',
        xPos: defHole.endDistanceMm / 25.4,
        yPos: defHole.edgeOffsetMm / 25.4,
        diameter: defHole.diameterMm / 25.4,
        depth: defHole.depthMm / 25.4,
        label: `Hole ${prev.length + 1}`,
      },
    ]);
  };

  const addHingePairPreset = () => {
    const endDist = defHole.endDistanceMm / 25.4;
    const edgeOff = defHole.edgeOffsetMm / 25.4;
    const dia = defHole.diameterMm / 25.4;
    const dep = defHole.depthMm / 25.4;
    const secondX = Math.max(endDist, panelLength - endDist);
    setLocalHoles((prev) => [
      ...prev,
      {
        id: `hol-${Date.now()}-a`,
        edge: 'length1',
        xPos: endDist,
        yPos: edgeOff,
        diameter: dia,
        depth: dep,
        label: 'Hinge Top',
      },
      {
        id: `hol-${Date.now()}-b`,
        edge: 'length1',
        xPos: secondX,
        yPos: edgeOff,
        diameter: dia,
        depth: dep,
        label: 'Hinge Bottom',
      },
    ]);
  };

  const safeLen = Math.max(1, panelLength || 20);
  const safeWid = Math.max(1, panelWidth || 12);
  const svgW = 280;
  const svgH = 175;
  const pad = 20;
  const scale = Math.min((svgW - pad * 2) / safeLen, (svgH - pad * 2) / safeWid);
  const drawW = safeLen * scale;
  const drawH = safeWid * scale;
  const ox = (svgW - drawW) / 2;
  const oy = (svgH - drawH) / 2;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 select-none text-[12px] text-[#111]">
      <div className="w-full max-w-[min(1040px,95vw)] max-h-[90vh] bg-[#f0f0f0] border border-[#666] shadow-2xl rounded-[3px] flex flex-col overflow-hidden">
        <div className="h-[30px] bg-white border-b border-[#dcdcdc] px-3 flex items-center justify-between shrink-0">
          <span className="font-semibold">Panel Machining — Grooves &amp; Holes Editor (Business Edition)</span>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="bg-[#e6e6e6] border-b border-[#c5c5c5] px-3 pt-1.5 flex gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('grooves')}
            className={`px-3 py-1 rounded-t-[2px] border border-b-0 ${
              tab === 'grooves' ? 'bg-[#f0f0f0] border-[#999] font-semibold -mb-[1px]' : 'bg-[#dadada] border-[#bbb]'
            }`}
          >
            Grooves / Dados ({localGrooves.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('holes')}
            className={`px-3 py-1 rounded-t-[2px] border border-b-0 ${
              tab === 'holes' ? 'bg-[#f0f0f0] border-[#999] font-semibold -mb-[1px]' : 'bg-[#dadada] border-[#bbb]'
            }`}
          >
            Holes / Drilling ({localHoles.length})
          </button>
        </div>

        {/* Content: Live Preview + Editable List */}
        <div className="flex-1 min-h-0 flex gap-3 p-3 overflow-hidden">
          {/* Live Visual Machining Preview */}
          <div className="w-[300px] shrink-0 bg-white border border-[#b5b5b5] p-2.5 flex flex-col items-center">
            <div className="text-[11px] font-semibold text-[#333] mb-1">
              Live Panel Preview ({formatDimension(safeLen, unit, true)} × {formatDimension(safeWid, unit, true)})
            </div>
            <svg width={svgW} height={svgH} className="bg-[#fafafa] border border-[#e5e5e5]">
              <rect
                x={ox}
                y={oy}
                width={drawW}
                height={drawH}
                fill="#fef3c7"
                stroke="#111"
                strokeWidth="1.5"
              />
              {/* Grooves */}
              {localGrooves.map((g) => {
                const gw = Math.max(1.5, g.width * scale);
                const off = g.edgeOffset * scale;
                const sOff = g.autoLength ? 0 : g.startOffset * scale;
                const eOff = g.autoLength ? 0 : g.endOffset * scale;
                if (g.edge === 'length1' || g.edge === 'length2') {
                  const y = g.edge === 'length1' ? oy + off : oy + drawH - off - gw;
                  return (
                    <rect
                      key={g.id}
                      x={ox + sOff}
                      y={y}
                      width={Math.max(2, drawW - sOff - eOff)}
                      height={gw}
                      fill="#16a34a"
                      fillOpacity="0.45"
                      stroke="#15803d"
                      strokeWidth="1"
                    />
                  );
                } else {
                  const x = g.edge === 'width1' ? ox + off : ox + drawW - off - gw;
                  return (
                    <rect
                      key={g.id}
                      x={x}
                      y={oy + sOff}
                      width={gw}
                      height={Math.max(2, drawH - sOff - eOff)}
                      fill="#16a34a"
                      fillOpacity="0.45"
                      stroke="#15803d"
                      strokeWidth="1"
                    />
                  );
                }
              })}
              {/* Holes */}
              {localHoles.map((h) => {
                const r = Math.max(2, (h.diameter / 2) * scale);
                let cx = ox + h.xPos * scale;
                let cy = oy + h.yPos * scale;
                if (h.edge === 'length2') {
                  cy = oy + drawH - h.yPos * scale;
                } else if (h.edge === 'width1') {
                  cx = ox + h.yPos * scale;
                  cy = oy + h.xPos * scale;
                } else if (h.edge === 'width2') {
                  cx = ox + drawW - h.yPos * scale;
                  cy = oy + h.xPos * scale;
                }
                return (
                  <g key={h.id}>
                    <circle cx={cx} cy={cy} r={r} fill="#7c3aed" fillOpacity="0.3" stroke="#6d28d9" strokeWidth="1.2" />
                    <line x1={cx - 3} y1={cy} x2={cx + 3} y2={cy} stroke="#6d28d9" strokeWidth="0.8" />
                    <line x1={cx} y1={cy - 3} x2={cx} y2={cy + 3} stroke="#6d28d9" strokeWidth="0.8" />
                  </g>
                );
              })}
            </svg>
            <div className="mt-2 text-[10.5px] text-[#555] space-y-0.5 self-start">
              <div><span className="inline-block w-2.5 h-2 bg-[#16a34a]/60 border border-[#15803d] mr-1" /> Grooves (exported to CAD DXF &amp; Reports)</div>
              <div><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#7c3aed]/40 border border-[#6d28d9] mr-1" /> Holes (exported to CAD DXF &amp; Reports)</div>
            </div>
          </div>

          {/* Right: Controls & Table */}
          <div className="flex-1 min-w-0 flex flex-col">
            {tab === 'grooves' ? (
              <>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-[11.5px]">Unlimited Panel Grooves / Dados</span>
                  <button
                    type="button"
                    onClick={addGroove}
                    className="h-[24px] px-2.5 bg-white border border-[#0078d7] hover:bg-[#e5f3ff] flex items-center gap-1 rounded-[2px]"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#15803d]" /> Add Groove
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto bg-white border border-[#b5b5b5] p-2 space-y-2">
                  {localGrooves.length === 0 ? (
                    <div className="text-center text-[#777] py-8 text-[11.5px]">
                      No grooves defined. Click &ldquo;Add Groove&rdquo; to add a dado or back-panel rebate.
                    </div>
                  ) : (
                    localGrooves.map((g, idx) => (
                      <div key={g.id} className="border border-[#d4d4d4] bg-[#fafafa] p-2 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">Groove #{idx + 1}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setLocalGrooves((prev) => [
                                  ...prev,
                                  { ...g, id: `grv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` },
                                ])
                              }
                              title="Duplicate"
                              className="p-1 hover:bg-[#e5f3ff] rounded"
                            >
                              <Copy className="w-3 h-3 text-[#0284c7]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setLocalGrooves((prev) => prev.filter((x) => x.id !== g.id))}
                              title="Delete"
                              className="p-1 hover:bg-[#fee2e2] rounded"
                            >
                              <Trash2 className="w-3 h-3 text-[#dc2626]" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          <label className="flex flex-col gap-0.5 col-span-2">
                            <span>Reference Edge</span>
                            <select
                              value={g.edge}
                              onChange={(e) =>
                                setLocalGrooves((prev) =>
                                  prev.map((x) =>
                                    x.id === g.id ? { ...x, edge: e.target.value as PanelGrooveItem['edge'] } : x
                                  )
                                )
                              }
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            >
                              {Object.entries(EDGE_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Offset ({unit})</span>
                            <input
                              type="text"
                              defaultValue={formatDimension(g.edgeOffset, unit, false)}
                              onBlur={(e) => {
                                const v = parseDimension(e.target.value, unit);
                                if (v !== null && v >= 0) {
                                  setLocalGrooves((prev) =>
                                    prev.map((x) => (x.id === g.id ? { ...x, edgeOffset: v } : x))
                                  );
                                }
                              }}
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Width ({unit})</span>
                            <input
                              type="text"
                              defaultValue={formatDimension(g.width, unit, false)}
                              onBlur={(e) => {
                                const v = parseDimension(e.target.value, unit);
                                if (v !== null && v > 0) {
                                  setLocalGrooves((prev) =>
                                    prev.map((x) => (x.id === g.id ? { ...x, width: v } : x))
                                  );
                                }
                              }}
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Depth ({unit})</span>
                            <input
                              type="text"
                              defaultValue={formatDimension(g.depth, unit, false)}
                              onBlur={(e) => {
                                const v = parseDimension(e.target.value, unit);
                                if (v !== null && v > 0) {
                                  setLocalGrooves((prev) =>
                                    prev.map((x) => (x.id === g.id ? { ...x, depth: v } : x))
                                  );
                                }
                              }}
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            />
                          </label>
                          <label className="flex items-center gap-1 col-span-3 pt-3">
                            <input
                              type="checkbox"
                              checked={g.autoLength}
                              onChange={(e) =>
                                setLocalGrooves((prev) =>
                                  prev.map((x) => (x.id === g.id ? { ...x, autoLength: e.target.checked } : x))
                                )
                              }
                            />
                            <span>Full length (through-groove)</span>
                          </label>
                          {!g.autoLength && (
                            <>
                              <label className="flex flex-col gap-0.5 col-span-2">
                                <span>Start Offset ({unit})</span>
                                <input
                                  type="text"
                                  defaultValue={formatDimension(g.startOffset, unit, false)}
                                  onBlur={(e) => {
                                    const v = parseDimension(e.target.value, unit);
                                    if (v !== null && v >= 0) {
                                      setLocalGrooves((prev) =>
                                        prev.map((x) => (x.id === g.id ? { ...x, startOffset: v } : x))
                                      );
                                    }
                                  }}
                                  className="h-[22px] px-1 border border-[#999] bg-white"
                                />
                              </label>
                              <label className="flex flex-col gap-0.5 col-span-2">
                                <span>End Offset ({unit})</span>
                                <input
                                  type="text"
                                  defaultValue={formatDimension(g.endOffset, unit, false)}
                                  onBlur={(e) => {
                                    const v = parseDimension(e.target.value, unit);
                                    if (v !== null && v >= 0) {
                                      setLocalGrooves((prev) =>
                                        prev.map((x) => (x.id === g.id ? { ...x, endOffset: v } : x))
                                      );
                                    }
                                  }}
                                  className="h-[22px] px-1 border border-[#999] bg-white"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-[11.5px]">Unlimited Panel Holes / Drilling</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={addHingePairPreset}
                      className="h-[24px] px-2 bg-[#f5f3ff] border border-[#7c3aed] hover:bg-[#ede9fe] text-[#5b21b6] text-[11px] rounded-[2px]"
                    >
                      + 35mm Hinge Pair
                    </button>
                    <button
                      type="button"
                      onClick={addHole}
                      className="h-[24px] px-2.5 bg-white border border-[#0078d7] hover:bg-[#e5f3ff] flex items-center gap-1 rounded-[2px]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#15803d]" /> Add Hole
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto bg-white border border-[#b5b5b5] p-2 space-y-2">
                  {localHoles.length === 0 ? (
                    <div className="text-center text-[#777] py-8 text-[11.5px]">
                      No holes defined. Click &ldquo;+ 35mm Hinge Pair&rdquo; or &ldquo;Add Hole&rdquo;.
                    </div>
                  ) : (
                    localHoles.map((h, idx) => (
                      <div key={h.id} className="border border-[#d4d4d4] bg-[#fafafa] p-2 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">Hole #{idx + 1}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setLocalHoles((prev) => [
                                  ...prev,
                                  { ...h, id: `hol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` },
                                ])
                              }
                              title="Duplicate"
                              className="p-1 hover:bg-[#e5f3ff] rounded"
                            >
                              <Copy className="w-3 h-3 text-[#0284c7]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setLocalHoles((prev) => prev.filter((x) => x.id !== h.id))}
                              title="Delete"
                              className="p-1 hover:bg-[#fee2e2] rounded"
                            >
                              <Trash2 className="w-3 h-3 text-[#dc2626]" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          <label className="flex flex-col gap-0.5 col-span-2">
                            <span>Edge</span>
                            <select
                              value={h.edge}
                              onChange={(e) =>
                                setLocalHoles((prev) =>
                                  prev.map((x) =>
                                    x.id === h.id ? { ...x, edge: e.target.value as PanelHoleItem['edge'] } : x
                                  )
                                )
                              }
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            >
                              {Object.entries(EDGE_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>X Pos ({unit})</span>
                            <input
                              type="text"
                              defaultValue={formatDimension(h.xPos, unit, false)}
                              onBlur={(e) => {
                                const v = parseDimension(e.target.value, unit);
                                if (v !== null && v >= 0) {
                                  setLocalHoles((prev) =>
                                    prev.map((x) => (x.id === h.id ? { ...x, xPos: v } : x))
                                  );
                                }
                              }}
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Edge Off ({unit})</span>
                            <input
                              type="text"
                              defaultValue={formatDimension(h.yPos, unit, false)}
                              onBlur={(e) => {
                                const v = parseDimension(e.target.value, unit);
                                if (v !== null && v >= 0) {
                                  setLocalHoles((prev) =>
                                    prev.map((x) => (x.id === h.id ? { ...x, yPos: v } : x))
                                  );
                                }
                              }}
                              className="h-[22px] px-1 border border-[#999] bg-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Dia / Dep</span>
                            <div className="flex gap-1">
                              <input
                                type="text"
                                title="Diameter"
                                defaultValue={formatDimension(h.diameter, unit, false)}
                                onBlur={(e) => {
                                  const v = parseDimension(e.target.value, unit);
                                  if (v !== null && v > 0) {
                                    setLocalHoles((prev) =>
                                      prev.map((x) => (x.id === h.id ? { ...x, diameter: v } : x))
                                    );
                                  }
                                }}
                                className="w-1/2 h-[22px] px-1 border border-[#999] bg-white"
                              />
                              <input
                                type="text"
                                title="Depth"
                                defaultValue={formatDimension(h.depth, unit, false)}
                                onBlur={(e) => {
                                  const v = parseDimension(e.target.value, unit);
                                  if (v !== null && v > 0) {
                                    setLocalHoles((prev) =>
                                      prev.map((x) => (x.id === h.id ? { ...x, depth: v } : x))
                                    );
                                  }
                                }}
                                className="w-1/2 h-[22px] px-1 border border-[#999] bg-white"
                              />
                            </div>
                          </label>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#e8e8e8] border-t border-[#ccc] flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSave(localGrooves, localHoles);
              onClose();
            }}
            className="h-[26px] px-5 bg-gradient-to-b from-white to-[#e4e4e4] hover:from-[#e5f1fb] hover:to-[#cce4f7] border border-[#0078d7] rounded-[2px] font-semibold"
          >
            Apply Machining
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[26px] px-4 bg-white border border-[#999] hover:bg-[#eee] rounded-[2px]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
