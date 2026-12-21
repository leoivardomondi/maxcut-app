import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle, FileSpreadsheet, FolderOpen, Printer, Save, X } from 'lucide-react';
import {
  checkOdooOrderPrintGuard,
  getCachedOdooPrintGuard,
  prefetchOdooPrintGuard,
} from '../core/odooQuantityAudit';
import { useProjectStore } from '../store/useProjectStore';
import { edgingPattern, jobEdgingPatternMap, layoutEdges, sheetEdgingIds } from '../core/layoutEdging';
import { PANEL_TEXT_FONT, placePanelText } from '../core/panelTextLayout';
import { computePanelDimensions } from '../core/panelMath';
import { computeJobCosting } from '../core/costingEngine';
import { formatCurrency } from '../core/currency';
import { formatDimension } from '../core/units';
import { generateCode39Svg, generateQrMatrixSvg } from '../core/barcodes';
import { exportLabelsToXlsx } from '../core/excelIo';
import { EdgingMaterial, OptimizedSheet } from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';
import { desktopOutputReport, isDesktopHost } from '../core/desktopBridge';

export type ReportPrintModalMode = 'labels' | 'reports' | null;

interface ReportPrintModalProps {
  mode: ReportPrintModalMode;
  initialTab?: 'single' | 'batch';
  selectedSheetIndex?: number;
  onClose: () => void;
  onOpenPrintSettings?: () => void;
}

interface LabelTemplateSpec {
  name: string;
  variant:
    | '100x50_simplified'
    | '60x40_layout1'
    | '60x40_layout2'
    | '60x40_visual'
    | 'a4_21_visual'
    | 'letter_30'
    | 'a4_33'
    | 'a4_24_expanded'
    | 'a4_24_visual'
    | 'letter_21_visual';
  pageType: 'roll' | 'a4' | 'letter';
  cols: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  visualEdging: boolean;
  expandedSizes: boolean;
  barcode: boolean;
  qrNote: boolean;
}

const LABEL_TEMPLATES: LabelTemplateSpec[] = [
  { name: '100 mm x 50 mm : Simplified', variant: '100x50_simplified', pageType: 'roll', cols: 1, rows: 1, widthMm: 100, heightMm: 50, visualEdging: false, expandedSizes: false, barcode: false, qrNote: false },
  { name: '60 mm x 40 mm : Layout 1', variant: '60x40_layout1', pageType: 'roll', cols: 1, rows: 1, widthMm: 60, heightMm: 40, visualEdging: false, expandedSizes: false, barcode: false, qrNote: false },
  { name: '60 mm x 40 mm : Layout 2', variant: '60x40_layout2', pageType: 'roll', cols: 1, rows: 1, widthMm: 60, heightMm: 40, visualEdging: false, expandedSizes: false, barcode: false, qrNote: false },
  { name: '60 mm x 40 mm : with Visual Edging', variant: '60x40_visual', pageType: 'roll', cols: 1, rows: 1, widthMm: 60, heightMm: 40, visualEdging: true, expandedSizes: false, barcode: false, qrNote: false },
  { name: '63.5 mm x 38 mm : A4 Page , 21 Labels with Visual Edging', variant: 'a4_21_visual', pageType: 'a4', cols: 3, rows: 7, widthMm: 63.5, heightMm: 38.1, visualEdging: true, expandedSizes: false, barcode: false, qrNote: false },
  { name: '66.7 mm x 25.4 mm : Letter , 30 Labels Avery 5160', variant: 'letter_30', pageType: 'letter', cols: 3, rows: 10, widthMm: 66.7, heightMm: 25.4, visualEdging: false, expandedSizes: false, barcode: false, qrNote: false },
  { name: '70 mm x 25.4 mm : A4 Page , 33 Labels', variant: 'a4_33', pageType: 'a4', cols: 3, rows: 11, widthMm: 70, heightMm: 25.4, visualEdging: false, expandedSizes: false, barcode: false, qrNote: false },
  { name: '70 mm x 37 mm : A4 Page , 24 Labels with Expanded Sizes', variant: 'a4_24_expanded', pageType: 'a4', cols: 3, rows: 8, widthMm: 70, heightMm: 37, visualEdging: true, expandedSizes: true, barcode: false, qrNote: true },
  { name: '70 mm x 37 mm : A4 Page , 24 Labels with Visual Edging', variant: 'a4_24_visual', pageType: 'a4', cols: 3, rows: 8, widthMm: 70, heightMm: 37, visualEdging: true, expandedSizes: false, barcode: false, qrNote: true },
  { name: '71.44 mm x 38.1 mm : Letter , 21 Labels Avery 45008', variant: 'letter_21_visual', pageType: 'letter', cols: 3, rows: 7, widthMm: 71.44, heightMm: 38.1, visualEdging: true, expandedSizes: false, barcode: false, qrNote: true },
];

