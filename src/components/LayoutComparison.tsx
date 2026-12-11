import { useEffect, useState } from 'react';
import { layoutEdges } from '../core/layoutEdging';
import type { OptimizationResult, OptimizedSheet, UnitSystem } from '../core/types';
import { formatDimension } from '../core/units';

function Arrangement({ title, sheets, unit }: { title: string; sheets: OptimizedSheet[]; unit: UnitSystem }) {
  const [index, setIndex] = useState(0);
  const sheet = sheets[index] ?? sheets[0];
  if (!sheet) return <div>{title} has no layouts for this material.</div>;
  const rows = new Map<string, number>();
  sheet.parts.forEach(part => {
    const size = [part.cutLength, part.cutWidth].map(value => formatDimension(value, unit, true)).join(' × ');
    rows.set(size, (rows.get(size) ?? 0) + 1);
  });
  return <div className="min-w-0 border border-[#aaa] bg-white p-3">
    <label className="flex flex-wrap items-center justify-between gap-2">
      <strong>{title}</strong>
      <select className="border border-[#999] px-1" value={index} onChange={event => setIndex(Number(event.target.value))}>
        {sheets.map((item, i) => <option value={i} key={item.id}>Layout {i + 1} · {item.repeatCount}× · {item.yieldPercent.toFixed(1)}% used</option>)}
      </select>
    </label>
    <svg aria-label={`${title} sheet arrangement`} className="mx-auto my-2 block h-[34vh] max-w-full" viewBox={`0 0 ${sheet.sheetWidth} ${sheet.sheetLength}`}>
      <rect width={sheet.sheetWidth} height={sheet.sheetLength} fill="#f0f0f0" stroke="#555" strokeWidth=".25"/>
      {sheet.parts.map(part => <g key={part.instanceId}>
        <rect x={part.y} y={part.x} width={part.height} height={part.width} fill="#e2edf9" stroke="#344e68" strokeWidth=".15"/>
        {layoutEdges(part).map((edge, side) => edge.id && <line key={side} x1={edge.y1} y1={edge.x1} x2={edge.y2} y2={edge.x2} stroke="#111" strokeWidth=".2" strokeDasharray=".55 .28"/>)}
      </g>)}
    </svg>
    <table className="w-full tabular-nums">
      <thead><tr className="border-b text-left"><th>Panel size</th><th className="text-right">Qty per sheet</th></tr></thead>
      <tbody>{[...rows].map(([size, quantity]) => <tr key={size}><td>{size}</td><td className="text-right">{quantity}</td></tr>)}</tbody>
    </table>
  </div>;
}

export function LayoutComparison({ reference, optimize, unit, onClose }: {
  reference: OptimizationResult; optimize: () => OptimizationResult; unit: UnitSystem; onClose: () => void;
}) {
  const [baseline, setBaseline] = useState<OptimizationResult>();
  const [material, setMaterial] = useState('');
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    const timer = window.setTimeout(() => setBaseline(optimize()), 30);
    return () => window.clearTimeout(timer);
  }, [optimize]);
  const names = [...new Map([...reference.sheets, ...(baseline?.sheets ?? [])].map(sheet => [
    sheet.materialId, sheet.materialName,
  ])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const sheetsFor = (result: OptimizationResult, id: string) => result.sheets.filter(sheet => sheet.materialId === id);
  const count = (result: OptimizationResult, id: string) => sheetsFor(result, id).reduce((sum, sheet) => sum + sheet.repeatCount, 0);
  const current = material || (baseline && names.find(([id]) => count(baseline, id) !== count(reference, id))?.[0]) || names[0]?.[0];
  return <div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-6" role="dialog" aria-modal="true" aria-label="Compare sheet arrangements">
    <div className="max-h-[90vh] w-full max-w-5xl overflow-auto border border-[#888] bg-[#f5f5f5] p-4 text-[13px] shadow-xl">
      <div className="mb-3 flex justify-between gap-3"><strong>Compare sheet arrangements</strong>
        <button autoFocus className="border border-[#999] bg-white px-2" onClick={onClose}>Close</button>
      </div>
      {!baseline ? <p role="status">Calculating the optimizer arrangement…</p> : <>
        <table className="mb-3 w-full border-collapse text-left tabular-nums">
          <thead><tr className="border-b"><th>Material</th><th>Optimizer sheets</th><th>Reference sheets</th><th>Difference</th></tr></thead>
          <tbody>{names.map(([id, name]) => {
            const before = count(baseline, id), after = count(reference, id);
            return <tr key={id} className={current === id ? 'bg-[#dcecff]' : ''}>
              <td><button className="cursor-pointer px-1 py-1 underline" aria-pressed={current === id} onClick={() => setMaterial(id)}>{name}</button></td>
              <td>{before}</td><td>{after}</td><td>{before - after}</td>
            </tr>;
          })}</tbody>
          <tfoot><tr className="border-t font-semibold"><td>Total</td><td>{baseline.totalPhysicalSheets}</td>
            <td>{reference.totalPhysicalSheets}</td><td>{baseline.totalPhysicalSheets - reference.totalPhysicalSheets}</td></tr></tfoot>
        </table>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Arrangement key={`optimizer-${current}`} title="Optimizer" sheets={sheetsFor(baseline, current)} unit={unit}/>
          <Arrangement key={`reference-${current}`} title="Reference" sheets={sheetsFor(reference, current)} unit={unit}/>
        </div>
      </>}
    </div>
  </div>;
}
