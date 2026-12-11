import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  EdgingMaterial,
  PanelItem,
  SheetMaterial,
  UnitSystem,
} from './types';
import { formatDimension } from './units';

export function exportInputItemsToXlsx(
  panels: PanelItem[],
  materials: SheetMaterial[],
  edgingMaterials: EdgingMaterial[],
  unit: UnitSystem,
  jobName: string
): void {
  const matMap = new Map(materials.map((m) => [m.id, m.name]));
  const edgeMap = new Map(edgingMaterials.map((e) => [e.id, e.name]));

  const rows = panels.map((p) => ({
    Name: p.name,
    Group: p.groupTag || '',
    [`Length (${unit})`]: formatDimension(p.length, unit, false),
    [`Width (${unit})`]: formatDimension(p.width, unit, false),
    Quantity: p.quantity,
    Material: matMap.get(p.materialId) || p.materialId,
    Grain: p.grain,
    'Edging L1': p.edging.length1 ? edgeMap.get(p.edging.length1) || '' : '',
    'Edging L2': p.edging.length2 ? edgeMap.get(p.edging.length2) || '' : '',
    'Edging W1': p.edging.width1 ? edgeMap.get(p.edging.width1) || '' : '',
    'Edging W2': p.edging.width2 ? edgeMap.get(p.edging.width2) || '' : '',
    'Long Exp': formatDimension(p.longExpansion || 0, unit, false),
    'Short Exp': formatDimension(p.shortExpansion || 0, unit, false),
    Grooves: p.groovesList?.length || (p.grooving?.enabled ? 1 : 0),
    Holes: p.holesList?.length || (p.holes?.enabled ? 2 : 0),
    'Grain Match': p.grainMatchGroup ? `${p.grainMatchGroup} (${p.grainMatchPosition || '1A'})` : '',
    Notes: p.notes || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Input Items');
  const safeName = (jobName || 'MaxCut_Job').replace(/[\\/:*?"<>|\s]+/g, '_');
  XLSX.writeFile(wb, `${safeName}_InputItems.xlsx`);
}

export function exportLabelsToXlsx(
  rows: Record<string, string | number>[],
  jobName: string
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Labels');
  const safeName = (jobName || 'MaxCut_Job').replace(/[\\/:*?"<>|\s]+/g, '_');
  XLSX.writeFile(wb, `${safeName}_Labels.xlsx`);
}

export async function parseXlsxFileToCsv(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return '';
  const ws = wb.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_csv(ws);
}

export async function downloadFilesAsZip(
  files: { name: string; content: string | Blob }[],
  zipFilename: string
): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