const REPORT_TEMPLATES = [
  'Current Layout',
  'Cutting List',
  'Cutting List (Expanded vs Final Sizes)',
  'Cutting List With Barcode (MaxCut Business Edition)',
  'Cutting List With Holes and Grooving',
  'Edging Item List',
  'Hardware Item List',
  'Input Item Group List',
  'Input Item List',
  'Invoice',
  'Job Layout',
  'Job Layout (No Occurrence Grouping)',
  'Job Layout 2',
  'Job Layout Simplified',
  'Job Layout With Barcode (MaxCut Business Edition)',
  'Job Notes',
  'Job Resources Summary',
  'Job Summary',
  'Keyboard Shortcuts',
  'Labor Item List',
  'Panel Input Item List',
  'Quote',
  'Quote - Import Code',
  'Quote - Input Items',
] as const;

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function indexToLetters(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface A421LabelOffsets {
  cols: [number, number, number];
  rows: [number, number, number, number, number, number, number];
}

const A4_21_OFFSETS_KEY = 'maxcut_a4_21_label_offsets_v2';
const DEFAULT_A4_21_OFFSETS: A421LabelOffsets = {
  // Calibrated from scanned A4 21-up print: Cols 1-3 centered; Rows 1-3 centered;
  // Rows 4-7 shifted down so each sits dead-center inside its physical sticker.
  cols: [-1.8, 0, 1.8],
  rows: [-3.5, -2.3, -1.1, 1.5, 3.0, 4.5, 6.2],
};
const ZERO_A4_21_OFFSETS: A421LabelOffsets = {
  cols: [0, 0, 0],
  rows: [0, 0, 0, 0, 0, 0, 0],
};

function loadA421LabelOffsets(): A421LabelOffsets {
  try {
    const raw = localStorage.getItem(A4_21_OFFSETS_KEY);
    if (!raw) return DEFAULT_A4_21_OFFSETS;
    const parsed = JSON.parse(raw) as Partial<A421LabelOffsets>;
    if (
      Array.isArray(parsed?.cols) &&
      parsed.cols.length === 3 &&
      Array.isArray(parsed?.rows) &&
      parsed.rows.length === 7
    ) {
      return {
        cols: [
          Number(parsed.cols[0]) || 0,
          Number(parsed.cols[1]) || 0,
          Number(parsed.cols[2]) || 0,
        ],
        rows: [
          Number(parsed.rows[0]) || 0,
          Number(parsed.rows[1]) || 0,
          Number(parsed.rows[2]) || 0,
          Number(parsed.rows[3]) || 0,
          Number(parsed.rows[4]) || 0,
          Number(parsed.rows[5]) || 0,
          Number(parsed.rows[6]) || 0,
        ],
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_A4_21_OFFSETS;
}

export const ReportPrintModal: React.FC<ReportPrintModalProps> = ({
  mode,
  initialTab = 'single',
  selectedSheetIndex = 0,
  onClose,
  onOpenPrintSettings,
}) => {
  const {
    unit,
    materials,
    edgingMaterials,
    panels,
    effectivePanels,
    edgingItems,
    hardware,
    labour,
    groups,
    jobDetails,
    settings,
    optimizationResult,
  } = useProjectStore();

  const [activeTab, setActiveTab] = useState<'single' | 'batch'>(initialTab);
  const [selectedLabel, setSelectedLabel] = useState<string>(LABEL_TEMPLATES[4].name);
  const [selectedReport, setSelectedReport] = useState<string>('Job Layout');
  const [batchCopies, setBatchCopies] = useState<Record<string, number>>({});
  const [includeOffcutLabels, setIncludeOffcutLabels] = useState(false);
  const [labelOffsetsOpen, setLabelOffsetsOpen] = useState(false);
  const [a421Offsets, setA421Offsets] = useState<A421LabelOffsets>(() => loadA421LabelOffsets());
  const [showCostOnReports, setShowCostOnReports] = useState(true);

  const updateA421Offsets = (updater: (prev: A421LabelOffsets) => A421LabelOffsets) => {
    setA421Offsets((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(A4_21_OFFSETS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [reportOutput, setReportOutput] = useState<{ text: string; error?: boolean }>();
  const [outputBusy, setOutputBusy] = useState(false);
  const [printGuardPopup, setPrintGuardPopup] = useState<{
    kind: 'unconfirmed' | 'no_po';
    orderName: string;
    orderState: string;
    savePdf: boolean;
  } | null>(null);
  const mcbrsInputRef = useRef<HTMLInputElement | null>(null);
  const reportListRef = useRef<HTMLDivElement | null>(null);
  const [reportDisplayScale, setReportDisplayScale] = useState(() =>
    isDesktopHost() ? window.devicePixelRatio || 1 : 1);
  const [reportListPadding, setReportListPadding] = useState(0);

  useEffect(() => {
    if (!mode) return;
    const odooCfg = settings.odooAddon;
    const linkedOrder = jobDetails.odooLink;
    if (odooCfg?.enabled && odooCfg.serverUrl?.trim() && odooCfg.apiKey?.trim() && linkedOrder) {
      prefetchOdooPrintGuard(odooCfg, linkedOrder);
    }
  }, [mode, settings.odooAddon, jobDetails.odooLink]);

  useEffect(() => {
    if (!mode || !isDesktopHost()) return;
    const readScale = () => setReportDisplayScale(window.devicePixelRatio || 1);
    const resolution = window.matchMedia(`(resolution: ${reportDisplayScale}dppx)`);
    resolution.addEventListener('change', readScale);
    window.addEventListener('resize', readScale);
    readScale();
    return () => {
      resolution.removeEventListener('change', readScale);
      window.removeEventListener('resize', readScale);
    };
  }, [mode, reportDisplayScale]);

  useEffect(() => {
    const list = reportListRef.current;
    if (!list || !mode || activeTab !== 'single') return;
    const observer = new ResizeObserver(() => setReportListPadding(list.clientHeight % 30));
    observer.observe(list);
    return () => observer.disconnect();
  }, [mode, activeTab]);

  useEffect(() => {
    if (mode) {
      setActiveTab(initialTab);
      setPreviewOpen(false);
    }
  }, [mode, initialTab]);

  useEffect(() => {
    if (!reportOutput || reportOutput.error) return;
    const timeout = window.setTimeout(() => setReportOutput(undefined), 8000);
    return () => window.clearTimeout(timeout);
  }, [reportOutput]);

  const edgingMap = useMemo(() => {
    const map: Record<string, EdgingMaterial> = {};
    for (const e of edgingMaterials) map[e.id] = e;
    return map;
  }, [edgingMaterials]);
  const edgingPatterns = useMemo(() => jobEdgingPatternMap(optimizationResult.sheets, edgingMaterials),
    [optimizationResult.sheets, edgingMaterials]);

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
    [panels, edgingItems, hardware, labour, groups, materials, edgingMaterials, jobDetails, settings, optimizationResult]
  );

  const outputNotice = reportOutput && (
    <div data-report-output-notification role={reportOutput.error ? 'alert' : 'status'}
      className={`fixed bottom-5 right-5 z-[90] flex w-max max-w-[calc(100vw-2.5rem)] items-start gap-3 rounded-md border px-4 py-3 text-[13px] shadow-lg ${
        reportOutput.error ? 'border-red-200 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900'
      }`}>
      <span className="min-w-0 break-words">{reportOutput.text}</span>
      <button type="button" aria-label="Dismiss PDF notification" onClick={() => setReportOutput(undefined)}
        className="shrink-0 rounded p-0.5 hover:bg-black/5">
        <X className="size-4" />
      </button>
    </div>
  );
  if (!mode) return outputNotice || null;

  const company = settings.companyProfile!;
  const rawJobCode = jobDetails.jobCode || jobDetails.jobName || 'New Job';
  const odooConnected = Boolean(settings.odooAddon?.enabled);
  const jobRef = (jobDetails.jobReference || '').trim();
  const jobCode = odooConnected && jobRef ? jobRef : rawJobCode;
  const todayStr = new Date().toLocaleDateString();

  const renderCompanyHeaderHtml = (docTitle: string, withBarcode = false): string => {
    const logoAlign =
      company.logoPlacement === 'center' || company.logoPlacement === 'center_scale'
        ? 'text-align:center;'
        : 'text-align:left;';
    const logoStyle =
      company.logoPlacement === 'center_scale'
        ? 'width:100%;max-height:95px;object-fit:contain;'
        : 'max-height:60px;max-width:220px;object-fit:contain;';

    return `
      <div style="border-bottom:2px solid #222;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-start;gap:14px;">
        <div style="flex:1;${logoAlign}">
          ${company.logoDataUrl ? `<img src="${company.logoDataUrl}" alt="Logo" style="${logoStyle}margin-bottom:4px;"/>` : ''}
          <div style="font-size:17px;font-weight:700;color:#111;">${esc(company.companyName || 'MaxCut Workshop')}</div>
          <div style="font-size:10px;color:#444;">
            ${[company.address, company.phone, company.email, company.vatNumber ? `VAT/Tax: ${company.vatNumber}` : '']
              .filter(Boolean)
              .map(esc)
              .join(' · ')}
          </div>
        </div>
        <div style="text-align:right;min-width:190px;">
          <div style="font-size:16px;font-weight:700;text-transform:uppercase;color:#111;">${esc(docTitle)}</div>
          <div style="font-size:10.5px;color:#333;">${odooConnected && jobRef ? 'Job Reference' : 'Job Code'}: <strong>${esc(jobCode)}</strong> · Date: ${esc(todayStr)}</div>
          ${jobRef && !(odooConnected && jobRef) ? `<div style="font-size:10px;color:#555;">Ref: ${esc(jobRef)}</div>` : ''}
          ${jobDetails.dateRequired ? `<div style="font-size:10px;color:#555;">Required: ${esc(jobDetails.dateRequired)}</div>` : ''}
          ${withBarcode ? `<div style="margin-top:4px;max-width:190px;margin-left:auto;">${generateCode39Svg(jobCode, 24)}</div>` : ''}
        </div>
      </div>
    `;
  };

  const reportEdgingIds = (sheet: OptimizedSheet) => sheetEdgingIds(sheet.parts)
    .sort((a, b) => (edgingPatterns.get(a) ?? 0) - (edgingPatterns.get(b) ?? 0));

  const renderSheetDiagramSvg = (sheet: OptimizedSheet, heightMm = 234): string => {
    const lf = settings.lineFillSettings!;
    const fs = settings.fontSettings!;
    // Portrait orientation matching Real MaxCut printouts (Width horizontal, Length vertical)
    const w = sheet.sheetWidth;
    const h = sheet.sheetLength;
    // Asymmetric tight margins matching Real MaxCut: ~5mm top gap, ~10mm left gap, 115x230mm sheet
    const padTop = w * 0.036;
    const padBottom = w * 0.008;
    const padLeft = w * 0.045;
    const padRight = w * 0.008;
    const strokeU = Math.max(w, h) / 650;
    const labMode = settings.reportLabelling || 'numbers';

    const trimRect =
      sheet.trimTop > 0 || sheet.trimBottom > 0 || sheet.trimLeft > 0 || sheet.trimRight > 0
        ? `<rect x="${sheet.trimTop}" y="${sheet.trimLeft}" width="${Math.max(0, w - sheet.trimTop - sheet.trimBottom)}" height="${Math.max(0, h - sheet.trimLeft - sheet.trimRight)}" fill="none" stroke="#444" stroke-width="${strokeU * 0.8}"/>`
        : '';

    const partSvgs = sheet.parts
      .map((p, idx) => {
        const uid = p.panelUniqueNumber ?? idx + 1;
        let lbl = String(uid);
        if (labMode === 'letters') lbl = indexToLetters(uid - 1);
        else if (labMode === 'name') lbl = p.name;
        else if (labMode === 'name_group') lbl = p.groupTag ? `${p.name} [${p.groupTag}]` : p.name;
        if (settings.panelIdDisplay === 'before' && labMode !== 'numbers') lbl = `#${uid} ${lbl}`;
        if (settings.panelIdDisplay === 'after' && labMode !== 'numbers') lbl = `${lbl} #${uid}`;

        // Portrait mapping: X_svg = sheetY (p.y), Y_svg = sheetX (p.x), W_svg = p.height, H_svg = p.width
        const px = p.y;
        const py = p.x;
        const pw = p.height;
        const ph = p.width;

        const inset = Math.min(strokeU * 2.5, pw / 5, ph / 5);
        const edgingSvg = layoutEdges(p).map(edge => {
          if (!edge.id) return '';
          const vertical = edge.y1 === edge.y2;
          const x1 = vertical ? edge.y1 + (edge.y1 === p.y ? inset : -inset) : edge.y1;
          const x2 = vertical ? x1 : edge.y2;
          const y1 = vertical ? edge.x1 : edge.x1 + (edge.x1 === p.x ? inset : -inset);
          const y2 = vertical ? edge.x2 : y1;
          return `<line data-panel-edging="" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${esc(lf.printEdgingLineColor || '#000')}" stroke-width="${strokeU * 0.65}" stroke-dasharray="${edgingPattern(edgingPatterns.get(edge.id) ?? 0, strokeU)}"/>`;
        }).join('');

        const annotations = placePanelText({
          x: px, y: py, width: pw, height: ph, label: lbl,
          horizontal: formatDimension(pw, unit, true), vertical: formatDimension(ph, unit, true),
          labelSize: strokeU * 10.5 * ((fs.printPanelFontSize || 30) / 30),
          dimensionSize: strokeU * 9 * ((fs.printPanelDimFontSize || 26) / 26), inset: strokeU * 4,
          rotateLabel: settings.textSettings?.printRotateLabelToLongestSide ?? true,
          hideDimensions: settings.textSettings?.printHideDimensionsThatDoNotFit ?? true,
        });

        return `
          <rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="#ffffff" stroke="${lf.printPanelLineColor || '#000'}" stroke-width="${strokeU * 1.4}"/>
          ${edgingSvg}
          ${annotations.map(t => `<text x="${t.x}" y="${t.y}" text-anchor="middle" dominant-baseline="middle" font-family="${PANEL_TEXT_FONT}" font-size="${t.fontSize}" fill="${esc(fs.printFontColor || '#000')}" ${t.rotated ? `transform="rotate(-90 ${t.x} ${t.y})"` : ''}>${esc(t.text)}</text>`).join('')}
        `;
      })
      .join('');

    const cutSvgs = lf.printDisplayCutLines
      ? sheet.cuts
          .filter((c) => c.stage > 0)
          .map(
            (c) =>
              `<line data-saw-cut="" x1="${c.y1}" y1="${c.x1}" x2="${c.y2}" y2="${c.x2}" stroke="${esc(lf.printCutLineColor || '#444')}" stroke-width="${strokeU * 0.55}" stroke-opacity="0.45"/>`
          )
          .join('')
      : '';

    return `<svg viewBox="${-padLeft} ${-padTop} ${w + padLeft + padRight} ${h + padTop + padBottom}" style="width:100%;height:${heightMm}mm;display:block;background:#fff;">
      <rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff" stroke="#000000" stroke-width="${strokeU * 1.6}"/>
      ${trimRect}
      <text x="${w / 2}" y="${-padTop * 0.24}" text-anchor="middle" font-size="${strokeU * 10.5}" fill="#000">${esc(formatDimension(w, unit, true))}</text>
      <text x="${-padLeft * 0.28}" y="${h / 2}" text-anchor="middle" font-size="${strokeU * 10.5}" fill="#000" transform="rotate(-90 ${-padLeft * 0.28} ${h / 2})">${esc(formatDimension(h, unit, true))}</text>
      ${cutSvgs}
      ${partSvgs}
    </svg>`;
  };

  const renderSingleReportBody = (templateName: string): string => {
    const sheets = optimizationResult.sheets;

    // 1. Layout Reports (6 distinct modes)
    if (
      templateName === 'Current Layout' ||
      templateName.startsWith('Job Layout')
    ) {
      let targetSheets: OptimizedSheet[] = sheets;
      if (templateName === 'Current Layout') {
        const s = sheets[selectedSheetIndex] || sheets[0];
        targetSheets = s ? [s] : [];
      } else if (templateName === 'Job Layout (No Occurrence Grouping)') {
        targetSheets = sheets.flatMap((s) =>
          Array.from({ length: s.repeatCount }, (_, i) => ({
            ...s,
            id: `${s.id}-copy-${i + 1}`,
            parts: s.repeatedParts?.[i - 1] ?? s.parts,
            repeatedParts: undefined,
            repeatCount: 1,
          }))
        );
      }

      // Match MaxCut's alphabetical material sequence while preserving the
      // optimizer's layout order within each material.
      if (templateName !== 'Current Layout') {
        targetSheets = targetSheets
          .map((sheet, originalIndex) => ({ sheet, originalIndex }))
          .sort((a, b) => a.sheet.materialName.localeCompare(b.sheet.materialName, undefined, { sensitivity: 'base' }) ||
            a.originalIndex - b.originalIndex)
          .map(({ sheet }) => sheet);
      }

      const withBarcode = templateName.includes('Barcode');
      const isSimplified = templateName.includes('Simplified');

      if (targetSheets.length === 0) {
        return `<div class="report-section">${renderCompanyHeaderHtml(templateName, withBarcode)}<p>No optimized layouts available.</p></div>`;
      }

      const jobCutLenIn = sheets.reduce(
        (sum, s) =>
          sum +
          s.repeatCount *
            s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0),
        0
      );
      const jobWastagePct = Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0));
      const dateReqStr = jobDetails.dateRequired
        ? new Date(jobDetails.dateRequired).toLocaleDateString()
        : '';

      return targetSheets
        .map((sheet, idx) => {
          const matObj = materials.find((m) => m.id === sheet.materialId);
          const sheetCutLenIn = sheet.cuts.reduce(
            (cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1),
            0
          );
          const groupedRows = new Map<
            number,
            { symbol: number; len: string; wid: string; qty: number }
          >();
          sheet.parts.forEach((p, pIdx) => {
            const sym = p.panelUniqueNumber ?? pIdx + 1;
            const prev = groupedRows.get(sym);
            if (prev) {
              prev.qty += 1;
            } else {
              groupedRows.set(sym, {
                symbol: sym,
                len: formatDimension(p.cutLength, unit, true),
                wid: formatDimension(p.cutWidth, unit, true),
                qty: 1,
              });
            }
          });
          const usedEdgingIds = reportEdgingIds(sheet);

          const thicknessStr = matObj?.thickness
            ? ` x ${formatDimension(matObj.thickness, unit, true)}`
            : '';
          const sheetsOfMaterial = targetSheets
            .filter((s) => s.materialId === sheet.materialId)
            .reduce((sum, s) => sum + s.repeatCount, 0);

          if (isSimplified) {
            return `
        <div class="report-section print-page-break mc-layout-page" style="width:210mm;height:296mm;padding:12mm 13mm 10mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div style="border:1px solid #000;padding:4px 10px;display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;">
            <div>Job Reference : &nbsp;${esc(jobDetails.jobReference || company.companyName || '')}</div>
            <div>Layout ${idx + 1} of ${targetSheets.length} <span style="font-size:15px;font-weight:700;">(x${sheet.repeatCount})</span> ${esc(sheet.materialName)}</div>
          </div>
          <div class="mc-layout-diagram" style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;">
            ${renderSheetDiagramSvg(sheet, 250)}
          </div>
          <div style="border:1px solid #000;padding:2px 8px;margin-top:4px;font-size:9px;display:flex;justify-content:flex-end;align-items:center;">
            <span style="margin-right:48px;">Generated using MaxCut - visit www.maxcutsoftware.com to get your free copy</span>
            <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
            <span>Page &nbsp;${idx + 1} of ${targetSheets.length}</span>
          </div>
        </div>`;
          }

          return `
        <div class="report-section print-page-break mc-layout-page" style="width:210mm;height:296mm;padding:12mm 13mm 10mm;box-sizing:border-box;display:flex;flex-direction:column;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div style="display:flex;border:1px solid #000;flex:1;min-height:0;">
            <!-- Left Sidebar -->
            <div style="width:170px;border-right:1px solid #000;display:flex;flex-direction:column;justify-content:space-between;flex-shrink:0;">
              <div style="padding:6px 5px;">
                <div style="font-weight:700;text-align:center;font-size:10px;">${esc(sheet.materialName)}</div>
                <div style="font-weight:700;text-align:center;font-size:9.5px;margin:4px 0 6px;">Sheet Size : ${esc(formatDimension(sheet.sheetLength, unit, true))} x ${esc(formatDimension(sheet.sheetWidth, unit, true))}${esc(thicknessStr)}</div>
                <div style="font-weight:700;text-align:center;font-size:10px;margin-bottom:3px;">Cutting List</div>
                <table style="width:100%;border-collapse:collapse;font-size:8.5px;">
                  <thead>
                    <tr style="border-bottom:1px solid #000;">
                      <th style="text-align:center;padding:2px 3px;font-weight:400;">Symbol</th>
                      <th style="text-align:right;padding:2px 3px;font-weight:400;">Length</th>
                      <th style="text-align:right;padding:2px 3px;font-weight:400;">Width</th>
                      <th style="text-align:right;padding:2px 3px;font-weight:400;">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${Array.from(groupedRows.values())
                      .sort((a, b) => a.symbol - b.symbol)
                      .map(
                        (r, rIdx, arr) => `<tr style="${rIdx < arr.length - 1 ? 'border-bottom:1px solid #666;' : ''}">
                          <td style="padding:2px 3px;text-align:center;">${r.symbol}</td>
                          <td style="padding:2px 3px;text-align:right;">${esc(r.len)}</td>
                          <td style="padding:2px 3px;text-align:right;">${esc(r.wid)}</td>
                          <td style="padding:2px 3px;text-align:right;">${r.qty}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
              <div>
                <div style="border-top:1px solid #000;padding:6px 6px 12px;text-align:center;">
                  <div style="font-size:9.5px;">Occurrences</div>
                  <div style="font-size:38px;font-weight:400;line-height:1.05;margin-top:6px;">x${sheet.repeatCount}</div>
                </div>
                <div style="border-top:1px solid #000;padding:6px 6px 14px;text-align:center;">
                  <div style="font-size:9.5px;margin-bottom:10px;">Grain Direction</div>
                  ${
                    matObj?.hasGrain
                      ? `<svg width="24" height="62" viewBox="0 0 24 62" style="margin:0 auto;"><line x1="12" y1="58" x2="12" y2="9" stroke="#000" stroke-width="1.1"/><polygon points="12,2 6,11 18,11" fill="none" stroke="#000" stroke-width="1.1"/></svg>`
                      : `<svg width="82" height="54" viewBox="0 0 82 54" style="margin:0 auto;"><line x1="41" y1="9" x2="41" y2="45" stroke="#000" stroke-width="1"/><line x1="9" y1="27" x2="73" y2="27" stroke="#000" stroke-width="1"/><polygon points="41,2 36,9 46,9" fill="none" stroke="#000" stroke-width="1"/><polygon points="41,52 36,45 46,45" fill="none" stroke="#000" stroke-width="1"/><polygon points="2,27 10,22 10,32" fill="none" stroke="#000" stroke-width="1"/><polygon points="80,27 72,22 72,32" fill="none" stroke="#000" stroke-width="1"/></svg>`
                  }
                </div>
                ${usedEdgingIds.length ? `<div style="border-top:1px solid #000;padding:5px 6px 8px;">
                  <div style="text-align:center;font-size:9.5px;margin-bottom:5px;">Edging Legend</div>
                  ${usedEdgingIds.map(id => `<div style="font-size:9px;margin-bottom:3px;">
                    <div>${esc(edgingMap[id]?.name || id)}</div>
                    <svg width="100%" height="5" style="display:block;margin-top:2px;"><line x1="0" y1="2.5" x2="100%" y2="2.5" stroke="${esc(settings.lineFillSettings?.printEdgingLineColor || '#000')}" stroke-width="0.7" stroke-dasharray="${edgingPattern(edgingPatterns.get(id) ?? 0)}"/></svg>
                  </div>`).join('')}
                </div>` : ''}
              </div>
            </div>

            <!-- Right Area: Header + Sheet Diagram -->
            <div style="flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;">
              <div style="border-bottom:1px solid #000;padding:6px 10px 7px;">
                <div style="text-align:center;font-size:17px;font-weight:700;margin-bottom:4px;">${esc(templateName)}</div>
                <div style="font-size:9.5px;line-height:1.5;">
                  ${
                    templateName === 'Job Layout 2'
                      ? `<div>Layout ${idx + 1} of ${targetSheets.length} (x${sheet.repeatCount}) - ${esc(sheet.materialName)} (${esc(formatDimension(sheet.sheetLength, unit, true))} x ${esc(formatDimension(sheet.sheetWidth, unit, true))})</div>
                  <div style="display:grid;grid-template-columns:1.15fr 1.2fr 0.9fr;gap:0 8px;">
                    <div>Client Name : &nbsp;${esc(jobDetails.customerName || '')}</div>
                    <div style="grid-column:span 2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Job Reference : &nbsp;${esc(jobDetails.jobReference || company.companyName || '')}</div>

                    <div>Date Required : &nbsp;${esc(dateReqStr)}</div>
                    <div>Sheets of this Material : &nbsp;${sheetsOfMaterial}</div>
                    <div>Job Sheets : &nbsp;${optimizationResult.totalPhysicalSheets}</div>

                    <div>Phone Number : &nbsp;${esc(jobDetails.phone || '')}</div>
                    <div>Sheet Panels : &nbsp;${sheet.parts.length}</div>
                    <div>Job Panels : &nbsp;${optimizationResult.totalPartsPlaced}</div>

                    <div>Fax Number : &nbsp;${esc(jobDetails.faxNo || '')}</div>
                    <div>Layout Wastage : &nbsp;${sheet.wastePercent.toFixed(2)}%</div>
                    <div>Job Wastage : &nbsp;${jobWastagePct.toFixed(2)}%</div>

                    <div>Cell No : &nbsp;${esc(jobDetails.cell || '')}</div>
                    <div>Sheet Cut Length : &nbsp;${esc(formatDimension(sheetCutLenIn, unit, true))}</div>
                    <div>Job Cut Length : &nbsp;${esc(formatDimension(jobCutLenIn, unit, true))}</div>
                  </div>`
                      : `<div>Job Reference : &nbsp;${esc(jobDetails.jobReference || company.companyName || '')}</div>
                  <div style="display:grid;grid-template-columns:1.15fr 1.2fr 0.9fr;gap:0 8px;">
                    <div>Client Name : &nbsp;${esc(jobDetails.customerName || '')}</div>
                    <div style="grid-column:span 2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Layout ${idx + 1} of ${targetSheets.length} (x${sheet.repeatCount}) - ${esc(sheet.materialName)} (${esc(formatDimension(sheet.sheetLength, unit, true))} x ${esc(formatDimension(sheet.sheetWidth, unit, true))})</div>

                    <div>Date Required : &nbsp;${esc(dateReqStr)}</div>
                    <div>Occurrences : &nbsp;${sheet.repeatCount}</div>
                    <div>Total Sheets : &nbsp;${optimizationResult.totalPhysicalSheets}</div>

                    <div>Phone Number : &nbsp;${esc(jobDetails.phone || '')}</div>
                    <div>Sheet Panels : &nbsp;${sheet.parts.length}</div>
                    <div>Job Panels : &nbsp;${optimizationResult.totalPartsPlaced}</div>

                    <div>Fax Number : &nbsp;${esc(jobDetails.faxNo || '')}</div>
                    <div>Layout Wastage : &nbsp;${sheet.wastePercent.toFixed(2)}%</div>
                    <div>Job Wastage : &nbsp;${jobWastagePct.toFixed(2)}%</div>

                    <div>Cell No : &nbsp;${esc(jobDetails.cell || '')}</div>
                    <div>Sheet Cut Length : &nbsp;${esc(formatDimension(sheetCutLenIn, unit, true))}</div>
                    <div>Job Cut Length : &nbsp;${esc(formatDimension(jobCutLenIn, unit, true))}</div>
                  </div>`
                  }
                </div>
                ${withBarcode ? `<div style="margin-top:4px;">${generateCode39Svg(jobCode, 22)}</div>` : ''}
              </div>
              <div class="mc-layout-diagram" style="flex:1;min-height:0;padding:2px 6px 4px;display:flex;align-items:center;justify-content:center;">
                ${renderSheetDiagramSvg(sheet)}
              </div>
              ${
                isSimplified
                  ? ''
                  : ''
              }
            </div>
          </div>
          <div style="flex-shrink:0;border:1px solid #000;border-top:none;padding:4px 10px;display:flex;justify-content:space-between;align-items:center;font-size:9.5px;">
            <span style="flex:1;text-align:center;">${esc(company.companyName || 'MaxCut Business Edition')}</span>
            <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
            <span>Page &nbsp;${idx + 1} of ${targetSheets.length}</span>
          </div>
        </div>`;
        })
        .join('');
    }

    // 2. Commercial Quotes & Invoice (Authentic MaxCut A4 Portrait Layout)
    if (templateName === 'Invoice' || templateName.startsWith('Quote')) {
      const isInvoice = templateName === 'Invoice';
      const isImportCode = templateName === 'Quote - Import Code';
      const isInputItems = templateName === 'Quote - Input Items';
      const docNumber = isInvoice
        ? jobDetails.invoiceNumber || ''
        : jobDetails.quoteNumber || '';
      const docTitle = `${templateName} - ${docNumber}`;
      const dateReqStr = jobDetails.dateRequired
        ? new Date(jobDetails.dateRequired).toLocaleDateString()
        : '';
      const terms = isInvoice
        ? company.invoiceTermsEnabled !== false
          ? company.invoiceTerms
          : ''
        : company.quoteTermsEnabled !== false
          ? company.quoteTerms
          : '';
      const companyLogoHtml = company.logoDataUrl
        ? `<div style="text-align:center;padding:4px 6px;border-bottom:1px solid #000;"><img src="${company.logoDataUrl}" alt="Logo" style="${company.logoPlacement === 'center_scale' ? 'width:100%;max-height:28mm;object-fit:contain;' : 'max-height:22mm;max-width:85%;object-fit:contain;'}display:inline-block;"/></div>`
        : '';
      const companyAddrLines = [
        company.address,
        company.address2,
        [company.area, company.province, company.country].filter(Boolean).join(', '),
      ].filter(Boolean);

      return `
        <div class="report-section print-page-break" style="width:210mm;min-height:294mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div>
            <div style="border:1px solid #000;">
              ${companyLogoHtml}
              <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">${esc(docTitle)}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:0 12px;padding:7px 10px;line-height:1.5;">
                <div>
                  <div style="font-weight:700;">${esc(company.companyName || 'Your Company Name')}</div>
                  ${companyAddrLines.map((ln) => `<div>${esc(ln)}</div>`).join('')}
                  ${company.regNumber ? `<div>${esc(company.regNumber)}</div>` : ''}
                  ${company.vatNumber ? `<div>Tax No. : ${esc(company.vatNumber)}</div>` : ''}
                </div>
                <div>
                  ${company.phone ? `<div>Tel : ${esc(company.phone)}</div>` : ''}
                  ${company.fax ? `<div>Fax : ${esc(company.fax)}</div>` : ''}
                  ${company.email ? `<div>Email : ${esc(company.email)}</div>` : ''}
                  ${company.website ? `<div>Web : ${esc(company.website)}</div>` : ''}
                  <div>Representative : ${esc(company.contactName || jobDetails.contactPerson || '')}</div>
                  <div>Reference : ${esc(jobDetails.jobReference || '')}</div>
                </div>
                <div>
                  <div>${isInvoice ? 'Invoice To' : 'Quote To'} : &nbsp;${esc(jobDetails.customerName || '')}</div>
                  ${jobDetails.address ? `<div>${esc(jobDetails.address)}</div>` : ''}
                  <div>Client Tax No. : &nbsp;${esc(jobDetails.taxRegistrationNo || '')}</div>
                  <div>Client Cell Phone : &nbsp;${esc(jobDetails.cell || jobDetails.phone || '')}</div>
                  <div>Date Required : &nbsp;${esc(dateReqStr)}</div>
                </div>
              </div>
            </div>

            ${
              isInputItems
                ? `<table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
                    <thead>
                      <tr style="border-bottom:1px solid #000;font-weight:700;">
                        <th style="text-align:left;padding:3px 5px;">Item</th>
                        <th style="text-align:left;padding:3px 5px;">Dimensions</th>
                        <th style="text-align:right;padding:3px 5px;">Qty</th>
                        <th style="text-align:left;padding:3px 5px;">Material</th>
                        <th style="text-align:left;padding:3px 5px;">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${effectivePanels
                        .filter((p) => p.enabled)
                        .map((p) => {
                          const matName = materials.find((m) => m.id === p.materialId)?.name || '';
                          return `<tr style="border-bottom:1px solid #444;">
                            <td style="padding:2.5px 5px;">${esc(p.name)}</td>
                            <td style="padding:2.5px 5px;">${esc(formatDimension(p.length, unit, true))} x ${esc(formatDimension(p.width, unit, true))}</td>
                            <td style="padding:2.5px 5px;text-align:right;">${p.quantity}</td>
                            <td style="padding:2.5px 5px;">${esc(matName)}</td>
                            <td style="padding:2.5px 5px;">${esc(p.notes || '')}</td>
                          </tr>`;
                        })
                        .join('')}
                    </tbody>
                  </table>`
                : `<table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
                    <thead>
                      <tr style="border-bottom:1px solid #000;font-weight:700;">
                        ${isImportCode ? '<th style="text-align:left;padding:3px 5px;">Import Code</th>' : ''}
                        <th style="text-align:left;padding:3px 5px;">Name</th>
                        <th style="text-align:left;padding:3px 5px;">Price per Unit</th>
                        <th style="text-align:left;padding:3px 5px;">Unit Description</th>
                        <th style="text-align:left;padding:3px 5px;">Units</th>
                        <th style="text-align:left;padding:3px 5px;">Line Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${costing.lines
                        .map(
                          (l) => `<tr style="border-bottom:1px solid #444;">
                            ${isImportCode ? `<td style="padding:2.5px 5px;">${esc(l.id)}</td>` : ''}
                            <td style="padding:2.5px 5px;">${esc(l.name)}</td>
                            <td style="padding:2.5px 5px;">${esc(formatCurrency(l.unitPrice, settings))}</td>
                            <td style="padding:2.5px 5px;">${esc(l.unitDescription)}</td>
                            <td style="padding:2.5px 5px;">${esc(l.unitsFormatted)}</td>
                            <td style="padding:2.5px 5px;">${esc(formatCurrency(l.linePrice, settings))}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>`
            }
          </div>

          <div>
            <div style="display:grid;grid-template-columns:1.1fr 1fr 1.15fr;border:1px solid #000;font-size:9.5px;">
              <div style="border-right:1px solid #000;padding:6px 8px;line-height:1.45;">
                ${
                  company.bankName || company.accountNumber || company.accountHolder
                    ? `<div style="font-weight:700;">${esc(company.bankName || '')}${company.branchName ? ` (${esc(company.branchName)})` : ''}</div>
                       ${company.accountHolder ? `<div>${esc(company.accountHolder)}</div>` : ''}
                       ${company.accountNumber ? `<div>Acc: ${esc(company.accountNumber)}${company.branchCode ? ` · Code: ${esc(company.branchCode)}` : ''}</div>` : ''}
                       ${company.swiftCode ? `<div>Swift: ${esc(company.swiftCode)}</div>` : ''}`
                    : ''
                }
                ${terms ? `<div style="margin-top:4px;white-space:pre-line;">${esc(terms)}</div>` : ''}
              </div>
              <div style="border-right:1px solid #000;padding:8px 10px;display:flex;flex-direction:column;justify-content:space-between;font-weight:700;line-height:2;">
                <div>Date:_____________________</div>
                <div>Name:____________________</div>
                <div>Signature:_________________</div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;padding:4px 8px;border-bottom:1px solid #000;font-weight:700;">
                  <span>Sub Total</span>
                  <span>${esc(formatCurrency(costing.subtotalBeforeDiscount, settings))}</span>
                </div>
                ${
                  costing.discountPercent > 0
                    ? `<div style="display:flex;justify-content:space-between;padding:3px 8px;border-bottom:1px solid #000;"><span>Discount (${costing.discountPercent}%)</span><span>-${esc(formatCurrency(costing.discountAmount, settings))}</span></div>`
                    : `<div style="height:18px;border-bottom:1px solid #000;"></div>`
                }
                ${
                  costing.tax1Percent > 0
                    ? `<div style="display:flex;justify-content:space-between;padding:3px 8px;border-bottom:1px solid #000;"><span>${esc(costing.tax1Name)} (${costing.tax1Percent}%)</span><span>${esc(formatCurrency(costing.tax1Amount, settings))}</span></div>`
                    : `<div style="height:18px;border-bottom:1px solid #000;"></div>`
                }
                <div style="display:flex;justify-content:space-between;padding:4px 8px;font-weight:700;">
                  <span>Grand Total</span>
                  <span>${esc(formatCurrency(costing.grandTotal, settings))}</span>
                </div>
              </div>
            </div>
            <div style="border:1px solid #000;border-top:none;padding:2px 8px;margin-top:3px;font-size:9px;display:flex;justify-content:flex-end;align-items:center;">
              <span style="margin-right:48px;">Generated using MaxCut - visit www.maxcutsoftware.com to get your free copy</span>
              <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
              <span>Page &nbsp;1 of 1</span>
            </div>
          </div>
        </div>
      `;
    }

    // 3. Job Summary (Authentic MaxCut 2.9.6.8 Layout)
    if (templateName === 'Job Summary') {
      const jobCutLenIn = sheets.reduce(
        (sum, s) =>
          sum +
          s.repeatCount *
            s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0),
        0
      );
      const jobWastagePct = Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0));
      const dateReqStr = jobDetails.dateRequired
        ? new Date(jobDetails.dateRequired).toLocaleDateString()
        : '';

      // Group sheet summaries by material
      const matGroups = new Map<
        string,
        {
          name: string;
          hasGrain: boolean;
          thickness: number;
          length: number;
          width: number;
          panels: number;
          sheetsCount: number;
          cutLenIn: number;
          usedSqIn: number;
          totalSqIn: number;
        }
      >();
      for (const s of sheets) {
        const mat = materials.find((m) => m.id === s.materialId);
        const sCut = s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
        const cur = matGroups.get(s.materialId) || {
          name: s.materialName,
          hasGrain: Boolean(mat?.hasGrain),
          thickness: mat?.thickness ?? 18 / 25.4,
          length: s.sheetLength,
          width: s.sheetWidth,
          panels: 0,
          sheetsCount: 0,
          cutLenIn: 0,
          usedSqIn: 0,
          totalSqIn: 0,
        };
        cur.panels += s.parts.length * s.repeatCount;
        cur.sheetsCount += s.repeatCount;
        cur.cutLenIn += sCut * s.repeatCount;
        cur.usedSqIn += s.usedAreaSqIn * s.repeatCount;
        cur.totalSqIn += s.totalSheetAreaSqIn * s.repeatCount;
        matGroups.set(s.materialId, cur);
      }

      const edgingList = Object.values(optimizationResult.edgingTotalsByMaterial).filter(
        (e) => e.rawFeet > 0
      );

      const headerHtml = `
        <div style="border:1px solid #000;margin-bottom:8px;">
          <div style="text-align:center;font-size:15px;font-weight:700;padding:5px;border-bottom:1px solid #000;">Job Summary - ${esc(jobCode)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:6px 14px;line-height:1.48;">
            <div>
              <div>Client Name : ${esc(jobDetails.customerName || '')}</div>
              <div>Job Reference : ${esc(jobDetails.jobReference || company.companyName || '')}</div>
              <div>Date Required : ${esc(dateReqStr)}</div>
              <div>Phone Number : ${esc(jobDetails.phone || '')}</div>
              <div>Fax Number : ${esc(jobDetails.faxNo || '')}</div>
              <div>Cell No : ${esc(jobDetails.cell || '')}</div>
            </div>
            <div>
              <div>Optimized Sheets : ${optimizationResult.totalPhysicalSheets}</div>
              <div>Total Panels : ${optimizationResult.totalPartsPlaced}</div>
              <div>Job Wastage : ${jobWastagePct.toFixed(2)} %</div>
              <div>Job Cut Length : ${esc(formatDimension(jobCutLenIn, unit, true))}</div>
              <div>Unique Layouts : ${sheets.length}</div>
              <div>Materials : ${matGroups.size + edgingList.length}</div>
              ${costing.totalGrooveInches > 0 ? `<div>Total Grooving : ${esc(formatDimension(costing.totalGrooveInches, unit, true))}</div>` : ''}
              ${costing.totalHoleCount > 0 ? `<div>Total Holes : ${costing.totalHoleCount}</div>` : ''}
            </div>
          </div>
        </div>
      `;

      const sheetBannerHtml = `<div style="border:1px solid #000;padding:3px 6px;font-size:12.5px;font-weight:700;margin-bottom:6px;">Sheet Materials</div>`;
      const edgingBannerHtml = `<div style="border:1px solid #000;padding:3px 6px;font-size:12.5px;font-weight:700;margin:6px 0 6px;">Edging Materials</div>`;

      const sheetBlocks = Array.from(matGroups.values()).map((mg) => {
        const wastePct = mg.totalSqIn > 0 ? Math.max(0, 100 - (mg.usedSqIn / mg.totalSqIn) * 100) : 0;
        const areaSqM = mg.usedSqIn * 0.00064516;
        return {
          heightMm: 39,
          html: `<div style="margin:0 0 8px 12px;line-height:1.38;break-inside:avoid;page-break-inside:avoid;">
            <div style="font-weight:700;">${esc(mg.name)}</div>
            <div style="margin-left:10px;">
              <div>Has Grain : ${mg.hasGrain ? 'Yes' : 'No'}</div>
              <div>Thickness : ${esc(formatDimension(mg.thickness, unit, true))}</div>
              <div>Sheet Length : ${esc(formatDimension(mg.length, unit, true))}</div>
              <div>Sheet Width : ${esc(formatDimension(mg.width, unit, true))}</div>
              <div>Material Panels : ${mg.panels}</div>
              <div>Sheets : ${mg.sheetsCount}</div>
              <div>Material Cut Length : ${esc(formatDimension(mg.cutLenIn, unit, true))}</div>
              <div>Material Wastage : ${wastePct.toFixed(2)} %</div>
              <div>Area : ${areaSqM.toFixed(3)} m²</div>
            </div>
          </div>`,
        };
      });

      const edgingBlocks = edgingList.map((et) => {
        const em = edgingMap[et.edgingId];
        const lenIn = et.rawFeet * 12;
        return {
          heightMm: 17,
          html: `<div style="margin:0 0 7px 12px;line-height:1.38;break-inside:avoid;page-break-inside:avoid;">
            <div style="font-weight:700;">${esc(et.name)}</div>
            <div style="margin-left:10px;">
              <div>Thickness : ${esc(formatDimension(em?.thickness ?? 1 / 25.4, unit, true))}</div>
              <div>Length : ${esc(formatDimension(lenIn, unit, true))}</div>
              <div>Roll Length : ${esc(formatDimension(em?.rollLength ?? 15000 / 25.4, unit, true))}</div>
            </div>
          </div>`,
        };
      });

      // Paginate into exact A4 portrait pages (296mm height) so the footer never orphans onto a blank page
      const PAGE_BUDGET_MM = 264;
      const HEADER_MM = 38;
      const BANNER_MM = 9.5;
      const pages: string[][] = [[headerHtml]];
      let usedMm = HEADER_MM;

      const pushPage = () => {
        pages.push([]);
        usedMm = 0;
      };

      const appendSection = (bannerHtml: string, items: { heightMm: number; html: string }[]) => {
        if (items.length === 0) {
          if (usedMm + BANNER_MM > PAGE_BUDGET_MM && pages[pages.length - 1].length > 0) {
            pushPage();
          }
          pages[pages.length - 1].push(bannerHtml);
          usedMm += BANNER_MM;
          return;
        }
        // Keep section banner together with at least its first item
        if (usedMm + BANNER_MM + items[0].heightMm > PAGE_BUDGET_MM && pages[pages.length - 1].length > 0) {
          pushPage();
        }
        pages[pages.length - 1].push(bannerHtml);
        usedMm += BANNER_MM;

        for (const item of items) {
          if (usedMm + item.heightMm > PAGE_BUDGET_MM && pages[pages.length - 1].length > 0) {
            pushPage();
          }
          pages[pages.length - 1].push(item.html);
          usedMm += item.heightMm;
        }
      };

      appendSection(sheetBannerHtml, sheetBlocks);
      appendSection(edgingBannerHtml, edgingBlocks);

      const totalPages = pages.length;
      const todayStr = new Date().toLocaleDateString();

      return pages
        .map(
          (pageBlocks, pageIdx) => `
        <div class="report-section mc-layout-page print-page-break" style="width:210mm;height:296mm;max-height:296mm;overflow:hidden;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div>
            ${pageBlocks.join('')}
          </div>

          <div style="border-top:1px solid #000;padding:4px 10px;display:flex;justify-content:space-between;align-items:center;font-size:9px;flex-shrink:0;">
            <span style="flex:1;text-align:center;">${esc(company.companyName || 'MaxCut Business Edition')}</span>
            <span style="margin-right:20px;">${todayStr}</span>
            <span>Page &nbsp;${pageIdx + 1} of ${totalPages}</span>
          </div>
        </div>
      `
        )
        .join('');
    }

    // 3b. Job Resources Summary (Authentic MaxCut A4 Landscape Layout)
    if (templateName === 'Job Resources Summary') {
      const dateReqStr = jobDetails.dateRequired
        ? new Date(jobDetails.dateRequired).toLocaleDateString()
        : '';
      const companyLogoHtml = company.logoDataUrl
        ? `<div style="text-align:center;padding:4px 6px;border-bottom:1px solid #000;"><img src="${company.logoDataUrl}" alt="Logo" style="${company.logoPlacement === 'center_scale' ? 'width:100%;max-height:24mm;object-fit:contain;' : 'max-height:20mm;max-width:85%;object-fit:contain;'}display:inline-block;"/></div>`
        : '';
      const companyAddrLines = [
        company.address,
        company.address2,
        [company.area, company.province, company.country].filter(Boolean).join(', '),
      ].filter(Boolean);
      return `
        <div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div>
            <div style="border:1px solid #000;">
              ${companyLogoHtml}
              <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">Job Resources Summary - ${esc(jobDetails.quoteNumber || '')}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:0 12px;padding:7px 10px;line-height:1.5;">
                <div>
                  <div style="font-weight:700;">${esc(company.companyName || 'Your Company Name')}</div>
                  ${companyAddrLines.map((ln) => `<div>${esc(ln)}</div>`).join('')}
                  ${company.regNumber ? `<div>${esc(company.regNumber)}</div>` : ''}
                  ${company.vatNumber ? `<div>Tax No. : ${esc(company.vatNumber)}</div>` : ''}
                </div>
                <div>
                  ${company.phone ? `<div>Tel : ${esc(company.phone)}</div>` : ''}
                  ${company.fax ? `<div>Fax : ${esc(company.fax)}</div>` : ''}
                  ${company.email ? `<div>Email : ${esc(company.email)}</div>` : ''}
                  ${company.website ? `<div>Web : ${esc(company.website)}</div>` : ''}
                  <div>Representative : ${esc(company.contactName || jobDetails.contactPerson || '')}</div>
                </div>
                <div>
                  <div>Invoice To : &nbsp;${esc(jobDetails.customerName || '')}</div>
                  <div>Client Cell Phone : &nbsp;${esc(jobDetails.cell || jobDetails.phone || '')}</div>
                  <div>Reference : &nbsp;${esc(jobDetails.jobReference || '')}</div>
                  <div>Date Required : &nbsp;${esc(dateReqStr)}</div>
                </div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
              <thead>
                <tr style="border-bottom:1px solid #000;font-weight:700;">
                  <th style="text-align:left;padding:3px 5px;">Name</th>
                  <th style="text-align:left;padding:3px 5px;">Price per Unit</th>
                  <th style="text-align:left;padding:3px 5px;">Unit Description</th>
                  <th style="text-align:left;padding:3px 5px;">Units</th>
                  ${showCostOnReports ? '<th style="text-align:left;padding:3px 5px;">Line Cost</th><th style="text-align:left;padding:3px 5px;">Line Profit</th>' : ''}
                  <th style="text-align:left;padding:3px 5px;">Line Price</th>
                </tr>
              </thead>
              <tbody>
                ${costing.lines
                  .map(
                    (l) => `<tr style="border-bottom:1px solid #444;">
                      <td style="padding:2.5px 5px;">${esc(l.name)}</td>
                      <td style="padding:2.5px 5px;">${esc(formatCurrency(l.unitPrice, settings))}</td>
                      <td style="padding:2.5px 5px;">${esc(l.unitDescription)}</td>
                      <td style="padding:2.5px 5px;">${esc(l.unitsFormatted)}</td>
                      ${
                        showCostOnReports
                          ? `<td style="padding:2.5px 5px;">${esc(formatCurrency(l.lineCost, settings))}</td><td style="padding:2.5px 5px;">${esc(formatCurrency(l.lineProfit, settings))}</td>`
                          : ''
                      }
                      <td style="padding:2.5px 5px;">${esc(formatCurrency(l.linePrice, settings))}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          <div>
            <div style="display:flex;justify-content:flex-end;margin-bottom:3px;">
              <div style="width:320px;border:1px solid #000;font-size:9.5px;font-weight:700;">
                ${showCostOnReports ? `<div style="display:flex;justify-content:space-between;padding:4px 8px;border-bottom:1px solid #000;"><span>Cost</span><span>${esc(formatCurrency(costing.totalCost, settings))}</span></div>` : ''}
                <div style="display:flex;justify-content:space-between;padding:4px 8px;border-bottom:1px solid #000;"><span>Sub Total</span><span>${esc(formatCurrency(costing.subtotalBeforeDiscount, settings))}</span></div>
                ${showCostOnReports ? `<div style="display:flex;justify-content:space-between;padding:4px 8px;border-bottom:1px solid #000;"><span>Profit</span><span>${esc(formatCurrency(costing.totalProfit, settings))}</span></div>` : ''}
                <div style="display:flex;justify-content:space-between;padding:4px 8px;"><span>Grand Total</span><span>${esc(formatCurrency(costing.grandTotal, settings))}</span></div>
              </div>
            </div>
            <div style="border:1px solid #000;padding:2px 8px;font-size:9px;display:flex;justify-content:flex-end;align-items:center;">
              <span style="margin-right:48px;">Generated using MaxCut - visit www.maxcutsoftware.com to get your free copy</span>
              <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
              <span>Page &nbsp;1 of 1</span>
            </div>
          </div>
        </div>
      `;
    }

    // 4. Cutting Lists (4 distinct Authentic MaxCut A4 Landscape variants)
    if (templateName.startsWith('Cutting List')) {
      const withBarcode = templateName.includes('Barcode');
      const isExpanded = templateName.includes('Expanded');
      const isHolesGrooves = templateName.includes('Holes');
      const jobCutLenIn = sheets.reduce(
        (sum, s) =>
          sum +
          s.repeatCount *
            s.cuts.reduce((cs, c) => cs + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0),
        0
      );
      const jobWastagePct = Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0));
      const dateReqStr = jobDetails.dateRequired
        ? new Date(jobDetails.dateRequired).toLocaleDateString()
        : '';

      const activePanels = effectivePanels.filter((p) => p.enabled);
      const panelsByMat = new Map<string, typeof activePanels>();
      activePanels.forEach((p) => {
        const list = panelsByMat.get(p.materialId) || [];
        list.push(p);
        panelsByMat.set(p.materialId, list);
      });

      return `
        <div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
          <div>
            <div style="border:1px solid #000;margin-bottom:8px;">
              <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">${esc(templateName)}</div>
              <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:0 16px;padding:7px 14px;line-height:1.5;">
                <div>
                  <div>Job Reference : &nbsp;&nbsp;${esc(jobDetails.jobReference || company.companyName || '')}</div>
                  <div>Client Name : &nbsp;&nbsp;${esc(jobDetails.customerName || '')}</div>
                  <div>Phone Number : &nbsp;&nbsp;${esc(jobDetails.phone || '')}</div>
                  <div>Fax Number : &nbsp;&nbsp;${esc(jobDetails.faxNo || '')}</div>
                  <div>Address : &nbsp;&nbsp;${esc(jobDetails.address || '')}</div>
                </div>
                <div>
                  <div>Total Sheets : &nbsp;&nbsp;${optimizationResult.totalPhysicalSheets}</div>
                  <div>Job Panels : &nbsp;&nbsp;${optimizationResult.totalPartsPlaced}</div>
                  <div>Job Wastage : &nbsp;&nbsp;${jobWastagePct.toFixed(2)} %</div>
                  <div>Job Cut Length : &nbsp;&nbsp;${esc(formatDimension(jobCutLenIn, unit, true))}</div>
                  <div>Date Required : &nbsp;&nbsp;${esc(dateReqStr)}</div>
                </div>
              </div>
              ${withBarcode ? `<div style="padding:4px 14px;border-top:1px solid #000;">${generateCode39Svg(jobCode, 20)}</div>` : ''}
            </div>

            ${Array.from(panelsByMat.entries())
              .map(([matId, matPanels]) => {
                const matObj = materials.find((m) => m.id === matId);
                const matLabel = matObj
                  ? `${matObj.name} (${formatDimension(matObj.length, unit, false)}x${formatDimension(matObj.width, unit, false)})`
                  : matId;

                if (isHolesGrooves) {
                  return `<div style="margin-bottom:10px;">
                    <div style="font-weight:700;margin-bottom:2px;">${esc(matLabel)}</div>
                    <table style="width:100%;border-collapse:collapse;font-size:8.5px;border:1px solid #000;">
                      <thead>
                        <tr style="border-bottom:1px solid #000;font-weight:700;">
                          <th></th>
                          <th colspan="3" style="text-align:center;padding:2px 4px;">Cutting Size</th>
                          <th colspan="4" style="text-align:center;padding:2px 4px;">Edging</th>
                          <th colspan="4" style="text-align:center;padding:2px 4px;">Holes</th>
                          <th colspan="4" style="text-align:center;padding:2px 4px;">Grooving</th>
                          <th></th>
                        </tr>
                        <tr style="border-bottom:1px solid #000;font-weight:700;">
                          <th style="text-align:left;padding:2px 4px;">Code</th>
                          <th style="text-align:left;padding:2px 4px;">Length</th>
                          <th style="text-align:left;padding:2px 4px;">Width</th>
                          <th style="text-align:left;padding:2px 4px;">Qty</th>
                          <th style="text-align:left;padding:2px 4px;">Edg L1</th>
                          <th style="text-align:left;padding:2px 4px;">Edg L2</th>
                          <th style="text-align:left;padding:2px 4px;">Edg W1</th>
                          <th style="text-align:left;padding:2px 4px;">Edg W2</th>
                          <th style="text-align:left;padding:2px 4px;">Hol L1</th>
                          <th style="text-align:left;padding:2px 4px;">Hol L2</th>
                          <th style="text-align:left;padding:2px 4px;">Hol W1</th>
                          <th style="text-align:left;padding:2px 4px;">Hol W2</th>
                          <th style="text-align:left;padding:2px 4px;">Grv L1</th>
                          <th style="text-align:left;padding:2px 4px;">Grv L2</th>
                          <th style="text-align:left;padding:2px 4px;">Grv W1</th>
                          <th style="text-align:left;padding:2px 4px;">Grv W2</th>
                          <th style="text-align:left;padding:2px 4px;">Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${matPanels
                          .map((p) => {
                            const dims = computePanelDimensions(p, edgingMap, settings.subtractEdgingFromCutSize);
                            const hol = (edge: string) =>
                              (p.holesList || []).filter((h) => h.edge === edge).map((h) => `Ø${formatDimension(h.diameter, unit, false)}`).join(', ');
                            const grv = (edge: string) =>
                              (p.groovesList || []).filter((g) => g.edge === edge).map((g) => `${formatDimension(g.width, unit, false)}x${formatDimension(g.depth, unit, false)}`).join(', ');
                            return `<tr style="border-bottom:1px solid #444;">
                              <td style="padding:2px 4px;">${esc(p.name)}</td>
                              <td style="padding:2px 4px;">${esc(formatDimension(dims.cutLength, unit, true))}</td>
                              <td style="padding:2px 4px;">${esc(formatDimension(dims.cutWidth, unit, true))}</td>
                              <td style="padding:2px 4px;">${p.quantity}</td>
                              <td style="padding:2px 4px;">${esc(p.edging.length1 ? edgingMap[p.edging.length1]?.name || '' : '')}</td>
                              <td style="padding:2px 4px;">${esc(p.edging.length2 ? edgingMap[p.edging.length2]?.name || '' : '')}</td>
                              <td style="padding:2px 4px;">${esc(p.edging.width1 ? edgingMap[p.edging.width1]?.name || '' : '')}</td>
                              <td style="padding:2px 4px;">${esc(p.edging.width2 ? edgingMap[p.edging.width2]?.name || '' : '')}</td>
                              <td style="padding:2px 4px;">${esc(hol('L1'))}</td>
                              <td style="padding:2px 4px;">${esc(hol('L2'))}</td>
                              <td style="padding:2px 4px;">${esc(hol('W1'))}</td>
                              <td style="padding:2px 4px;">${esc(hol('W2'))}</td>
                              <td style="padding:2px 4px;">${esc(grv('L1'))}</td>
                              <td style="padding:2px 4px;">${esc(grv('L2'))}</td>
                              <td style="padding:2px 4px;">${esc(grv('W1'))}</td>
                              <td style="padding:2px 4px;">${esc(grv('W2'))}</td>
                              <td style="padding:2px 4px;">${esc(p.notes || '')}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>`;
                }

                if (isExpanded) {
                  return `<div style="margin-bottom:10px;">
                    <div style="font-weight:700;margin-bottom:2px;">${esc(matLabel)}</div>
                    <table style="width:100%;border-collapse:collapse;font-size:9px;border:1px solid #000;">
                      <thead>
                        <tr style="border-bottom:1px solid #000;font-weight:700;">
                          <th></th>
                          <th colspan="3" style="text-align:center;padding:2px 5px;">Expanded Size</th>
                          <th colspan="3" style="text-align:center;padding:2px 5px;">Final Size</th>
                        </tr>
                        <tr style="border-bottom:1px solid #000;font-weight:700;">
                          <th style="text-align:left;padding:2px 5px;">Code</th>
                          <th style="text-align:left;padding:2px 5px;">Length</th>
                          <th style="text-align:left;padding:2px 5px;">Width</th>
                          <th style="text-align:left;padding:2px 5px;">Qty</th>
                          <th style="text-align:left;padding:2px 5px;">Length</th>
                          <th style="text-align:left;padding:2px 5px;">Width</th>
                          <th style="text-align:left;padding:2px 5px;">Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${matPanels
                          .map((p) => {
                            const dims = computePanelDimensions(p, edgingMap, settings.subtractEdgingFromCutSize);
                            return `<tr style="border-bottom:1px solid #444;">
                              <td style="padding:2.5px 5px;">${esc(p.name)}</td>
                              <td style="padding:2.5px 5px;">${esc(formatDimension(dims.cutLength, unit, true))}</td>
                              <td style="padding:2.5px 5px;">${esc(formatDimension(dims.cutWidth, unit, true))}</td>
                              <td style="padding:2.5px 5px;">${p.quantity}</td>
                              <td style="padding:2.5px 5px;">${esc(formatDimension(dims.finishedLength, unit, true))}</td>
                              <td style="padding:2.5px 5px;">${esc(formatDimension(dims.finishedWidth, unit, true))}</td>
                              <td style="padding:2.5px 5px;">${p.quantity}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>`;
                }

                return `<div style="margin-bottom:10px;">
                  <div style="font-weight:700;margin-bottom:2px;">${esc(matLabel)}</div>
                  <table style="width:100%;border-collapse:collapse;font-size:9px;border:1px solid #000;">
                    <thead>
                      <tr style="border-bottom:1px solid #000;font-weight:700;">
                        <th></th>
                        <th colspan="3" style="text-align:center;padding:2px 5px;">Actual Size</th>
                        <th></th>
                        <th colspan="3" style="text-align:center;padding:2px 5px;">Cutting Size</th>
                        ${withBarcode ? '<th></th>' : ''}
                        <th></th>
                      </tr>
                      <tr style="border-bottom:1px solid #000;font-weight:700;">
                        <th style="text-align:left;padding:2px 5px;">Code</th>
                        <th style="text-align:left;padding:2px 5px;">Length</th>
                        <th style="text-align:left;padding:2px 5px;">Width</th>
                        <th style="text-align:left;padding:2px 5px;">Qty</th>
                        <th style="text-align:left;padding:2px 5px;">Edging (L-L-W-W)</th>
                        <th style="text-align:left;padding:2px 5px;">Length</th>
                        <th style="text-align:left;padding:2px 5px;">Width</th>
                        <th style="text-align:left;padding:2px 5px;">Qty</th>
                        ${withBarcode ? '<th style="text-align:left;padding:2px 5px;">Barcode</th>' : ''}
                        <th style="text-align:left;padding:2px 5px;">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${matPanels
                        .map((p) => {
                          const dims = computePanelDimensions(p, edgingMap, settings.subtractEdgingFromCutSize);
                          const edgingStr = [p.edging.length1, p.edging.length2, p.edging.width1, p.edging.width2]
                            .map((id) => (id ? edgingMap[id]?.name || '1' : '0'))
                            .join('-');
                          return `<tr style="border-bottom:1px solid #444;">
                            <td style="padding:2.5px 5px;">${esc(p.name)}</td>
                            <td style="padding:2.5px 5px;">${esc(formatDimension(dims.finishedLength, unit, true))}</td>
                            <td style="padding:2.5px 5px;">${esc(formatDimension(dims.finishedWidth, unit, true))}</td>
                            <td style="padding:2.5px 5px;">${p.quantity}</td>
                            <td style="padding:2.5px 5px;">${esc(edgingStr)}</td>
                            <td style="padding:2.5px 5px;">${esc(formatDimension(dims.cutLength, unit, true))}</td>
                            <td style="padding:2.5px 5px;">${esc(formatDimension(dims.cutWidth, unit, true))}</td>
                            <td style="padding:2.5px 5px;">${p.quantity}</td>
                            ${withBarcode ? `<td style="padding:2px 4px;">${generateCode39Svg(p.name.slice(0, 10), 14)}</td>` : ''}
                            <td style="padding:2.5px 5px;">${esc(p.notes || '')}</td>
                          </tr>`;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>`;
              })
              .join('')}
          </div>
          <div style="border:1px solid #000;padding:2px 8px;margin-top:6px;font-size:9px;display:flex;justify-content:flex-end;align-items:center;">
            <span style="margin-right:48px;">Generated using MaxCut - visit www.maxcutsoftware.com to get your free copy</span>
            <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
            <span>Page &nbsp;1 of 1</span>
          </div>
        </div>
      `;
    }

    // 5. Dedicated Item Lists (Authentic MaxCut A4 Landscape Layouts)
    const dateReqMeta = jobDetails.dateRequired
      ? new Date(jobDetails.dateRequired).toLocaleDateString()
      : '';
    const renderItemListHeader = (title: string, extraRight?: string) => `
      <div style="border:1px solid #000;">
        <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">${esc(title)}</div>
        <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:0 16px;padding:7px 14px;line-height:1.5;">
          <div>
            <div>Client Name : &nbsp;&nbsp;${esc(jobDetails.customerName || '')}</div>
            <div>Phone Number : &nbsp;&nbsp;${esc(jobDetails.phone || '')}</div>
            <div>Fax Number : &nbsp;&nbsp;${esc(jobDetails.faxNo || '')}</div>
            <div>Address : &nbsp;&nbsp;${esc(jobDetails.address || '')}</div>
          </div>
          <div>
            <div>Job Reference : &nbsp;&nbsp;${esc(jobDetails.jobReference || '')}</div>
            <div>Quote Number : &nbsp;&nbsp;${esc(jobDetails.quoteNumber || '')}</div>
            ${extraRight || ''}
            <div>Date Required : &nbsp;&nbsp;${esc(dateReqMeta)}</div>
          </div>
        </div>
      </div>
    `;
    const itemListFooter = `
      <div style="border:1px solid #000;padding:2px 8px;margin-top:6px;font-size:9px;display:flex;justify-content:flex-end;align-items:center;">
        <span style="margin-right:48px;">Generated using MaxCut - visit www.maxcutsoftware.com to get your free copy</span>
        <span style="margin-right:20px;">${new Date().toLocaleDateString()}</span>
        <span>Page &nbsp;1 of 1</span>
      </div>
    `;

    if (templateName === 'Edging Item List') {
      const edgeRows = new Map<string, { material: string; lengthIn: number; qty: number }>();
      effectivePanels
        .filter((p) => p.enabled)
        .forEach((p) => {
          const edges: [string | undefined, number][] = [
            [p.edging.length1, p.length],
            [p.edging.length2, p.length],
            [p.edging.width1, p.width],
            [p.edging.width2, p.width],
          ];
          edges.forEach(([eid, len]) => {
            if (!eid) return;
            const matName = edgingMap[eid]?.name || eid;
            const key = `${matName}__${len.toFixed(4)}`;
            const cur = edgeRows.get(key) || { material: matName, lengthIn: len, qty: 0 };
            cur.qty += p.quantity;
            edgeRows.set(key, cur);
          });
        });

      return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          ${renderItemListHeader(`Edging - ${jobCode}`)}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
            <thead>
              <tr style="border-bottom:1px solid #000;font-weight:700;">
                <th style="text-align:left;padding:3px 5px;">Code</th>
                <th style="text-align:left;padding:3px 5px;">Material</th>
                <th style="text-align:left;padding:3px 5px;">Length</th>
                <th style="text-align:left;padding:3px 5px;">Qty</th>
                <th style="text-align:left;padding:3px 5px;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${Array.from(edgeRows.values())
                .map((r) => `<tr style="border-bottom:1px solid #444;">
                  <td style="padding:2.5px 5px;"></td>
                  <td style="padding:2.5px 5px;">${esc(r.material)}</td>
                  <td style="padding:2.5px 5px;">${esc(formatDimension(r.lengthIn, unit, true))}</td>
                  <td style="padding:2.5px 5px;">${r.qty}</td>
                  <td style="padding:2.5px 5px;"></td>
                </tr>`)
                .join('') || '<tr><td colspan="5" style="padding:6px;">No edging items in this job.</td></tr>'}
            </tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Hardware Item List') {
      return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          ${renderItemListHeader(`Hardware - ${jobCode}`)}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
            <thead>
              <tr style="border-bottom:1px solid #000;font-weight:700;">
                <th style="text-align:left;padding:3px 5px;">Code</th>
                <th style="text-align:left;padding:3px 5px;">Hardware Item</th>
                <th style="text-align:left;padding:3px 5px;">Unit</th>
                <th style="text-align:left;padding:3px 5px;">Qty</th>
                <th style="text-align:left;padding:3px 5px;">Unit Price</th>
                <th style="text-align:left;padding:3px 5px;">Total</th>
                <th style="text-align:left;padding:3px 5px;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${hardware
                .map((h) => `<tr style="border-bottom:1px solid #444;">
                  <td style="padding:2.5px 5px;">${esc(h.code || '')}</td>
                  <td style="padding:2.5px 5px;">${esc(h.name)}</td>
                  <td style="padding:2.5px 5px;">${esc(h.unitDescription || 'each')}</td>
                  <td style="padding:2.5px 5px;">${h.quantity}</td>
                  <td style="padding:2.5px 5px;">${esc(formatCurrency(h.sellPrice ?? h.unitCost, settings))}</td>
                  <td style="padding:2.5px 5px;">${esc(formatCurrency((h.sellPrice ?? h.unitCost) * h.quantity, settings))}</td>
                  <td style="padding:2.5px 5px;">${esc(h.notes || '')}</td>
                </tr>`)
                .join('') || '<tr><td colspan="7" style="padding:6px;">No hardware items in this job.</td></tr>'}
            </tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Labor Item List' || templateName === 'Labour Item List') {
      return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          ${renderItemListHeader(`Labor - ${jobCode}`)}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
            <thead>
              <tr style="border-bottom:1px solid #000;font-weight:700;">
                <th style="text-align:left;padding:3px 5px;">Labor Resource</th>
                <th style="text-align:left;padding:3px 5px;">Basis</th>
                <th style="text-align:left;padding:3px 5px;">Qty / Hours</th>
                <th style="text-align:left;padding:3px 5px;">Unit Rate</th>
                <th style="text-align:left;padding:3px 5px;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${labour
                .map((l) => `<tr style="border-bottom:1px solid #444;">
                  <td style="padding:2.5px 5px;">${esc(l.name)}</td>
                  <td style="padding:2.5px 5px;">${esc(l.calcMode || 'per_hour')}</td>
                  <td style="padding:2.5px 5px;">${l.quantity} ${esc(l.unitDescription || '')}</td>
                  <td style="padding:2.5px 5px;">${esc(formatCurrency(l.sellRate ?? l.ratePerUnit, settings))}</td>
                  <td style="padding:2.5px 5px;">${esc(l.notes || '')}</td>
                </tr>`)
                .join('') || '<tr><td colspan="5" style="padding:6px;">No labor items in this job.</td></tr>'}
            </tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Input Item Group List') {
      return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          ${renderItemListHeader(`Input Item Group List - ${jobCode}`)}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;border-top:none;">
            <thead>
              <tr style="border-bottom:1px solid #000;font-weight:700;">
                <th style="text-align:left;padding:3px 5px;">Group Name</th>
                <th style="text-align:left;padding:3px 5px;">Qty Multiplier</th>
                <th style="text-align:left;padding:3px 5px;">Child Panels</th>
                <th style="text-align:left;padding:3px 5px;">Status</th>
                <th style="text-align:left;padding:3px 5px;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${groups
                .map((g) => {
                  const count = panels.filter((p) => p.groupId === g.id).length;
                  return `<tr style="border-bottom:1px solid #444;">
                    <td style="padding:2.5px 5px;">${esc(g.name)}</td>
                    <td style="padding:2.5px 5px;">x${g.quantity}</td>
                    <td style="padding:2.5px 5px;">${count}</td>
                    <td style="padding:2.5px 5px;">${g.enabled ? 'Included' : 'Excluded'}</td>
                    <td style="padding:2.5px 5px;">${esc(g.notes || '')}</td>
                  </tr>`;
                })
                .join('') || '<tr><td colspan="5" style="padding:6px;">No groups created in this job.</td></tr>'}
            </tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Job Notes') {
      return `<div class="report-section print-page-break" style="width:210mm;min-height:294mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          <div style="border:1px solid #000;margin-bottom:8px;">
            <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">Job Notes</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 16px;padding:7px 14px;line-height:1.5;">
              <div>
                <div>Job Reference : &nbsp;&nbsp;${esc(jobDetails.jobReference || '')}</div>
                <div>Client Name : &nbsp;&nbsp;${esc(jobDetails.customerName || '')}</div>
              </div>
              <div>
                <div>Quote Number : &nbsp;&nbsp;${esc(jobDetails.quoteNumber || '')}</div>
                <div>Date Required : &nbsp;&nbsp;${esc(dateReqMeta)}</div>
              </div>
            </div>
          </div>
          <div style="border:1px solid #000;padding:10px 12px;min-height:180mm;white-space:pre-wrap;font-size:10.5px;line-height:1.5;">${esc(jobDetails.notes || '')}</div>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Keyboard Shortcuts') {
      const shortcuts = [
        ['Ctrl+N', 'New Job'], ['Ctrl+O', 'Open Job (.mc3)'], ['Ctrl+S', 'Save Job'], ['Ctrl+Alt+S', 'Save As...'],
        ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo'], ['Ctrl+1 / 2 / 3 / 4', 'Switch Workspace Tabs'], ['F5', 'Optimize Sheets'],
        ['Insert / Alt+Enter', 'Add New Panel'], ['Enter', 'Edit Selected Item'], ['Delete', 'Delete Selected Item'],
        ['Ctrl+D', 'Duplicate Selected'], ['Ctrl+M', 'Multiply Duplicate'], ['Ctrl+X / C / V', 'Cut / Copy / Paste'],
        ['Ctrl+Num + / Ctrl+Num -', 'Group / Ungroup Selected'], ['Shift+Alt+Arrows', 'Move Out / Move Up / Move Down'],
        ['Ctrl+Shift+M', 'Mass Changes'], ['Ctrl+G / Ctrl+Shift+G', 'Match Grain / Manage Grain Match Groups'], ['Ctrl+L', 'Focus Library Search'],
      ];
      return `<div class="report-section print-page-break" style="width:210mm;min-height:294mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          <div style="border:1px solid #000;text-align:center;font-size:15px;font-weight:700;padding:6px;margin-bottom:8px;">Keyboard Shortcuts</div>
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #000;">
            <thead><tr style="border-bottom:1px solid #000;font-weight:700;"><th style="text-align:left;padding:4px 8px;">Shortcut</th><th style="text-align:left;padding:4px 8px;">Command</th></tr></thead>
            <tbody>${shortcuts.map(([k, d]) => `<tr style="border-bottom:1px solid #444;"><td style="padding:3px 8px;font-weight:700;">${esc(k)}</td><td style="padding:3px 8px;">${esc(d)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    if (templateName === 'Panel Input Item List') {
      const jobWastagePct = Math.max(0, 100 - (optimizationResult.overallYieldPercent || 0));
      return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
        <div>
          <div style="border:1px solid #000;margin-bottom:8px;">
            <div style="text-align:center;font-size:15px;font-weight:700;padding:6px;border-bottom:1px solid #000;">Panel Input Item List</div>
            <div style="display:grid;grid-template-columns:1.25fr 1fr 0.9fr;gap:0 16px;padding:7px 14px;line-height:1.5;">
              <div>
                <div>Job Reference : &nbsp;&nbsp;${esc(jobDetails.jobReference || '')}</div>
                <div>Phone Number : &nbsp;&nbsp;${esc(jobDetails.phone || '')}</div>
              </div>
              <div>
                <div>Client Name : &nbsp;&nbsp;${esc(jobDetails.customerName || '')}</div>
                <div>Job Wastage : &nbsp;&nbsp;${jobWastagePct.toFixed(2)} %</div>
              </div>
              <div>
                <div>Job Panels : &nbsp;&nbsp;${optimizationResult.totalPartsPlaced}</div>
                <div>Date Required : &nbsp;&nbsp;${esc(dateReqMeta)}</div>
              </div>
            </div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:8.5px;border:1px solid #000;">
            <thead>
              <tr style="border-bottom:1px solid #000;font-weight:700;">
                <th style="text-align:left;padding:3px 5px;width:130px;">Ungrouped Items</th>
                <th style="text-align:left;padding:3px 4px;width:42px;"></th>
                <th style="text-align:left;padding:3px 4px;">Input</th>
                <th style="text-align:left;padding:3px 4px;">Expanded</th>
                <th style="text-align:left;padding:3px 4px;">Final</th>
                <th style="text-align:left;padding:3px 4px;">Edging 1</th>
                <th style="text-align:left;padding:3px 4px;">Edging 2</th>
                <th style="text-align:left;padding:3px 4px;">Holes 1</th>
                <th style="text-align:left;padding:3px 4px;">Holes 2</th>
                <th style="text-align:left;padding:3px 4px;">Grooving 1</th>
                <th style="text-align:left;padding:3px 4px;">Grooving 2</th>
              </tr>
            </thead>
            <tbody>
              ${panels
                .map((p) => {
                  const matName = materials.find((m) => m.id === p.materialId)?.name || '';
                  const dims = computePanelDimensions(p, edgingMap, settings.subtractEdgingFromCutSize);
                  const eL1 = p.edging.length1 ? edgingMap[p.edging.length1]?.name || '' : '';
                  const eL2 = p.edging.length2 ? edgingMap[p.edging.length2]?.name || '' : '';
                  const eW1 = p.edging.width1 ? edgingMap[p.edging.width1]?.name || '' : '';
                  const eW2 = p.edging.width2 ? edgingMap[p.edging.width2]?.name || '' : '';
                  return `
                    <tr>
                      <td rowspan="3" style="border-bottom:1px solid #000;padding:3px 5px;vertical-align:top;">
                        <div>${esc(p.name)}</div>
                        <div>Qty: ${p.quantity}</div>
                        <div>${esc(matName)}</div>
                      </td>
                      <td style="padding:2px 4px;font-weight:700;">Length</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(p.length, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(dims.cutLength, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(dims.finishedLength, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(eL1)}</td>
                      <td style="padding:2px 4px;">${esc(eL2)}</td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                    </tr>
                    <tr>
                      <td style="padding:2px 4px;font-weight:700;">Width</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(p.width, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(dims.cutWidth, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(formatDimension(dims.finishedWidth, unit, true))}</td>
                      <td style="padding:2px 4px;">${esc(eW1)}</td>
                      <td style="padding:2px 4px;">${esc(eW2)}</td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                      <td style="padding:2px 4px;"></td>
                    </tr>
                    <tr style="border-bottom:1px solid #000;">
                      <td style="padding:2px 4px;font-weight:700;">Notes</td>
                      <td colspan="9" style="padding:2px 4px;">${esc(p.notes || '')}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
        ${itemListFooter}
      </div>`;
    }

    // Input Item List (default)
    const edgeInputRows = new Map<string, { material: string; lengthIn: number; qty: number }>();
    effectivePanels
      .filter((p) => p.enabled)
      .forEach((p) => {
        (
          [
            [p.edging.length1, p.length],
            [p.edging.length2, p.length],
            [p.edging.width1, p.width],
            [p.edging.width2, p.width],
          ] as [string | undefined, number][]
        ).forEach(([eid, len]) => {
          if (!eid) return;
          const matName = edgingMap[eid]?.name || eid;
          const key = `${matName}__${len.toFixed(4)}`;
          const cur = edgeInputRows.get(key) || { material: matName, lengthIn: len, qty: 0 };
          cur.qty += p.quantity;
          edgeInputRows.set(key, cur);
        });
      });

    return `<div class="report-section print-page-break" style="width:297mm;min-height:207mm;padding:10mm 13mm 9mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;font-family:Arial,sans-serif;font-size:10px;color:#000;background:#fff;margin:0 auto;">
      <div>
        ${renderItemListHeader(`Input Item List - ${jobCode}`, `<div>Quantity : &nbsp;&nbsp;${panels.length}</div>`)}
        <div style="font-weight:700;margin:6px 0 2px;">Panel</div>
        <table style="width:100%;border-collapse:collapse;font-size:9px;border:1px solid #000;">
          <thead>
            <tr style="border-bottom:1px solid #000;font-weight:700;">
              <th style="text-align:left;padding:3px 5px;">Code</th>
              <th style="text-align:left;padding:3px 5px;">Resource</th>
              <th style="text-align:left;padding:3px 5px;">Length</th>
              <th style="text-align:left;padding:3px 5px;">Width</th>
              <th style="text-align:left;padding:3px 5px;">Qty</th>
              <th style="text-align:left;padding:3px 5px;">Edging (L-L-W-W)</th>
              <th style="text-align:left;padding:3px 5px;">Notes</th>
            </tr>
          </thead>
          <tbody>
            ${panels
              .map((p) => {
                const m = materials.find((x) => x.id === p.materialId)?.name || '';
                const edgingStr = [p.edging.length1, p.edging.length2, p.edging.width1, p.edging.width2]
                  .map((id) => (id ? edgingMap[id]?.name || '1' : '0'))
                  .join(' - ');
                return `<tr style="border-bottom:1px solid #444;">
                  <td style="padding:2.5px 5px;">${esc(p.name)}</td>
                  <td style="padding:2.5px 5px;">${esc(m)}</td>
                  <td style="padding:2.5px 5px;">${esc(formatDimension(p.length, unit, true))}</td>
                  <td style="padding:2.5px 5px;">${esc(formatDimension(p.width, unit, true))}</td>
                  <td style="padding:2.5px 5px;">${p.quantity}</td>
                  <td style="padding:2.5px 5px;">${esc(edgingStr)}</td>
                  <td style="padding:2.5px 5px;">${esc(p.notes || '')}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
        ${
          edgeInputRows.size > 0
            ? `<div style="font-weight:700;margin:8px 0 2px;">Panel Edging</div>
               <table style="width:100%;border-collapse:collapse;font-size:9px;border:1px solid #000;">
                 <thead>
                   <tr style="border-bottom:1px solid #000;font-weight:700;">
                     <th style="text-align:left;padding:3px 5px;">Code</th>
                     <th style="text-align:left;padding:3px 5px;">Resource</th>
                     <th style="text-align:left;padding:3px 5px;">Length</th>
                     <th style="text-align:left;padding:3px 5px;">Width</th>
                     <th style="text-align:left;padding:3px 5px;">Qty</th>
                     <th style="text-align:left;padding:3px 5px;">Edging (L-L-W-W)</th>
                     <th style="text-align:left;padding:3px 5px;">Notes</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${Array.from(edgeInputRows.values())
                     .map((r) => `<tr style="border-bottom:1px solid #444;">
                       <td style="padding:2.5px 5px;"></td>
                       <td style="padding:2.5px 5px;">${esc(r.material)}</td>
                       <td style="padding:2.5px 5px;">${esc(formatDimension(r.lengthIn, unit, true))}</td>
                       <td style="padding:2.5px 5px;"></td>
                       <td style="padding:2.5px 5px;">${r.qty}</td>
                       <td style="padding:2.5px 5px;"></td>
                       <td style="padding:2.5px 5px;"></td>
                     </tr>`)
                     .join('')}
                 </tbody>
               </table>`
            : ''
        }
      </div>
      ${itemListFooter}
    </div>`;
  };

  const buildLabelRecords = () => {
    const records: {
      title: string;
      group: string;
      material: string;
      cutLengthStr: string;
      cutWidthStr: string;
      cutSize: string;
      finishedSize: string;
      edgL1: string;
      edgL2: string;
      edgW1: string;
      edgW2: string;
      grain: string;
      notes: string;
      rawNotes: string;
      symbol: number;
      sheetIndex: number;
      sheetTotalForMaterial: number;
      panelIndexInMaterial: number;
      panelTotalInMaterial: number;
      isOffcut: boolean;
    }[] = [];

    const sheetsByMat = new Map<string, number>();
    const panelsByMat = new Map<string, number>();
    optimizationResult.sheets.forEach((s) => {
      sheetsByMat.set(s.materialId, (sheetsByMat.get(s.materialId) || 0) + s.repeatCount);
      panelsByMat.set(s.materialId, (panelsByMat.get(s.materialId) || 0) + s.parts.length * s.repeatCount);
    });
    const curSheetByMat = new Map<string, number>();
    const curPanelByMat = new Map<string, number>();

    optimizationResult.sheets.forEach((sheet) => {
      for (let copy = 0; copy < sheet.repeatCount; copy++) {
        const sIdx = (curSheetByMat.get(sheet.materialId) || 0) + 1;
        curSheetByMat.set(sheet.materialId, sIdx);
        const sTot = sheetsByMat.get(sheet.materialId) || 1;
        const pTot = panelsByMat.get(sheet.materialId) || sheet.parts.length;

        const parts = sheet.repeatedParts?.[copy - 1] ?? sheet.parts;
        parts.forEach((p, idx) => {
          const pIdx = (curPanelByMat.get(sheet.materialId) || 0) + 1;
          curPanelByMat.set(sheet.materialId, pIdx);
          const lenStr = formatDimension(p.cutLength, unit, true);
          const widStr = formatDimension(p.cutWidth, unit, true);

          records.push({
            title: p.name || '',
            group: p.groupTag || '',
            material: sheet.materialName,
            cutLengthStr: lenStr,
            cutWidthStr: widStr,
            cutSize: `${lenStr} x ${widStr}`,
            finishedSize: `${formatDimension(p.finishedLength, unit, true)} x ${formatDimension(p.finishedWidth, unit, true)}`,
            edgL1: p.edging.length1 ? edgingMap[p.edging.length1]?.name || 'E' : '',
            edgL2: p.edging.length2 ? edgingMap[p.edging.length2]?.name || 'E' : '',
            edgW1: p.edging.width1 ? edgingMap[p.edging.width1]?.name || 'E' : '',
            edgW2: p.edging.width2 ? edgingMap[p.edging.width2]?.name || 'E' : '',
            grain: p.grain,
            notes: p.notes || `${jobCode}:${p.name}`,
            rawNotes: p.notes || '',
            symbol: p.panelUniqueNumber ?? idx + 1,
            sheetIndex: sIdx,
            sheetTotalForMaterial: sTot,
            panelIndexInMaterial: pIdx,
            panelTotalInMaterial: pTot,
            isOffcut: false,
          });
        });
        if (includeOffcutLabels) {
          sheet.offcuts
            .filter((o) => o.isReusable)
            .forEach((o, idx) => {
              const ow = formatDimension(o.width, unit, true);
              const oh = formatDimension(o.height, unit, true);
              records.push({
                title: `REUSABLE OFFCUT #${idx + 1}`,
                group: 'OFFCUT STOCK',
                material: sheet.materialName,
                cutLengthStr: ow,
                cutWidthStr: oh,
                cutSize: `${ow} x ${oh}`,
                finishedSize: `${ow} x ${oh}`,
                edgL1: '',
                edgL2: '',
                edgW1: '',
                edgW2: '',
                grain: 'none',
                notes: `Offcut ${sheet.materialName}`,
                rawNotes: `Offcut ${sheet.materialName}`,
                symbol: idx + 1,
                sheetIndex: sIdx,
                sheetTotalForMaterial: sTot,
                panelIndexInMaterial: idx + 1,
                panelTotalInMaterial: 1,
                isOffcut: true,
              });
            });
        }
      }
    });
    return records;
  };

  const renderLabelsHtml = (tplName: string): string => {
    const tpl = LABEL_TEMPLATES.find((t) => t.name === tplName) || LABEL_TEMPLATES[4];
    const records = buildLabelRecords();
    if (records.length === 0) {
      return `<div class="report-section"><p>No panels placed to generate labels.</p></div>`;
    }

    const dateReqStr = jobDetails.dateRequired
      ? new Date(jobDetails.dateRequired).toLocaleDateString()
      : new Date().toLocaleDateString();

    const totalPartsCount = records.length;
    const jobHeadingShort = (company.companyName || jobRef || jobCode || 'MaxCut').trim();
    const jobRefCombined =
      odooConnected && jobRef
        ? jobRef
        : `${jobCode}${jobRef && jobRef !== jobCode ? ` - ${jobRef}` : ''}`;

    const renderCard = (rec: (typeof records)[number], partIdx: number) => {
      const topTxt = rec.edgL1 ? `${rec.cutLengthStr} - ${rec.edgL1}` : rec.cutLengthStr;
      const botTxt = rec.edgL2 ? `${rec.cutLengthStr} - ${rec.edgL2}` : rec.cutLengthStr;
      const leftTxt = rec.edgW1 ? `${rec.cutWidthStr} - ${rec.edgW1}` : rec.cutWidthStr;
      const rightTxt = rec.edgW2 ? `${rec.cutWidthStr} - ${rec.edgW2}` : rec.cutWidthStr;
      const titleWithNotes = rec.rawNotes
        ? rec.title
          ? `${rec.title} - ${rec.rawNotes}`
          : rec.rawNotes
        : rec.title;
      const eL1 = rec.edgL1 || '0';
      const eL2 = rec.edgL2 || '0';
      const eW1 = rec.edgW1 || '0';
      const eW2 = rec.edgW2 || '0';

      // 1. 100 mm x 50 mm : Simplified
      if (tpl.variant === '100x50_simplified') {
        return `
          <div style="width:100mm;height:50mm;box-sizing:border-box;padding:2.2mm 4mm;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">
            <div style="text-align:center;font-size:13pt;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobHeadingShort)}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;font-size:10.5pt;font-weight:700;">
              <div>Length : ${esc(rec.cutLengthStr)}</div>
              <div style="padding-left:4mm;">Width : ${esc(rec.cutWidthStr)}</div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;font-size:8.5pt;">
              <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Edge L1 : ${esc(rec.edgL1)}</div>
              <div style="padding-left:2mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Edge W1 : ${esc(rec.edgW1)}</div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;font-size:8.5pt;">
              <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Edge L2 : ${esc(rec.edgL2)}</div>
              <div style="padding-left:2mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Edge W2 : ${esc(rec.edgW2)}</div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:8.5pt;">
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:54mm;">Job Name : ${esc(jobDetails.jobReference || jobCode)}</span>
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:36mm;text-align:right;">Notes : ${esc(rec.rawNotes)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:8.5pt;">
              <span>Customer : ${esc(jobDetails.customerName || '')}</span>
              <span>${esc(dateReqStr)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:flex-start;font-size:8pt;">
              <span>Generated Using MaxCut www.maxcutsoftware.com</span>
              <div style="text-align:right;line-height:1.25;">
                <div>Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</div>
                <div>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</div>
              </div>
            </div>
          </div>
        `;
      }

      // 2. 60 mm x 40 mm : Layout 1
      if (tpl.variant === '60x40_layout1') {
        return `
          <div style="width:60mm;height:40mm;box-sizing:border-box;padding:1.8mm 2mm;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;display:flex;flex-direction:column;justify-content:space-between;font-size:7.6pt;line-height:1.15;overflow:hidden;">
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${titleWithNotes ? esc(titleWithNotes) : '&nbsp;'}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.material)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(`${eL1} - ${eL2} - ${eW1} - ${eW2}`)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobRefCombined)}</div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobDetails.customerName || '')}</span>
              <span style="white-space:nowrap;flex-shrink:0;">${esc(rec.cutSize)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span>${esc(dateReqStr)}</span>
              <span>Part ${partIdx + 1} of ${totalPartsCount}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1mm;">
              <div style="font-size:7pt;line-height:1.15;">Generated Using MaxCut<br/>www.maxcutsoftware.com</div>
              <div style="text-align:right;line-height:1.25;">
                <div>Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</div>
                <div>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</div>
                <div>${rec.symbol}</div>
              </div>
            </div>
          </div>
        `;
      }

      // 3. 60 mm x 40 mm : Layout 2
      if (tpl.variant === '60x40_layout2') {
        return `
          <div style="width:60mm;height:40mm;box-sizing:border-box;padding:1.8mm 2mm;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;display:flex;flex-direction:column;justify-content:space-between;font-size:7.6pt;line-height:1.15;overflow:hidden;">
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Reference - ${esc(jobDetails.jobReference || jobCode)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Client Name - ${esc(jobDetails.customerName || '')}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Panel - ${esc(rec.title)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.material)}</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">L : ${esc(rec.cutLengthStr)} (${esc(eL1)} - ${esc(eL2)})</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">W : ${esc(rec.cutWidthStr)} (${esc(eW1)} - ${esc(eW2)})</div>
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1mm;">
              <div style="font-size:7pt;line-height:1.15;">Generated Using MaxCut<br/>www.maxcutsoftware.com</div>
              <div style="text-align:right;line-height:1.22;">
                <div>${esc(dateReqStr)}</div>
                <div>Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</div>
                <div>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</div>
              </div>
            </div>
          </div>
        `;
      }

      // 4. 60 mm x 40 mm : with Visual Edging
      if (tpl.variant === '60x40_visual') {
        return `
          <div style="width:60mm;height:40mm;box-sizing:border-box;position:relative;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;overflow:hidden;">
            <div style="position:absolute;top:0.5mm;left:3.8mm;right:3.8mm;height:3.2mm;display:flex;align-items:center;justify-content:center;font-size:6.5pt;line-height:1;overflow:hidden;">
              <span style="display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(topTxt)}</span>
            </div>
            <div style="position:absolute;bottom:0.5mm;left:3.8mm;right:3.8mm;height:3.2mm;display:flex;align-items:center;justify-content:center;font-size:6.5pt;line-height:1;overflow:hidden;transform:rotate(180deg);">
              <span style="display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(botTxt)}</span>
            </div>
            <div style="position:absolute;left:0.5mm;top:3.8mm;bottom:3.8mm;width:3.2mm;display:flex;align-items:center;justify-content:center;overflow:hidden;"><span style="writing-mode:vertical-rl;transform:rotate(180deg);max-height:100%;font-size:6.5pt;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(leftTxt)}</span></div>
            <div style="position:absolute;right:0.5mm;top:3.8mm;bottom:3.8mm;width:3.2mm;display:flex;align-items:center;justify-content:center;overflow:hidden;"><span style="writing-mode:vertical-rl;max-height:100%;font-size:6.5pt;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rightTxt)}</span></div>
            <div style="position:absolute;top:3.8mm;bottom:3.8mm;left:3.8mm;right:3.8mm;box-sizing:border-box;padding:1.1mm 1.3mm;${rec.edgL1 ? 'border-top:1.5px solid #000;' : ''}${rec.edgL2 ? 'border-bottom:1.5px solid #000;' : ''}${rec.edgW1 ? 'border-left:1.5px solid #000;' : ''}${rec.edgW2 ? 'border-right:1.5px solid #000;' : ''}display:flex;flex-direction:column;justify-content:space-between;font-size:6.2pt;line-height:1.14;overflow:hidden;">
              <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${titleWithNotes ? esc(titleWithNotes) : '&nbsp;'}</div>
              <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.material)}</div>
              <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobRefCombined)}</div>
              <div style="display:flex;justify-content:space-between;gap:1mm;">
                <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobDetails.customerName || '')}</span>
                <span style="white-space:nowrap;flex-shrink:0;">${esc(rec.cutSize)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:1mm;">
                <span>${esc(dateReqStr)}</span>
                <span>Part ${partIdx + 1} of ${totalPartsCount}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1mm;">
                <div style="font-size:5.6pt;line-height:1.1;">Generated Using MaxCut<br/>www.maxcutsoftware.com</div>
                <div style="text-align:right;line-height:1.15;">
                  <div>Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</div>
                  <div>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</div>
                  <div>${rec.symbol}</div>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      // 5. 70 mm x 25.4 mm : A4 Page , 33 Labels
      if (tpl.variant === 'a4_33') {
        return `
          <div style="width:70mm;height:25.4mm;box-sizing:border-box;padding:1.5mm 2.5mm;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;display:flex;align-items:center;justify-content:space-between;gap:2mm;overflow:hidden;">
            <div style="flex:1;min-width:0;text-align:center;font-size:8pt;line-height:1.2;word-break:break-word;">${esc(rec.title)}</div>
            <div style="width:18mm;flex-shrink:0;text-align:center;font-size:8pt;line-height:1.6;">
              <div>${esc(rec.cutLengthStr)}</div>
              <div>${esc(rec.cutWidthStr)}</div>
            </div>
          </div>
        `;
      }

      // 6. 66.7 mm x 25.4 mm : Letter , 30 Labels Avery 5160
      if (tpl.variant === 'letter_30') {
        return `
          <div style="width:66.7mm;height:25.4mm;box-sizing:border-box;padding:1.2mm 1.8mm;background:#fff;page-break-inside:avoid;font-family:Arial,sans-serif;color:#000;display:flex;flex-direction:column;justify-content:space-between;font-size:6.2pt;line-height:1.15;overflow:hidden;">
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${titleWithNotes ? esc(titleWithNotes) : '&nbsp;'}</div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobRefCombined)}</span>
              <span style="flex-shrink:0;">${rec.symbol}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.material)}</span>
              <span style="white-space:nowrap;flex-shrink:0;">${esc(rec.cutSize)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobDetails.customerName || '')}</span>
              <span style="white-space:nowrap;flex-shrink:0;">Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:1mm;">
              <span>${esc(dateReqStr)}</span>
              <span>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</span>
            </div>
          </div>
        `;
      }

      // 7. Visual Edging Grid Labels (63.5x38 A4 21, 70x37 A4 24 Expanded / Visual, 71.44x38.1 Letter 21)
      const sizeStr =
        tpl.expandedSizes && rec.cutSize !== rec.finishedSize
          ? `${rec.cutSize} (${rec.finishedSize})`
          : rec.cutSize;
      const isExactA421 = tpl.variant === 'a4_21_visual';
      const insetX = isExactA421 ? '6.7mm' : '3.8mm';
      const insetY = isExactA421 ? '6.0mm' : '3.8mm';
      const outerFontPt = isExactA421 ? '7.2pt' : '6.3pt';
      const innerFontPt = isExactA421 ? '7pt' : '6.1pt';
      const innerPad = isExactA421 ? '1.1mm 1.85mm' : '1.2mm 1.5mm';
      const outerSideOffset = isExactA421 ? '2.4mm' : '0mm';
      const outerSideW = isExactA421 ? '3.8mm' : '3.2mm';
      const outerVertOffset = isExactA421 ? '1.6mm' : '0mm';
      const outerSideInsetY = isExactA421 ? '2.5mm' : '0mm';
      const outerVertH = isExactA421 ? '3.8mm' : '3.2mm';
      const fontFamily = isExactA421
        ? "'Arial Unicode MS',Arial,sans-serif"
        : 'Arial,sans-serif';
      const borderWidth = isExactA421 ? '1.5pt' : '1.5px';
      const cellIndexOnPage = partIdx % (tpl.cols * tpl.rows);
      const cellRow = Math.floor(cellIndexOnPage / tpl.cols);
      const cellCol = cellIndexOnPage % tpl.cols;
      const cellDxMm = isExactA421 ? (a421Offsets.cols[cellCol] ?? 0) : 0;
      const cellDyMm = isExactA421 ? (a421Offsets.rows[cellRow] ?? 0) : 0;
      const cellTransformStyle =
        cellDxMm !== 0 || cellDyMm !== 0
          ? `transform:translate(${cellDxMm}mm, ${cellDyMm}mm);`
          : '';
      return `
        <div style="width:${tpl.widthMm}mm;height:${tpl.heightMm}mm;box-sizing:border-box;position:relative;background:#fff;page-break-inside:avoid;font-family:${fontFamily};color:#000;overflow:hidden;${cellTransformStyle}">
          <div style="position:absolute;top:${outerVertOffset};left:${insetX};right:${insetX};height:${outerVertH};display:flex;align-items:flex-end;justify-content:center;font-size:${outerFontPt};line-height:1;overflow:hidden;">
            <span style="display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(topTxt)}</span>
          </div>
          <div style="position:absolute;bottom:${outerVertOffset};left:${insetX};right:${insetX};height:${outerVertH};display:flex;align-items:flex-end;justify-content:center;font-size:${outerFontPt};line-height:1;overflow:hidden;transform:rotate(180deg);">
            <span style="display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(botTxt)}</span>
          </div>
          <div style="position:absolute;left:${outerSideOffset};top:${outerSideInsetY};bottom:${outerSideInsetY};width:${outerSideW};display:flex;align-items:center;justify-content:center;overflow:hidden;">
            <span style="writing-mode:vertical-rl;transform:rotate(180deg);max-height:100%;font-size:${outerFontPt};line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(leftTxt)}</span>
          </div>
          <div style="position:absolute;right:${outerSideOffset};top:${outerSideInsetY};bottom:${outerSideInsetY};width:${outerSideW};display:flex;align-items:center;justify-content:center;overflow:hidden;">
            <span style="writing-mode:vertical-rl;max-height:100%;font-size:${outerFontPt};line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rightTxt)}</span>
          </div>
          <div style="position:absolute;top:${insetY};bottom:${insetY};left:${insetX};right:${insetX};box-sizing:border-box;padding:${innerPad};${rec.edgL1 ? `border-top:${borderWidth} solid #000;` : ''}${rec.edgL2 ? `border-bottom:${borderWidth} solid #000;` : ''}${rec.edgW1 ? `border-left:${borderWidth} solid #000;` : ''}${rec.edgW2 ? `border-right:${borderWidth} solid #000;` : ''}display:flex;flex-direction:column;justify-content:space-between;font-size:${innerFontPt};line-height:1.25;overflow:hidden;">
            <div style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${titleWithNotes ? esc(titleWithNotes) : '&nbsp;'}</div>
            <div style="display:flex;justify-content:space-between;gap:1mm;min-width:0;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobRefCombined)}</span>
              ${tpl.qrNote ? `<span style="flex-shrink:0;">${rec.symbol}</span>` : ''}
            </div>
            <div style="display:flex;justify-content:space-between;gap:1mm;min-width:0;">
              <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rec.material)}</span>
              <span style="white-space:nowrap;flex-shrink:0;">${esc(sizeStr)}</span>
            </div>
            ${
              tpl.qrNote
                ? `<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:1mm;min-width:0;">
                    <div style="line-height:1.3;min-width:0;flex:1;">
                      <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobDetails.customerName || '')}</div>
                      <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(dateReqStr)}</div>
                    </div>
                    <div style="flex-shrink:0;display:flex;align-items:center;">${generateQrMatrixSvg(rec.notes, 24)}</div>
                    <div style="text-align:right;line-height:1.3;flex-shrink:0;white-space:nowrap;">
                      <div>Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</div>
                      <div>Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</div>
                    </div>
                  </div>`
                : `<div style="display:flex;justify-content:space-between;gap:1mm;min-width:0;">
                    <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(jobDetails.customerName || '')}</span>
                    <span style="white-space:nowrap;flex-shrink:0;">Sheet ${rec.sheetIndex} of ${rec.sheetTotalForMaterial}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;gap:1mm;min-width:0;">
                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;">${esc(dateReqStr)}</span>
                    <span style="flex-shrink:0;white-space:nowrap;">${rec.symbol}</span>
                    <span style="flex-shrink:0;white-space:nowrap;">Panel ${rec.panelIndexInMaterial} of ${rec.panelTotalInMaterial}</span>
                  </div>`
            }
          </div>
        </div>
      `;
    };

    if (tpl.pageType === 'roll') {
      return records
        .map((r, idx) => `<div class="print-page-break" style="width:${tpl.widthMm}mm;height:${tpl.heightMm}mm;margin:0 auto;background:#fff;">${renderCard(r, idx)}</div>`)
        .join('');
    }

    const perPage = tpl.cols * tpl.rows;
    const totalPages = Math.ceil(records.length / perPage);
    const isExactA421 = tpl.variant === 'a4_21_visual';
    // Exact standard A4 21-up peel-off sticker sheet (Avery L7160 / 63.5mm x 38.1mm, 3x7):
    // Left/Right: 7.25mm + 3*63.5mm + 2*2.5mm + 7.25mm = 210.00mm
    // Top/Bottom: 15.15mm + 7*38.1mm + 0mm + 15.15mm = 297.00mm
    const pageW = tpl.pageType === 'letter' ? '215.9mm' : '210mm';
    const pageH = tpl.pageType === 'letter' ? '279mm' : isExactA421 ? '297mm' : '296mm';
    const pagePad = isExactA421 ? '15.15mm 7.25mm' : '9mm 7.5mm 6mm';
    const gridGap = isExactA421 ? '0mm 2.5mm' : '2mm 2.25mm';
    const pages: string[] = [];
    for (let i = 0; i < records.length; i += perPage) {
      const pageNum = Math.floor(i / perPage) + 1;
      const slice = records.slice(i, i + perPage);
      pages.push(`
        <div class="print-page-break" style="width:${pageW};height:${pageH};max-height:${pageH};overflow:hidden;padding:${pagePad};box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;background:#fff;margin:0 auto;">
          <div style="display:grid;grid-template-columns:repeat(${tpl.cols}, ${tpl.widthMm}mm);gap:${gridGap};justify-content:center;">
            ${slice.map((r, idx) => renderCard(r, i + idx)).join('')}
          </div>
          ${isExactA421 ? '' : `<div style="text-align:right;font-size:8.5pt;font-family:Arial,sans-serif;color:#222;">Page ${pageNum} of ${totalPages}</div>`}
        </div>
      `);
    }
    return pages.join('');
  };

  const buildCombinedDocumentHtml = (): string => {
    const sections: string[] = [];
    if (activeTab === 'batch') {
      const list = mode === 'labels' ? LABEL_TEMPLATES.map((t) => t.name) : [...REPORT_TEMPLATES];
      list.forEach((name) => {
        const copies = batchCopies[name] || 0;
        for (let c = 0; c < copies; c++) {
          sections.push(mode === 'labels' ? renderLabelsHtml(name) : renderSingleReportBody(name));
        }
      });
      if (sections.length === 0) {
        const fallback = mode === 'labels' ? selectedLabel : selectedReport;
        sections.push(mode === 'labels' ? renderLabelsHtml(fallback) : renderSingleReportBody(fallback));
      }
    } else {
      sections.push(
        mode === 'labels' ? renderLabelsHtml(selectedLabel) : renderSingleReportBody(selectedReport)
      );
    }

    const docBaseName = (
      mode === 'labels'
        ? selectedLabel
        : activeTab === 'batch'
          ? 'Batch Reports'
          : selectedReport
    ).replace(/[:\\/*?"<>|]/g, ' ');
    const docUuid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}-4000-8000-${Math.random().toString(16).slice(2, 14)}`;
    const docTitle = `${docBaseName}${docUuid}`;

    const landscapeReports = new Set([
      'Job Resources Summary',
      'Cutting List',
      'Cutting List (Expanded vs Final Sizes)',
      'Cutting List With Barcode (MaxCut Business Edition)',
      'Cutting List With Holes and Grooving',
      'Edging Item List',
      'Hardware Item List',
      'Input Item Group List',
      'Input Item List',
      'Labor Item List',
      'Labour Item List',
      'Panel Input Item List',
    ]);

    let defaultPageSize = 'A4 portrait';
    if (mode === 'labels') {
      const tpl = LABEL_TEMPLATES.find((t) => t.name === selectedLabel) || LABEL_TEMPLATES[4];
      if (tpl.pageType === 'letter') defaultPageSize = 'letter portrait';
      else if (tpl.pageType === 'roll') defaultPageSize = `${tpl.widthMm}mm ${tpl.heightMm}mm`;
      else defaultPageSize = 'A4 portrait';
    } else if (activeTab === 'single' && landscapeReports.has(selectedReport)) {
      defaultPageSize = 'A4 landscape';
    }

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(docTitle)}</title>
<style>
  @page { size: ${defaultPageSize}; margin: 0mm; }
  @page mc-landscape { size: A4 landscape; margin: 0mm; }
  @page mc-portrait { size: A4 portrait; margin: 0mm; }
  body { font-family: "Segoe UI", Tahoma, sans-serif; color: #111; margin: 0; padding: 0; background: #fff; font-size: 11px; }
  .mc-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .mc-table th, .mc-table td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
  .mc-table th { background: #f1f5f9; font-weight: 700; }
  .report-section { margin-bottom: 18px; }
  .mc-layout-page { break-inside: avoid; page-break-inside: avoid; }
  .mc-layout-diagram > svg { height: 100% !important; max-height: 100%; min-height: 0; }
  .mc-layout-page > div:last-child { flex-shrink: 0; }
  .print-page-break { page-break-after: always; break-after: page; }
  .print-page-break:last-child { page-break-after: auto; break-after: auto; }
  @media print { body { padding: 0; } .report-section { margin-bottom: 0; } }
</style>
</head>
<body>${sections.join('')}</body>
</html>`;
  };

  const isJobLayoutOrLabelsPrint = (): boolean => {
    if (mode === 'labels') return true;
    if (activeTab === 'single') {
      return /layout/i.test(selectedReport);
    }
    return Object.entries(batchCopies).some(([name, count]) => count > 0 && /layout/i.test(name));
  };

  const executePrintNow = async (savePdf = false) => {
    if (isDesktopHost()) {
      const reportName = activeTab === 'batch' ? `Batch ${mode === 'labels' ? 'Labels' : 'Reports'}`
        : mode === 'labels' ? selectedLabel : selectedReport;
      const fileName = `${rawJobCode.slice(0, 80)} - ${reportName.slice(0, 70)}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
      flushSync(() => {
        setOutputBusy(true);
        setReportOutput({ text: savePdf ? `Saving ${reportName} PDF...` : `Preparing ${reportName} for printing...` });
        onClose();
      });
      // Let the browser paint the closing modal & status toast before building large SVG/HTML
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      try {
        const result = await desktopOutputReport(buildCombinedDocumentHtml(), `MaxCut - ${fileName}.pdf`, savePdf);
        if (!result.ok) setReportOutput({ text: result.error || 'The PDF could not be generated.', error: true });
        else if (savePdf) setReportOutput({ text: `Saved ${result.fileName || 'PDF'} to Downloads.` });
        else setReportOutput(undefined);
      } catch (error) {
        setReportOutput({ text: error instanceof Error ? error.message : 'Report output failed.', error: true });
      } finally {
        setOutputBusy(false);
      }
      return;
    }
    const html = previewOpen ? previewHtml : buildCombinedDocumentHtml();
    const w = window.open('', '_blank', 'width=1024,height=780');
    if (!w) {
      alert('Pop-up blocked. Please allow pop-ups to print or use Preview.');
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => {
      w.focus();
      w.print();
    }, 250);
  };

  const handlePrintNow = async (savePdf = false) => {
    if (outputBusy) return;
    const odooCfg = settings.odooAddon;
    const linkedOrder = jobDetails.odooLink;
    if (
      !savePdf &&
      isJobLayoutOrLabelsPrint() &&
      odooCfg?.enabled &&
      odooCfg.serverUrl?.trim() &&
      odooCfg.apiKey?.trim() &&
      linkedOrder
    ) {
      // Instant 0ms path: if prefetched/cached result is already ready, show popup immediately
      const cachedGuard = getCachedOdooPrintGuard(odooCfg, linkedOrder);
      if (cachedGuard) {
        if (!cachedGuard.isConfirmed) {
          setPrintGuardPopup({
            kind: 'unconfirmed',
            orderName: cachedGuard.orderName,
            orderState: cachedGuard.orderState,
            savePdf,
          });
          return;
        }
        if (!cachedGuard.hasPurchaseOrder) {
          setPrintGuardPopup({
            kind: 'no_po',
            orderName: cachedGuard.orderName,
            orderState: cachedGuard.orderState,
            savePdf,
          });
          return;
        }
        await executePrintNow(savePdf);
        return;
      }

      setOutputBusy(true);
      try {
        const guard = await checkOdooOrderPrintGuard(odooCfg, linkedOrder);
        if (!guard.isConfirmed) {
          setPrintGuardPopup({
            kind: 'unconfirmed',
            orderName: guard.orderName,
            orderState: guard.orderState,
            savePdf,
          });
          return;
        }
        if (!guard.hasPurchaseOrder) {
          setPrintGuardPopup({
            kind: 'no_po',
            orderName: guard.orderName,
            orderState: guard.orderState,
            savePdf,
          });
          return;
        }
      } catch {
        // Offline fallback: still enforce cached order state if unconfirmed
        const cachedState = linkedOrder.orderState || 'draft';
        if (cachedState !== 'sale' && cachedState !== 'done') {
          setPrintGuardPopup({
            kind: 'unconfirmed',
            orderName: linkedOrder.orderName,
            orderState: cachedState,
            savePdf,
          });
          return;
        }
      } finally {
        setOutputBusy(false);
      }
    }
    await executePrintNow(savePdf);
  };

  const handleSaveBatchSeries = () => {
    const payload = { format: 'MCBRS', mode, copies: batchCopies };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MaxCut_BatchSeries_${mode}.mcbrs`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadBatchSeries = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (parsed && parsed.copies) setBatchCopies(parsed.copies);
      } catch {
        alert('Invalid .mcbrs Batch Report Series file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activeList = mode === 'labels' ? LABEL_TEMPLATES.map((t) => t.name) : [...REPORT_TEMPLATES];
  const currentSelected = mode === 'labels' ? selectedLabel : selectedReport;
  const totalBatchCopies = Object.values(batchCopies).reduce((s, n) => s + (n || 0), 0);
  const reports = mode === 'reports';
  const desktop = isDesktopHost();
  const buttonBase = 'inline-flex min-h-[36px] items-center justify-center gap-2 rounded-[2px] border border-[#969696] bg-linear-to-b from-[#f9f9f9] to-[#dddddd] px-3.5 text-[17px]! text-[#202020] shadow-[inset_0_1px_0_#fff] enabled:cursor-pointer enabled:hover:border-[#627974] enabled:hover:from-[#f6faf9] enabled:hover:to-[#e0ede9] enabled:active:from-[#d9e5e1] enabled:active:to-[#edf4f2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#32685b] disabled:opacity-50';
  const actionButton = `${buttonBase} min-w-[112px]`;
  const tabButton = 'min-h-[40px] w-full min-w-0 cursor-pointer rounded-t-[2px] border border-b-0 px-3 text-[18px]! focus-visible:outline-2 focus-visible:outline-[#32685b]';
  const activeTabStyle = 'border-[#8b8b8b] bg-[#f4f4f4] font-medium text-[#202020]';
  const inactiveTabStyle = 'border-[#adadad] bg-linear-to-b from-[#ededed] to-[#d8d8d8] text-[#333333] hover:from-[#f8f8f8] hover:to-[#e8e8e8]';

  return (
    <>
    {outputNotice}
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4 select-none text-[#202020]">
      <input
        ref={mcbrsInputRef}
        type="file"
        accept=".mcbrs,.json"
        className="hidden"
        onChange={handleLoadBatchSeries}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-print-title"
        data-print-picker={mode}
        data-report-picker={reports || undefined}
        style={{
          zoom: 1 / reportDisplayScale,
          maxWidth: `calc(${100 * reportDisplayScale}vw - ${32 * reportDisplayScale}px)`,
          maxHeight: `calc(${100 * reportDisplayScale}dvh - ${32 * reportDisplayScale}px)`,
        }}
        className="flex h-[716px] w-[956px] flex-col overflow-hidden rounded-[4px] border border-[#858585] bg-[#f4f4f4] text-[17px] text-[#202020] shadow-2xl"
      >
        {/* Title Bar */}
        <div className="flex min-h-[40px] shrink-0 items-center justify-between border-b border-[#bcbcbc] bg-linear-to-b from-[#f7f7f7] to-[#e9e9e9] px-3">
          <div className="flex min-w-0 items-center gap-2.5 font-medium">
            {reports ? (
              <img src="/icons/maxcut/sml_report.png" alt="" className="size-5 shrink-0 object-contain" />
            ) : (
              <MaxCutLogo className="size-5 shrink-0" />
            )}
            <span id="report-print-title" className="truncate text-[18px]">
              {mode === 'labels'
                ? 'Print Labels & Barcodes'
                : 'Select a Report to Print'}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close print dialog"
            onClick={onClose}
            className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-[#424242] hover:bg-[#e1e1e1] hover:text-black focus-visible:outline-2 focus-visible:outline-[#32685b]"
          >
            <X className="size-[20px]" />
          </button>
        </div>

        {/* Mode Tabs: Single vs Batch */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-[#a8a8a8] bg-[#e9e9e9] px-3 pt-1.5">
          <div className="grid w-full max-w-[390px] grid-cols-2 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('single')}
              aria-pressed={activeTab === 'single'}
              className={`${tabButton} ${
                activeTab === 'single' ? activeTabStyle : inactiveTabStyle
              }`}
            >
              Single Print
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('batch')}
              aria-pressed={activeTab === 'batch'}
              className={`${tabButton} ${
                activeTab === 'batch' ? activeTabStyle : inactiveTabStyle
              }`}
            >
              Batch Print{!reports || totalBatchCopies > 0 ? ` (${totalBatchCopies})` : ''}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 py-1 text-[16px] empty:hidden">
            {mode === 'labels' ? (
              <>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-[18px] shrink-0 accent-[#32685b]"
                    checked={includeOffcutLabels}
                    onChange={(e) => setIncludeOffcutLabels(e.target.checked)}
                  />
                  <span>Include Reusable Offcut Labels</span>
                </label>
                {!desktop && <button
                  type="button"
                  onClick={() => {
                    const recs = buildLabelRecords().map((r, i) => ({
                      '#': i + 1,
                      JobCode: jobCode,
                      Panel: r.title,
                      Group: r.group,
                      Material: r.material,
                      CutSize: r.cutSize,
                      FinishedSize: r.finishedSize,
                      EdgL1: r.edgL1,
                      EdgL2: r.edgL2,
                      EdgW1: r.edgW1,
                      EdgW2: r.edgW2,
                      Notes: r.notes,
                    }));
                    exportLabelsToXlsx(recs, jobCode);
                  }}
                  className={buttonBase}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803d]" /> Export Labels (.xlsx)
                </button>}
              </>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 border-b border-[#c2c2c2] bg-linear-to-b from-[#e9e9e9] to-[#dadada] px-5 py-3">
          <h2 className="text-[clamp(24px,4vw,32px)] font-medium leading-tight text-[#202020]">
            {activeTab === 'single' ? 'Single' : 'Batch'} {reports ? 'Report' : 'Label'} Print
          </h2>
        </div>

        {/* Template List */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#f4f4f4] px-4 pb-3 pt-3">
          {activeTab === 'single' && (
            <div className="mb-3 flex min-h-7 shrink-0 flex-wrap items-center justify-between gap-2 text-[17px]">
              <p>{reports ? 'Select the report you want to print' : 'Select a label template'}</p>
              {reports && <label className="flex cursor-pointer items-center gap-2 text-[16px] text-[#424242]">
                <input
                  type="checkbox"
                  className="size-[18px] shrink-0 accent-[#32685b]"
                  checked={showCostOnReports}
                  onChange={(event) => setShowCostOnReports(event.target.checked)}
                />
                Include cost &amp; profit
              </label>}
            </div>
          )}
          {activeTab === 'batch' && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[16px]">
              <span className="text-[#424242]">Set the number of copies for each item.</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveBatchSeries}
                  className={buttonBase}
                >
                  <Save className="size-4" /> Save .mcbrs
                </button>
                <button
                  type="button"
                  onClick={() => mcbrsInputRef.current?.click()}
                  className={buttonBase}
                >
                  <FolderOpen className="size-4" /> Load .mcbrs
                </button>
                <button
                  type="button"
                  onClick={() => setBatchCopies({})}
                  className={buttonBase}
                >
                  Reset Counts
                </button>
              </div>
            </div>
          )}

          <div
            ref={reportListRef}
            data-print-list
            data-report-list={reports || undefined}
            style={activeTab === 'single' ? { paddingBottom: reportListPadding } : undefined}
            className={`min-h-0 flex-1 overflow-y-auto rounded-[2px] border border-[#a0a0a0] bg-white ${activeTab === 'single' ? 'snap-y snap-mandatory' : ''}`}
          >
            {activeList.map((name) => {
              const isSelected = currentSelected === name;
              const copies = batchCopies[name] || 0;
              return (
                <div
                  key={name}
                  onClick={() => {
                    if (mode === 'labels') setSelectedLabel(name);
                    else setSelectedReport(name);
                  }}
                  onDoubleClick={() => {
                    if (!desktop && activeTab === 'single') {
                      if (mode === 'labels') setSelectedLabel(name);
                      else setSelectedReport(name);
                      setPreviewHtml(buildCombinedDocumentHtml());
                      setPreviewOpen(true);
                    }
                  }}
                  className={`flex cursor-pointer items-center justify-between border-l-[3px] pl-2.5 pr-3 text-[18px] leading-tight ${activeTab === 'single' ? 'h-[30px] snap-start' : 'min-h-[40px] py-1'} ${
                    isSelected && activeTab === 'single'
                      ? 'border-[#32685b] bg-[#dcebe6] font-medium text-[#1d3a33]'
                      : 'border-transparent hover:bg-[#eeeeee]'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  {activeTab === 'batch' && (
                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <span className="text-[16px] text-[#424242]">Copies</span>
                      <input
                        type="number"
                        aria-label={`Copies of ${name}`}
                        min={0}
                        max={99}
                        value={copies}
                        onChange={(e) =>
                          setBatchCopies((prev) => ({
                            ...prev,
                            [name]: Math.max(0, Math.min(99, parseInt(e.target.value, 10) || 0)),
                          }))
                        }
                        className="h-[32px] w-[64px] rounded-[2px] border border-[#a0a0a0] bg-white px-2 text-right text-[16px]!"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Independent Per-Column & Per-Row A4 21-Up Label Alignment Controls */}
        {mode === 'labels' && labelOffsetsOpen && (
          <div className="shrink-0 border-t border-[#c2c2c2] bg-[#f8f8f8] px-4 py-2.5 text-[14px] text-[#222] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#111]">
                A4 21-Label Alignment Offsets (mm) — Independent Columns &amp; Rows
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateA421Offsets(() => DEFAULT_A4_21_OFFSETS)}
                  className="h-[28px] px-2.5 rounded-[2px] border border-[#9c9c9c] bg-white hover:bg-[#e5f1fb] text-[13px] cursor-pointer"
                >
                  Calibrated Default
                </button>
                <button
                  type="button"
                  onClick={() => updateA421Offsets(() => ZERO_A4_21_OFFSETS)}
                  className="h-[28px] px-2.5 rounded-[2px] border border-[#9c9c9c] bg-white hover:bg-[#e5f1fb] text-[13px] cursor-pointer"
                >
                  Zero All
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-[130px] font-medium text-[#444]">Columns X (−L/+R):</span>
              {a421Offsets.cols.map((val, cIdx) => (
                <label key={`col-${cIdx}`} className="flex items-center gap-1.5">
                  <span className="text-[13px] text-[#333]">Col {cIdx + 1}</span>
                  <input
                    type="number"
                    step={0.5}
                    value={val}
                    onChange={(e) => {
                      const num = parseFloat(e.target.value);
                      updateA421Offsets((prev) => {
                        const cols: [number, number, number] = [...prev.cols] as [number, number, number];
                        cols[cIdx] = Number.isFinite(num) ? num : 0;
                        return { ...prev, cols };
                      });
                    }}
                    className="h-[28px] w-[66px] rounded-[2px] border border-[#9a9a9a] bg-white px-1.5 text-right text-[14px]"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="w-[130px] font-medium text-[#444]">Rows Y (−U/+D):</span>
              {a421Offsets.rows.map((val, rIdx) => (
                <label key={`row-${rIdx}`} className="flex items-center gap-1">
                  <span className="text-[13px] text-[#333]">R{rIdx + 1}</span>
                  <input
                    type="number"
                    step={0.5}
                    value={val}
                    onChange={(e) => {
                      const num = parseFloat(e.target.value);
                      updateA421Offsets((prev) => {
                        const rows = [...prev.rows] as A421LabelOffsets['rows'];
                        rows[rIdx] = Number.isFinite(num) ? num : 0;
                        return { ...prev, rows };
                      });
                    }}
                    className="h-[28px] w-[58px] rounded-[2px] border border-[#9a9a9a] bg-white px-1.5 text-right text-[14px]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#c2c2c2] bg-[#ededed] px-3 py-2.5">
          <div className="flex items-center gap-2">
            {reports && !desktop && (
              <span
                title="Keyboard Shortcuts: Double-click to preview, Esc to close"
                className="h-[28px] px-2 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] flex items-center justify-center rounded-[1px]"
              >
                <svg viewBox="0 0 18 12" className="w-[18px] h-[12px]">
                  <rect x="0.5" y="0.5" width="17" height="11" rx="1" fill="#3a3a3a" stroke="#1f1f1f" strokeWidth="1" />
                  <rect x="2" y="2" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="5" y="2" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="8" y="2" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="11" y="2" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="14" y="2" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="2" y="5" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="5" y="5" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="8" y="5" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="11" y="5" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="14" y="5" width="2" height="1.8" fill="#e8e8e8" />
                  <rect x="2" y="8" width="2.5" height="1.8" fill="#e8e8e8" />
                  <rect x="5.5" y="8" width="7" height="1.8" fill="#e8e8e8" />
                  <rect x="13.5" y="8" width="2.5" height="1.8" fill="#e8e8e8" />
                </svg>
              </span>
            )}
            <button
              type="button"
              onClick={() => onOpenPrintSettings?.()}
              className={actionButton}
            >
              {reports || desktop ? 'Settings' : 'Company Logo & Print Settings...'}
            </button>
            {mode === 'labels' && (
              <button
                type="button"
                onClick={() => setLabelOffsetsOpen((v) => !v)}
                aria-pressed={labelOffsetsOpen}
                className={`${actionButton} ${labelOffsetsOpen ? 'border-[#32685b] bg-[#e5f1fb]' : ''}`}
              >
                Align Grid
              </button>
            )}
          </div>

          <div data-report-output-buttons className="flex flex-wrap items-center gap-2">
            {desktop ? (
              <button type="button" onClick={() => void handlePrintNow(true)} disabled={outputBusy} className={actionButton}>
                Save PDF
              </button>
            ) : <button
              type="button"
              onClick={() => {
                setPreviewHtml(buildCombinedDocumentHtml());
                setPreviewOpen(true);
              }}
              className={actionButton}
            >
              Print Preview
            </button>}
            <button
              type="button"
              onClick={() => void handlePrintNow()}
              disabled={outputBusy}
              className={`${actionButton} outline-1 outline-offset-[-3px] outline-[#6b7e76]`}
            >
              <Printer className="size-[18px]" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className={actionButton}
            >
              {reports || desktop ? 'Cancel' : 'Close'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Print Preview Modal */}
      {!desktop && previewOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[min(1280px,95vw)] h-[90vh] bg-[#e5e5e5] border border-[#555] shadow-2xl flex flex-col rounded-[3px] overflow-hidden">
            <div className="h-[34px] bg-white border-b border-[#ccc] px-3 flex items-center justify-between shrink-0">
              <span className="font-semibold">
                Print Preview — {activeTab === 'batch' ? `Batch Print (${totalBatchCopies} copies)` : currentSelected}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePrintNow()}
                  disabled={outputBusy}
                  className="h-[24px] px-3 bg-[#e5f1fb] border border-[#0078d7] font-semibold rounded-[2px] flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="h-[24px] px-3 bg-white border border-[#999] rounded-[2px] cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
            </div>
            <iframe
              title="MaxCut Print Preview"
              srcDoc={previewHtml}
              className="flex-1 w-full bg-white border-0"
            />
          </div>
        </div>
      )}

      {printGuardPopup && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/45 p-4 select-none font-sans">
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-[460px] max-w-[94vw] rounded-[4px] border border-[#555] bg-[#f4f4f4] shadow-2xl overflow-hidden"
          >
            <div
              className={`px-3 py-2 flex items-center justify-between text-white text-[12px] font-semibold ${
                printGuardPopup.kind === 'unconfirmed' ? 'bg-[#b91c1c]' : 'bg-[#714B67]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {printGuardPopup.kind === 'unconfirmed'
                  ? 'Order Not Confirmed'
                  : 'Confirm Board Arrival'}
              </span>
              <button
                type="button"
                onClick={() => setPrintGuardPopup(null)}
                className="hover:opacity-80 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5 text-[#111]">
              <p className="text-[14px] font-bold tracking-wide">
                {printGuardPopup.kind === 'unconfirmed'
                  ? 'PRINT ON CONFIRMED ORDERS ONLY'
                  : 'MAKE SURE BOARDS HAVE ARRIVED BEFORE PRINTING'}
              </p>
              <p className="text-[12px] text-[#333] leading-relaxed">
                {printGuardPopup.kind === 'unconfirmed'
                  ? `Linked order ${printGuardPopup.orderName} is still in "${printGuardPopup.orderState}" status in Odoo. Confirm it into a Sales Order before printing Job Layouts or Labels.`
                  : `Sales Order ${printGuardPopup.orderName} is confirmed, but no linked Purchase Order was found in Odoo. Please verify that the boards have arrived before proceeding.`}
              </p>
            </div>

            <div className="px-4 py-2.5 bg-[#e8e8e8] border-t border-[#cfcfcf] flex items-center justify-end gap-2">
              {printGuardPopup.kind === 'unconfirmed' ? (
                <button
                  type="button"
                  onClick={() => setPrintGuardPopup(null)}
                  className="h-[28px] px-4 rounded-[2px] border border-[#991b1b] bg-[#b91c1c] hover:bg-[#991b1b] text-white text-[12px] font-semibold cursor-pointer"
                >
                  OK
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPrintGuardPopup(null)}
                    className="h-[28px] px-3.5 rounded-[2px] border border-[#8c8c8c] bg-white hover:bg-[#f0f0f0] text-[#111] text-[12px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const savePdf = printGuardPopup.savePdf;
                      setPrintGuardPopup(null);
                      void executePrintNow(savePdf);
                    }}
                    className="h-[28px] px-4 rounded-[2px] border border-[#5a3952] bg-[#714B67] hover:bg-[#5f3d56] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Continue Printing
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
};
