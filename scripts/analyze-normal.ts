// Run with vite-node scripts/analyze-normal.ts. The search only sees cutting inputs.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { initializeBoardPatternSolver } from '../src/core/boardPatternSelection';
import { runOptimization } from '../src/core/guillotineOptimizer';
import { computePanelDimensions } from '../src/core/panelMath';
import { auditTravel } from './audit-normal-travel';
import type { PanelItem, SheetMaterial, EdgingMaterial, OptimizationSettings } from '../src/core/types';

type Piece = { w: number; h: number };
type Family = Piece & { count: number };
type Board = { page: number; copies: number; parts: Piece[] };
const mm = (x: number) => Math.round(x * 25400) / 1000;
const size = (p: Piece) => p.w + 'x' + p.h;
const inventory = (parts: Piece[]) => parts.map(size).sort().join(' ');
const physical = (boards: Board[]) => boards.flatMap(b => Array<Board>(b.copies).fill(b));
const area = (parts: Piece[]) => parts.reduce((a, p) => a + p.w * p.h, 0);
const fixtures = 'src/core/__tests__/fixtures/';
const job = JSON.parse(readFileSync(fixtures + 'smart-class-375.json', 'utf8')) as {
  panels: PanelItem[]; materials: SheetMaterial[]; edgingMaterials: EdgingMaterial[]; settings: OptimizationSettings;
};
const stock = job.materials.find(m => m.name.startsWith('Summer Oak'))!;
const W = mm(stock.length - stock.trimLeft - stock.trimRight);
const H = mm(stock.width - stock.trimTop - stock.trimBottom);
const K = mm(stock.kerf);
const edges = Object.fromEntries(job.edgingMaterials.map(e => [e.id, e]));
const demand = new Map<string, Family>();
for (const panel of job.panels.filter(p => p.enabled && p.materialId === stock.id)) {
  const dim = computePanelDimensions(panel, edges, job.settings.subtractEdgingFromCutSize);
  const piece = { w: mm(dim.cutLength), h: mm(dim.cutWidth) };
  demand.set(size(piece), { ...piece, count: panel.quantity + (demand.get(size(piece))?.count ?? 0) });
}

// Construct a grid of matching lengths, optionally cap it with one row,
// then stack up to two families of repeated rows in the free side strip.
function blocks(families: Family[]) {
  const candidates = new Map<string, number>();
  const fit = (span: number, dim: number) => Math.floor((span + K) / (dim + K));
  const span = (dim: number, n: number) => (dim + K) * n - K;
  function rows(width: number, height: number) {
    return families.flatMap(p => p.h > height ? [] :
      [Array<Family>(Math.min(p.count, fit(width, p.w))).fill(p)]).filter(row => row.length);
  }
  function save(parts: Family[]) {
    const used = new Map<Family, number>();
    for (const p of parts) {
      const n = (used.get(p) ?? 0) + 1;
      if (n > p.count) return;
      used.set(p, n);
    }
    candidates.set(inventory(parts), area(parts) / (W * H));
  }
  for (const a of families) {
    const cols = fit(W, a.w);
    const across = span(a.w, cols);
    const side = W - across - K;
    if (cols < 2 || cols > a.count || side <= 0) continue;
    for (const b of families) {
      if (a.w !== b.w || a.h < b.h || a.h + b.h + K > H || a.h + b.h < H * 0.8) continue;
      const stack = rows(side, H);
      for (let n = 1; n <= cols; n++) {
        const grid = [...Array<Family>(n).fill(a), ...Array<Family>(2 * cols - n).fill(b)];
        for (const cap of [[], ...rows(across, H - a.h - b.h - 2 * K)]) {
          for (const row of stack) for (const other of [[], ...stack]) {
            const h = row[0].h;
            const j = other.length ? other[0].h : 0;
            if (j > h) continue;
            for (let i = 1; i <= Math.min(fit(H, h), Math.floor(row[0].count / row.length)); i++) {
              const gap = H - span(h, i) - K;
              const times = j ? Math.min(fit(gap, j), Math.floor(other[0].count / other.length)) : 0;
              if (j && times < 1) continue;
              save([...grid, ...cap, ...Array(i).fill(row).flat(), ...Array(times).fill(other).flat()]);
            }
          }
        }
        if (a === b) break;
      }
    }
  }
  return [...candidates.entries()].sort((a, b) => b[1] - a[1]);
}
const ranked = blocks([...demand.values()]);
await initializeBoardPatternSolver();
const run = (preferNormalStripCuts: boolean) => runOptimization(job.panels, job.materials, job.edgingMaterials,
  { ...job.settings, mode: 'normal', engine: 'legacy', referenceLayouts: undefined, preferNormalStripCuts });
