import React, { useMemo, useState } from 'react';
import { useProjectStore } from '../store/useProjectStore';
import { computeJobCosting } from '../core/costingEngine';
import { formatCurrency } from '../core/currency';
import { ReOptimizationOverlay } from './ReOptimizationOverlay';

interface SummaryTabProps {
  onOpenAddPanel?: () => void;
}

const SLICE_PALETTE = [
  '#98d0de', // Pastel Teal (Slice 1)
  '#ef919e', // Pastel Coral Pink (Slice 2)
  '#f6d265', // Pastel Gold
  '#98d89b', // Pastel Green
  '#c4b5fd', // Pastel Lavender
  '#f9a8d4', // Pastel Rose
];

export const SummaryTab: React.FC<SummaryTabProps> = ({ onOpenAddPanel }) => {
  const {
    unit,
    materials,
    edgingMaterials,
    panels,
    edgingItems,
    hardware,
    labour,
    groups,
    jobDetails,
    settings,
    optimizationResult,
    isOptimizationStale,
    reOptimize,
  } = useProjectStore();

  const [selectedRowId, setSelectedRowId] = useState<string>('');

  const costing = useMemo(
    () =>
      computeJobCosting({
        panels,
        edgingItems,
        hardware,
        labour,
        groups,
        materials,
        edgingMaterials,
        jobDetails,
        settings,
        optimizationResult,
      }),
    [
      panels,
      edgingItems,
      hardware,
      labour,
      groups,
      materials,
      edgingMaterials,
      jobDetails,
      settings,
      optimizationResult,
    ]
  );

  const showProfit = settings.summaryDisplay?.showProfit !== false;
  const showPricingGraph = settings.summaryDisplay?.showPricingGraph !== false;
  const showUtilGraph = settings.summaryDisplay?.showSheetUtilizationGraph !== false;

  const hasAnyItems =
    panels.length > 0 ||
    edgingItems.length > 0 ||
    hardware.length > 0 ||
    labour.length > 0 ||
    (jobDetails.deliveryCharge || 0) > 0;

  if (!hasAnyItems) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-[#ffffff] select-none p-8">
        <div className="max-w-md text-center space-y-3 bg-[#f5f5f5] border border-[#444444] p-6 shadow-xs">
          <h2 className="text-[16px] font-semibold text-[#222]">No Job Resources to Summarize</h2>
          <p className="text-[12px] text-[#555]">
            Add panels, edging, hardware, or labour in the Input Items tab to view the Business Edition
            resource breakdown, dual-tax totals, profit margins, and sheet utilization charts.
          </p>
          {onOpenAddPanel && (
            <button
              type="button"
              onClick={onOpenAddPanel}
              className="mc-gloss-btn px-4 py-1.5 text-[12px] cursor-pointer"
            >
              Add First Panel...
            </button>
          )}
        </div>
      </div>
    );
  }

  const isMetric = unit === 'mm' || unit === 'cm' || unit === 'm';
  const utilUnitHeader = isMetric ? 'Per Square Meter' : 'Per Square Foot';

  // Pie slices for Sheet Utilization Graph (matching Real MaxCut #98D0DE / #EF919E pastel pie)
  const pieSlices = useMemo(() => {
    const items = costing.materialUtilization.map((u, idx) => {
      const val = isMetric
        ? (u.usedAreaSqIn * 25.4 * 25.4) / 1_000_000
        : u.usedAreaSqIn / 144;
      return {
        id: u.materialId,
        name: u.materialName,
        value: Math.max(0.01, val),
        color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
      };
    });
    const total = items.reduce((s, it) => s + it.value, 0) || 1;
    let angle = -Math.PI / 2;
    return items.map((it) => {
      const frac = it.value / total;
      const startAngle = angle;
      const endAngle = angle + frac * Math.PI * 2;
      angle = endAngle;
      const midAngle = (startAngle + endAngle) / 2;
      return { ...it, frac, startAngle, endAngle, midAngle };
    });
  }, [costing.materialUtilization, isMetric]);

  const maxLinePrice = Math.max(1, ...costing.lines.map((l) => l.linePrice));

  const describePieSlice = (cx: number, cy: number, r: number, start: number, end: number) => {
    if (end - start >= Math.PI * 1.999) {
      return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
    }
    const x1 = cx + r * Math.cos(start);
    const y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
  };

  return (
    <div className="relative h-full w-full flex bg-[#ffffff] text-[#000] select-none overflow-hidden p-[4px] gap-[6px]">
      {isOptimizationStale && <ReOptimizationOverlay onReOptimize={reOptimize} />}
      {/* LEFT COLUMN (~62%): Resources Summary + Bottom-Right Financial Totals */}
      <section className="flex-[62] min-w-0 flex flex-col overflow-hidden">
        {/* Bordered Resources Summary Table Box */}
        <div className="flex-1 min-h-0 flex flex-col border border-[#444444] rounded-[2px] bg-[#ffffff] overflow-hidden">
          <div className="mc-dock-header px-[6px] h-[22px] flex items-center text-[12px] text-[#000] shrink-0">
            Resources Summary
          </div>

          <div className="flex-1 min-h-0 overflow-auto bg-[#ffffff]">
            <table className="w-full border-collapse text-[11.5px]">
              <thead className="sticky top-0 bg-[#ffffff] border-b border-[#efefef] text-[#222] z-10">
                <tr>
                  <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2]">
                    Resource Name
                  </th>
                  <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2] w-[86px]">
                    Price per Unit
                  </th>
                  <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2] w-[112px]">
                    Unit Description
                  </th>
                  <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2] w-[72px]">
                    Units
                  </th>
                  {showProfit && (
                    <>
                      <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2] w-[82px]">
                        Line Cost
                      </th>
                      <th className="text-center px-2 py-1 font-normal border-r border-[#f2f2f2] w-[82px]">
                        Line Profit
                      </th>
                    </>
                  )}
                  <th className="text-center px-2 py-1 font-normal w-[86px]">
                    Line Price
                  </th>
                </tr>
              </thead>
              <tbody>
                {costing.lines.map((row, idx) => {
                  const sel = row.id === selectedRowId || (!selectedRowId && idx === 0);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedRowId(row.id)}
                      className={`h-[22px] cursor-pointer text-[#3f5089] ${
                        sel ? 'bg-[#e8e8e6] text-[#283566]' : 'bg-[#ffffff] hover:bg-[#f2f8fe]'
                      }`}
                    >
                      <td className="px-2 py-0.5 truncate max-w-[200px]" title={row.name}>
                        {row.name}
                      </td>
                      <td className="px-2 py-0.5 text-left whitespace-nowrap">
                        {formatCurrency(row.unitPrice, settings)}
                      </td>
                      <td className="px-2 py-0.5 whitespace-nowrap">{row.unitDescription}</td>
                      <td className="px-2 py-0.5 whitespace-nowrap">{row.unitsFormatted}</td>
                      {showProfit && (
                        <>
                          <td className="px-2 py-0.5 whitespace-nowrap">
                            {formatCurrency(row.lineCost, settings)}
                          </td>
                          <td className="px-2 py-0.5 whitespace-nowrap">
                            {formatCurrency(row.lineProfit, settings)}
                          </td>
                        </>
                      )}
                      <td className="px-2 py-0.5 whitespace-nowrap">
                        {formatCurrency(row.linePrice, settings)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Classic Scrollbar Track */}
          <div className="h-[16px] border-t border-[#efefef] bg-[#fafafa] flex items-center justify-between px-1 shrink-0">
            <div className="flex items-center gap-1">
              <span className="text-[9px] text-[#b0b0b0] px-0.5">◂</span>
              <div className="w-full max-w-[340px] h-[11px] bg-[#d0d0d0] rounded-[1px]" />
            </div>
            <span className="text-[9px] text-[#b0b0b0] px-0.5">▸</span>
          </div>
        </div>

        {/* Bottom-Right Totals Block (Matching Real MaxCut Summary Screenshot 1:1) */}
        <div className="shrink-0 bg-[#ffffff] pt-2 pb-1 pr-3 flex flex-col items-end space-y-1 text-[12px] text-[#111]">
          {showProfit && (
            <div className="flex items-center justify-end gap-3">
              <span>Cost</span>
              <span className="min-w-[85px] text-right font-normal text-[#3f5089]">
                {formatCurrency(costing.totalCost, settings)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-end gap-3">
            <span>Sub Total</span>
            <span className="min-w-[85px] text-right font-normal">
              {formatCurrency(costing.subtotalBeforeDiscount, settings)}
            </span>
          </div>
          {costing.discountPercent > 0 && (
            <div className="flex items-center justify-end gap-3 text-[#b45309]">
              <span>Discount ({costing.discountPercent}%)</span>
              <span className="min-w-[85px] text-right">
                -{formatCurrency(costing.discountAmount, settings)}
              </span>
            </div>
          )}
          {costing.tax1Percent > 0 && (
            <div className="flex items-center justify-end gap-3">
              <span>
                {costing.tax1Name} ({costing.tax1Percent}%)
              </span>
              <span className="min-w-[85px] text-right">
                {formatCurrency(costing.tax1Amount, settings)}
              </span>
            </div>
          )}
          {costing.tax2Percent > 0 && (
            <div className="flex items-center justify-end gap-3">
              <span>
                {costing.tax2Name} ({costing.tax2Percent}%)
              </span>
              <span className="min-w-[85px] text-right">
                {formatCurrency(costing.tax2Amount, settings)}
              </span>
            </div>
          )}
          {showProfit && (
            <div className="flex items-center justify-end gap-3">
              <span>Profit</span>
              <span className="min-w-[85px] text-right font-normal text-[#3f5089]">
                {formatCurrency(costing.totalProfit, settings)}
              </span>
            </div>
          )}
          <div className="flex items-baseline justify-end gap-3 pt-0.5">
            <span className="text-[12px] text-[#111]">Grand Total</span>
            <span className="text-[24px] leading-none font-normal text-[#000]">
              {formatCurrency(costing.grandTotal, settings)}
            </span>
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN (~38%): Stacked Pricing Graph + Sheet Utilization Graph */}
      {(showPricingGraph || showUtilGraph) && (
        <aside className="flex-[38] min-w-[320px] flex flex-col gap-[6px] overflow-hidden">
          {/* Card 1: Pricing Graph */}
          {showPricingGraph && (
            <div className="flex-1 min-h-0 flex flex-col border border-[#444444] rounded-[2px] bg-[#fcfcfc] overflow-hidden">
              <div className="mc-dock-header px-[6px] h-[22px] flex items-center text-[12px] text-[#000] shrink-0">
                Pricing Graph
              </div>
              <div className="flex-1 min-h-0 flex items-center p-3 gap-3 overflow-hidden">
                {/* Left Bar Chart Area */}
                <div className="flex-1 h-full flex flex-col justify-center gap-2 min-w-0">
                  {costing.lines.slice(0, 8).map((row, idx) => {
                    const wPct = row.linePrice > 0 ? Math.max(4, (row.linePrice / maxLinePrice) * 100) : 0;
                    const color = SLICE_PALETTE[idx % SLICE_PALETTE.length];
                    return (
                      <div key={row.id} className="flex items-center gap-2 text-[10px]">
                        <div className="flex-1 h-[16px] bg-[#f4f4f4] border border-[#e5e5e5] flex items-center overflow-hidden">
                          {wPct > 0 && (
                            <div
                              className="h-full border-r border-black/15"
                              style={{ width: `${wPct}%`, backgroundColor: color }}
                            />
                          )}
                        </div>
                        <span className="w-[52px] text-right text-[#333] shrink-0">
                          {formatCurrency(row.linePrice, settings)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Right Resources Legend */}
                <div className="w-[185px] shrink-0 flex flex-col justify-center gap-1.5 text-[11px] overflow-y-auto max-h-full">
                  <div className="font-bold text-[#111] text-[11.5px] pb-0.5">Resources</div>
                  {costing.lines.map((row, idx) => (
                    <div key={row.id} className="flex items-center gap-1.5 truncate">
                      <span
                        className="w-[14px] h-[12px] rounded-[2px] border border-black/25 shrink-0"
                        style={{ backgroundColor: SLICE_PALETTE[idx % SLICE_PALETTE.length] }}
                      />
                      <span className="truncate text-[#111]" title={row.name}>
                        {row.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Card 2: Sheet Utilization Graph - Per Square Meter */}
          {showUtilGraph && (
            <div className="flex-1 min-h-0 flex flex-col border border-[#444444] rounded-[2px] bg-[#fcfcfc] overflow-hidden">
              <div className="mc-dock-header px-[6px] h-[22px] flex items-center text-[12px] text-[#000] shrink-0">
                Sheet Utilization Graph - {utilUnitHeader}
              </div>
              <div className="flex-1 min-h-0 flex items-center justify-between p-3 gap-3 overflow-hidden">
                {/* Left 2D Pastel Pie Chart (Matching Real MaxCut Screenshot 1:1) */}
                <div className="flex-1 h-full flex items-center justify-center min-w-0">
                  <svg viewBox="0 0 220 220" className="w-full max-w-[215px] h-full max-h-[215px]">
                    {pieSlices.length === 0 ? (
                      <circle cx="110" cy="110" r="88" fill="#e5e7eb" stroke="#999" strokeWidth="1" />
                    ) : (
                      pieSlices.map((sl) => {
                        const d = describePieSlice(110, 110, 92, sl.startAngle, sl.endAngle);
                        const labelR = 64;
                        const lx = 110 + labelR * Math.cos(sl.midAngle);
                        const ly = 110 + labelR * Math.sin(sl.midAngle);
                        return (
                          <g key={sl.id}>
                            <path d={d} fill={sl.color} stroke="#777777" strokeWidth="0.9" />
                            <rect
                              x={lx - 15}
                              y={ly - 8}
                              width="30"
                              height="15"
                              rx="2"
                              fill={sl.color}
                              stroke="#555"
                              strokeWidth="0.7"
                            />
                            <text
                              x={lx}
                              y={ly + 0.5}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fontSize="9.5"
                              fill="#ffffff"
                              fontWeight="600"
                            >
                              {sl.value.toFixed(2)}
                            </text>
                          </g>
                        );
                      })
                    )}
                  </svg>
                </div>

                {/* Right Sheets Legend */}
                <div className="w-[175px] shrink-0 flex flex-col justify-center gap-1.5 text-[11px] overflow-y-auto max-h-full">
                  <div className="font-bold text-[#111] text-[11.5px] pb-0.5">Sheets</div>
                  {pieSlices.map((sl) => (
                    <div key={sl.id} className="flex items-center gap-1.5 truncate">
                      <span
                        className="w-[14px] h-[12px] rounded-[2px] border border-black/25 shrink-0"
                        style={{ backgroundColor: sl.color }}
                      />
                      <span className="truncate text-[#111]" title={sl.name}>
                        {sl.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