const result = run(false);
const strips = run(true);
const drawings = (plan: typeof result) => JSON.stringify(plan.sheets.map(s =>
  [s.materialId, s.repeatCount, s.parts, s.repeatedParts]));
if (result.usesReferenceLayouts || strips.usesReferenceLayouts || drawings(result) !== drawings(strips)) {
  throw Error('Expected two input-only runs with identical panel placements.');
}
const fresh = result.sheets.map((s, i) => ({
  material: s.materialName, page: i + 1, copies: s.repeatCount,
  parts: s.parts.map(p => ({ w: mm(p.width), h: mm(p.height) })),
})).filter(s => s.material === stock.name);
const data: {material: string; copies: number; panels: number[][]; rows: number[][]}[] =
  JSON.parse(readFileSync(fixtures + 'smart-class-normal.json', 'utf8'));
const original = data.map((s, i) => ({
  material: s.material, page: i + 1, copies: s.copies, parts: s.panels.map(([, , w, h]) => ({ w, h })),
})).filter(s => s.material === stock.name);
for (const boards of [original, fresh]) {
  if (inventory(physical(boards).flatMap(b => b.parts)) !==
    inventory([...demand.values()].flatMap(p => Array<Family>(p.count).fill(p)))) throw Error('Inventory mismatch');
}
const hits = original.map(b => ({ page: b.page, copies: b.copies,
  rank: 1 + ranked.findIndex(([key]) => key === inventory(b.parts)) })).filter(h => h.rank);
const scenarios = [
  ['Four large 914 mm panels', (p: Piece) => p.w === 914 && p.h >= 558, 4],
  ['2200 × 630 with 2264 × 558', (p: Piece) => size(p) === '2200x630', 1, '2264x558'],
  ['2200 × 630 with 196 × 904', (p: Piece) => size(p) === '2200x630', 1, '196x904'],
  ['Two or three panels on a board', () => true, 0],
  ['More than 15 panels on a board', () => true, 16],
  ['2300 × 580 with 713 × 608', (p: Piece) => size(p) === '2300x580', 1, '713x608'],
] as const;
const table = scenarios.map(([name, test, minimum, companion]) => {
  const examples = [original, fresh].map(boards => boards.filter(s => minimum === 0
    ? [2, 3].includes(s.parts.length) : s.parts.filter(test).length >= minimum &&
      (!companion || s.parts.some(p => size(p) === companion))));
  return { name, counts: examples.map(g => physical(g).length), pages: examples.map(g => g.map(s => s.page)) };
});
const summary = (boards: Board[]) => {
  const b = physical(boards);
  const frequencies = [...demand.keys()].map(k => b.map(s => s.parts.filter(p => size(p) === k).length).filter(Boolean));
  const inversions = boards.reduce((n, s, i) => n + boards.slice(i + 1).filter(t => area(t.parts) > area(s.parts)).length, 0);
  return { frequencies, inversions, fill: b.map(s => area(s.parts) * 100 / mm(stock.length) / mm(stock.width)) };
};
const stats = [summary(original), summary(fresh)];
console.log({ hits, candidates: ranked.length, inversions: stats.map(s => s.inversions) });
console.table(table.map(t => [t.name, ...t.counts]));
const format = (p: Piece) => p.w + ' × ' + p.h;
const chart = stats.map((s, i) => {
  const line = s.fill.map((v, j) => (j * 20 + 40) + ',' + (215 - (v - 50) * 4)).join(' ');
  return '<polyline fill="none" stroke="' + (i ? '#b95718' : '#006b63') + '" stroke-width="3" points="' + line + '"/>';
}).join('');
const families = [...demand.values()].sort((a,b) => b.count - a.count);
const row = (p: Family) => {
  const index = [...demand.keys()].indexOf(size(p));
  const cells = stats.map(s => s.frequencies[index]);
  return '<tr><td>' + format(p) + '</td><td>' + p.count + '</td>' +
    cells.map(c => '<td>' + c.join(' · ') + '</td>').join('') + '</tr>';
};
const cards = [original, fresh].map(boards => boards.map(s => {
  const mix = [...new Set(s.parts.map(format))].map(k => k + ' (' + s.parts.filter(p => format(p) === k).length + ')');
  return '<tr><td>' + s.page + '</td><td>' + s.copies + '</td><td>' + s.parts.length + '</td><td>' +
    (area(s.parts) * 100 / mm(stock.length) / mm(stock.width)).toFixed(2) + '%</td><td>' + mix.join(', ') + '</td></tr>';
}).join(''));
// Compare each copy in its actual report position. The optimizer has
// already finished before we read any numbered report measurements.
const inputRows = new Map(job.panels.map((p, i) => [p.id, i]));
type Box = { xywh: number[]; symbol: number; row: number; rotation: boolean };
function diagram(parts: Box[], width: number, height: number) {
  const colors = ['#bbe5dc', '#f9d9a7', '#bfd5ee', '#d9ceee', '#bcd7b7', '#f5bcb4'];
  return '<svg role="img" aria-label="Panel arrangement" viewBox="0 0 ' + width + ' ' + height + '">' +
    '<rect width="100%" height="100%" fill="#e4e9ed"/>' +
    parts.map(({ xywh: [x, y, w, h], row, symbol }) =>
      '<g><title>' + w + ' × ' + h + ' mm · X ' + x + ' · Y ' + y + ' · Input row ' + (row + 1) + '</title>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" stroke="#244556" stroke-width="3" fill="' +
      colors[(symbol - 1) % colors.length] + '"/><text text-anchor="middle" dominant-baseline="central" font-size="' +
      Math.min(65, h * 0.8, w * 0.6) + '" x="' + (x + w / 2) + '" y="' + (y + h / 2) + '">' + symbol + '</text></g>'
    ).join('') + '</svg>';
}
const matches = (parts: Box[]) => parts.map(p => JSON.stringify([p.xywh, p.symbol, p.row, p.rotation])).sort().join('|');
const pages = data.flatMap((ref, i) => {
  const sheet = result.sheets[i];
  const material = job.materials.find(m => m.name === ref.material)!;
  const labels = new Set<string>();
  const symbols = ref.panels.map(([, , w, h, rotated]) => {
    const key = rotated ? [h, w].join() : [w, h].join();
    labels.add(key);
    return [...labels].indexOf(key) + 1;
  });
  return ref.rows.map((ids, j) => {
    const expected = ref.panels.map((p, k) => ({
      xywh: p.slice(0, 4), symbol: symbols[k], row: ids[k], rotation: Boolean(p[4]),
    }));
    const parts = j ? sheet?.repeatedParts?.[j - 1] : sheet?.parts;
    const actual = (parts ?? []).map(p => ({
      xywh: [p.x, p.y, p.width, p.height].map(mm), row: inputRows.get(p.panelId)!,
      symbol: p.panelUniqueNumber ?? 0, rotation: p.rotated,
    }));
    const equal = sheet?.materialName === ref.material && sheet.repeatCount === ref.copies &&
      matches(expected) === matches(actual);
    const title = 'Page ' + (i + 1) + (ref.copies > 1 ? ' · Copy ' + (j + 1) + ' of ' + ref.copies : '');
    return { title, equal, html: '<div class="compare" hidden><b>' + (equal ? 'Match' : 'Difference') +
      '</b> · ' + ref.material + ' · ' + expected.length + ' panels<div class="boards"><div class="ref">Original MaxCut' +
      diagram(expected, mm(material.length), mm(material.width)) + '</div><div class="app">App' +
      (sheet ? diagram(actual, mm(sheet.sheetLength), mm(sheet.sheetWidth)) : 'Missing') + '</div></div></div>' };
  });
});
const matched = pages.filter(p => p.equal).length;
console.log('Same-page copies matching geometry, symbols and input rows', matched, '/', result.totalPhysicalSheets);
// MaxCut prints one length for the entire repeat group. Never use a
// reconstructed cut tree from a PDF as a measurement of the actual travel.
const printed: { copies: number; travelMm: number }[] =
  JSON.parse(readFileSync(fixtures + 'smart-class-travel-mm.json', 'utf8'));
const lengthsFor = (plan: typeof result) => plan.sheets.map(s => mm(s.repeatCount * s.cuts.reduce((sum, c) =>
  sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0)));
const lengths = lengthsFor(result), stripLengths = lengthsFor(strips);
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
const reusable = (plan: typeof result) => fmt(plan.sheets.reduce((total, s) => total + s.repeatCount *
  s.offcuts.reduce((sum, o) => sum + (o.isReusable ? mm(o.width) * mm(o.height) / 1e6 : 0), 0), 0));
function largest(s: typeof result.sheets[number]) {
  const piece = s?.offcuts.filter(o => o.isReusable).sort((a,b) => b.width*b.height - a.width*a.height)[0];
  return piece ? fmt(mm(piece.width)) + ' × ' + fmt(mm(piece.height)) : 'None';
}
let index = 0;
const travel = printed.map(({ copies, travelMm }, i) => {
  const start = index;
  index += copies;
  const sameDrawing = pages.slice(start, index).every(p => p.equal);
  const possible = sameDrawing ? auditTravel(result.sheets[i], travelMm, job.settings) : undefined;
  return { start, page: i + 1, copies, travelMm, actual: lengths[i], strip: stripLengths[i],
    trees: possible?.trees, maxArea: possible?.largest,
    saved: largest(result.sheets[i]), alternate: largest(strips.sheets[i]),
    normalMatch: sameDrawing && lengths[i] === travelMm, stripMatch: sameDrawing && stripLengths[i] === travelMm };
});
const travelMatches = travel.filter(row => row.normalMatch).length;
const stripMatches = travel.filter(row => row.stripMatch).length;
const measured = printed.reduce((sum, row) => sum + row.travelMm, 0);
const calculated = lengths.reduce((sum, n) => sum + n, 0);
const stripTotal = stripLengths.reduce((sum, n) => sum + n, 0);
console.log('Matching printed cut lengths', { travelMatches, stripMatches, measured, calculated, stripTotal });
console.table(travel.filter(row => !row.normalMatch || !row.stripMatch));
const ambiguous = travel.filter(row => (row.trees ?? 0) > 1).length;
console.log('Drawings with multiple possible cut trees', ambiguous);
mkdirSync('output', { recursive: true });
writeFileSync('output/Normal-patterns.html', `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Normal mode | Summer Oak patterns</title>
<style>
body{max-width:1000px;margin:40px auto;padding:0 20px;color:#183246;background:#f6f8fa;font:16px/1.55 system-ui}
h1,h2{line-height:1.2}h1{font-size:clamp(28px,4vw,42px)}h2{margin:36px 0 12px}p{max-width:82ch}
strong,.ref{color:#006b63}.app{color:#b95718}section,details{background:white;border:1px solid #d7e1e6;border-radius:9px;padding:16px;margin:12px 0;overflow:auto}
table{border-collapse:collapse;width:100%;font-size:14px;text-align:left;font-variant-numeric:tabular-nums}
td,th{padding:8px;border-bottom:1px solid #e4ebef;vertical-align:top}th{background:#eaf0f3}
summary{cursor:pointer;font-weight:650}small{color:#526978}svg{width:100%}input{font:inherit;padding:6px}tr[hidden]{display:none}
.boards{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:12px;font-weight:650}
.boards svg{display:block;margin-top:6px;fill:#193347}.boards g:hover rect{fill:#fff4bb}
select,button{font:inherit;padding:6px 10px;margin:0 2px 12px 0;background:white;border:1px solid #a4b8c4;border-radius:6px}
@media(max-width:660px){.boards{grid-template-columns:1fr}}
#travel td:not(:first-child),#travel th:not(:first-child){text-align:right}
#travel button{margin:0;padding:2px 8px;cursor:pointer;color:#006b63}
#travel .miss{font-weight:650;color:#9f430a}
#differences:checked ~ table tr[data-equal="true"]{display:none}
@media print{details{break-before:page}tr{break-inside:avoid}}
</style><body>
<strong>SMART CLASS &nbsp; / &nbsp; NORMAL · LEGACY &nbsp; / &nbsp; SEED ${job.settings.optimizationSeed}</strong>
<h1>Normal layout comparison</h1>
<section><h2 style="margin-top:0">${matched} of ${pages.length} physical sheets match on the same page</h2>
<p>Compare positions, sizes, rotations, symbol numbers and reconstructed input rows. Hover over a panel to see its dimensions and position in millimetres. The comparison excludes saw sequences.</p>
<button id="back">Previous</button> <select aria-label="Report page and copy" id="page">
${pages.map(p => '<option>' + p.title + (p.equal ? '' : ' · Difference') + '</option>').join('')}</select> <button id="next">Next</button>
${pages.map(p => p.html).join('')}</section>
<section id="travel">
<h2 style="margin-top:0">Saw travel and reusable offcuts</h2>
<p>MaxCut reports <b class="ref">${fmt(measured)} mm</b> across ${travel.length} drawings.
Both settings keep the same panel positions. The printed lengths include all copies and leave the actual order of cuts unknown.</p>
<table><thead><tr><th>Normal · Maximize</th><th>Length matches</th><th>Travel (mm)</th><th>Cuts</th><th>Reusable area (m²)</th></tr></thead>
<tbody><tr><td>Default</td><td>${travelMatches} / ${travel.length}</td><td>${fmt(calculated)}</td><td>${result.totalCuts}</td><td>${reusable(result)}</td></tr>
<tr><td>Prefer strip cuts in Normal</td><td>${stripMatches} / ${travel.length}</td><td>${fmt(stripTotal)}</td><td>${strips.totalCuts}</td><td>${reusable(strips)}</td></tr></tbody></table>
<p>Compare the largest usable piece on each sheet. Choose <b>Prefer strip cuts in Normal</b> under Wastage Placement to allow smaller offcuts.</p>
<input type="checkbox" id="differences" checked> <label for="differences">Show differences only</label>
<table><thead><tr><th>View page</th><th>Copies</th><th>MaxCut (mm)</th><th>Default (mm)</th><th>Strip cuts (mm)</th>
<th>Default offcut (mm)</th><th>Strip offcut (mm)</th><th>Possible trees</th></tr></thead>
<tbody>${travel.map(row => '<tr data-equal="' + (row.normalMatch && row.stripMatch) + '"><td><button data-index="' + row.start +
  '">Page ' + row.page + '</button></td><td>' + row.copies + '</td><td>' + fmt(row.travelMm) +
  '</td><td class="' + (row.normalMatch ? '' : 'miss') + '">' + (row.actual === undefined ? 'Missing' : fmt(row.actual)) +
  '</td><td class="' + (row.stripMatch ? '' : 'miss') + '">' + (row.strip === undefined ? 'Missing' : fmt(row.strip)) +
  '</td><td>' + row.saved + '</td><td>' + row.alternate + '</td><td>' +
  (row.trees === undefined ? '—' : fmt(row.trees)) + '</td></tr>').join('')}</tbody>
</table>
<p><b>${ambiguous} drawings allow multiple cut trees.</b> A tree describes how each cut splits the stock into two pieces.
The count includes full cuts along panel ends that give the printed length. It ignores the order of work on separate pieces.</p></section>
<script>
const menu=document.querySelector('#page'), cards=document.querySelectorAll('.compare');
function show(index){
  menu.selectedIndex=index;
  cards.forEach((c,i)=>c.hidden=i!==index);
  document.querySelector('#back').disabled=index===0;
  document.querySelector('#next').disabled=index===cards.length-1;
}
document.querySelector('#back').onclick=()=>show(menu.selectedIndex-1);
document.querySelector('#next').onclick=()=>show(menu.selectedIndex+1);
menu.onchange=()=>show(menu.selectedIndex);
document.querySelectorAll('#travel button').forEach(button=>button.onclick=()=>{
  show(Number(button.dataset.index));
  menu.closest('section').scrollIntoView();
  menu.focus({preventScroll:true});
});
show(${pages.findIndex(p => p.title === 'Page ' + original[0].page)});
</script>
<h2>How the two optimizers group Summer Oak panels</h2>
<p>Both plans place ${physical(original).flatMap(s => s.parts).length} panels on 43 boards using 30 distinct layouts. Counts below include every physical copy. Dimensions are in millimetres.</p>
<h2>Which pieces share a board?</h2>
<section><table><thead><tr><th>Pattern</th><th class="ref">MaxCut boards</th><th class="app">App boards</th><th>Original pages</th><th>App pages</th></tr></thead>
<tbody>${table.map(t => '<tr><td>' + t.name + '</td><td>' + t.counts[0] + '</td><td>' + t.counts[1] + '</td>' +
  t.pages.map(p => '<td>' + (p.join(', ') || '—') + '</td>').join('') + '</tr>').join('')}</tbody></table></section>
<h2>Board use in report order</h2>
<section><b class="ref">MaxCut</b> &nbsp; <b class="app">App</b> &nbsp; · &nbsp; Panel area as a percentage of the full board
<svg viewBox="0 0 910 245" role="img" aria-label="Board utilization from first to last physical copy">
${[50,60,70,80,90,100].map(n => '<g transform="translate(0,' + (215 - (n - 50) * 4) + ')"><text y="4" font-size="13">' + n + '%</text><path stroke="#dce5eb" d="M40 0H880"/></g>').join('')}
${chart}${[1,8,15,22,29,36,43].map(n => '<text x="' + (20 + n*20) + '" y="236" font-size="13" text-anchor="middle">' + n + '</text>').join('')}</svg>
<p>Across the 30 distinct layouts, ${stats[0].inversions} pairs have a fuller board later in the MaxCut report. The app has ${stats[1].inversions}. Report order alone cannot tell us which panel the engine selected first.</p></section>
<h2>What changed in seven small MaxCut jobs?</h2>
<p>MaxCut 2.9.6.8 ran in Normal mode with Maximize selected. The base job used three 196 × 904, four 914 × 580 and two 580 × 150 panels. These are the original readings. The tests reconstruct positions using the 4 mm trim and 3.5 mm saw kerf.</p>
<section><table><tr><th>Change from base</th><th>Panels per board</th><th>First block</th><th>Cut length per board (mm)</th><th>Waste</th></tr>
<tr><td>Base, reversed rows, or seed increased by one</td><td>9</td><td>Narrow strip</td><td>18,372</td><td>5.06%</td></tr>
<tr><td>196 → 197 mm</td><td>8 + 1</td><td>914 mm grid</td><td>17,208.5 + 8,713</td><td>52.49%</td></tr>
<tr><td>196 → 198 mm</td><td>8 + 1</td><td>914 mm grid</td><td>17,208.5 + 8,714</td><td>52.44%</td></tr>
<tr><td>One more 196 × 904</td><td>9 + 1</td><td>914 mm grid</td><td>18,112.5 + 8,712</td><td>49.56%</td></tr>
<tr><td>Add four 914 × 580, two 558 × 448 and two 500 × 150</td><td>9 + 8</td><td>Narrow strip</td><td>18,372 + 16,966.5</td><td>6.00%</td></tr>
</table></section>
<p>The grid leaves 597 mm. Three 196 mm panels with two saw gaps need 595 mm. Increasing each to 197 mm requires 598 mm. Adding a fourth panel also changes which block comes first, even though the first nine pieces still fit. The same nine pieces appear grid first on page 16 of the full job.</p>
<h2>How are identical input rows assigned?</h2>
<p>Across all materials, 7 of 7 groups of duplicate rows follow input order when each position is filled across all copies before advancing. Reading one physical board at a time explains 5 of 7 groups. This observation comes from reconstructed input rows in the numbered report.</p>
<h2>Experiment with repeated blocks</h2>
<p>The search starts from the cut list. It builds two rows of equal-length pieces, tries a short row underneath, then fills the side strip with up to two families. It includes kerf, trim and available quantities. The original pages are consulted only after ranking the ${ranked.length.toLocaleString('en-US')} distinct mixes by area.</p>
<section><table><tr><th>Original page</th><th>Physical copies</th><th>Rank by area</th><th>Panel sizes and counts</th></tr>
${hits.map(h => '<tr><td>' + h.page + '</td><td>' + h.copies + '</td><td>' + h.rank + '</td><td>' + families.map(p => {
  const n = original.find(s => s.page === h.page)!.parts.filter(x => size(x) === size(p)).length;
  return n ? format(p) + ' (' + n + ')' : '';
}).filter(Boolean).join(', ') + '</td></tr>').join('')}</table></section>
<p>The experiment checks panel mixes only. It does not verify their positions or select a complete 43-board plan. The search was designed after studying this job, so these results need testing on other jobs.</p>
<h2>Inspect a panel size</h2>
<p>Each number is the quantity of that size on one physical board, in report order. Boards with zero are omitted. The numbers in each column sum to the same demand.</p>
<section><label>Filter by dimension <input type="search" placeholder="914" oninput="for(const r of document.querySelectorAll('#sizes tr'))r.hidden=!r.cells[0].textContent.includes(this.value.trim())"></label>
<table><thead><tr><th>Size</th><th>Demand</th><th class="ref">MaxCut</th><th class="app">App</th></tr></thead>
<tbody id="sizes">${families.map(row).join('')}</tbody></table></section>
${cards.map((c,i) => '<details><summary>' + (i ? 'Fresh app' : 'Original MaxCut') + ' · 30 layouts</summary><table><tr><th>Page</th><th>Copies</th><th>Panels</th><th>Use</th><th>Sizes and counts</th></tr>' + c + '</table></details>').join('')}
<small>Original data from the numbered Smart Class layout report. App data from a fresh optimization with reference layouts disabled. Page numbers include the other materials.</small></body></html>`);
