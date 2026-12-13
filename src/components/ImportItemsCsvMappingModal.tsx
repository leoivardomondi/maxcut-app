import { ImportedMaterialReference, findExactMaterial } from '../core/importMaterialMatching';
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { FolderOpen, Save, X } from 'lucide-react';
import { MaxCutLogo } from './MaxCutLogo';
import { PanelItem } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';
import { parseDimension } from '../core/units';
import { parseXlsxFileToCsv } from '../core/excelIo';

export interface FieldMappingDef {
  id: string;
  label: string;
  defaultCol: number | null; // 1-based or null for <None>
}

/**
 * Standard MaxCut 2.9.6.7 default column positions when no header is present
 * or when "Restore Defaults" is clicked. Matches screenshot media_1792970312835_aa8a3cc6.png
 */
export const DEFAULT_COLUMN_POSITIONS: Record<string, number | null> = {
  type: null,
  name: 1,
  length: 6,
  width: 7,
  quantity: 5,
  notes: null,
  can_rotate: null,
  material: 8,
  edging_l1: 9,
  edging_l2: 10,
  edging_w1: 11,
  edging_w2: 12,
  include_edging_thickness: 13,
  note_1: null,
  note_2: 15,
  note_3: 16,
  note_4: 17,
  group: 18,
  report_tags: 14,
};

export const IMPORT_FIELDS: FieldMappingDef[] = [
  { id: 'type', label: 'Type', defaultCol: null },
  { id: 'name', label: 'Name', defaultCol: 1 },
  { id: 'length', label: 'Length', defaultCol: 6 },
  { id: 'width', label: 'Width', defaultCol: 7 },
  { id: 'quantity', label: 'Quantity', defaultCol: 5 },
  { id: 'notes', label: 'Notes', defaultCol: null },
  { id: 'can_rotate', label: 'Can Rotate', defaultCol: null },
  { id: 'material', label: 'Material', defaultCol: 8 },
  { id: 'edging_l1', label: 'Edging Length 1', defaultCol: 9 },
  { id: 'edging_l2', label: 'Edging Length 2', defaultCol: 10 },
  { id: 'edging_w1', label: 'Edging Width 1', defaultCol: 11 },
  { id: 'edging_w2', label: 'Edging Width 2', defaultCol: 12 },
  { id: 'include_edging_thickness', label: 'Include Edging Thickness', defaultCol: 13 },
  { id: 'note_1', label: 'Note 1', defaultCol: null },
  { id: 'note_2', label: 'Note 2', defaultCol: 15 },
  { id: 'note_3', label: 'Note 3', defaultCol: 16 },
  { id: 'note_4', label: 'Note 4', defaultCol: 17 },
  { id: 'group', label: 'Group', defaultCol: 18 },
  { id: 'report_tags', label: 'Report Tags', defaultCol: 14 },
];

/**
 * Normalizes a header cell: removes surrounding quotes, bracketed/parenthesized units, extra spaces
 */
export function cleanHeaderCell(raw: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim()
    .replace(/\s*\([^)]*\)\s*$/g, '') // remove trailing (mm), (in), (sqm), etc.
    .replace(/\s*\[[^\]]*\]\s*$/g, '') // remove trailing [mm], [in], etc.
    .trim()
    .toLowerCase();
}

/**
 * Field matchers in order of specificity. Specific fields (e.g. edging) are matched before generic ones.
 */
const FIELD_MATCHERS: {
  id: string;
  matches: (clean: string, rawLower: string) => boolean;
}[] = [
  // 1. Edging Length 1
  {
    id: 'edging_l1',
    matches: (c, raw) =>
      c === 'edging length 1' ||
      c === 'edging_length_1' ||
      c === 'edging length1' ||
      c === 'edging_l1' ||
      c === 'edge_l1' ||
      c === 'edge l1' ||
      c === 'edging l1' ||
      c === 'l1 edging' ||
      c === 'l1' ||
      c === 'edge 1' ||
      c === 'edge1' ||
      c === 'edging 1' ||
      c === 'top edge' ||
      c === 'edge top' ||
      c === 'edging top' ||
      c === 'length 1 edging' ||
      raw === 'edging_l1' ||
      raw === 'edge_l1',
  },
  // 2. Edging Length 2
  {
    id: 'edging_l2',
    matches: (c, raw) =>
      c === 'edging length 2' ||
      c === 'edging_length_2' ||
      c === 'edging length2' ||
      c === 'edging_l2' ||
      c === 'edge_l2' ||
      c === 'edge l2' ||
      c === 'edging l2' ||
      c === 'l2 edging' ||
      c === 'l2' ||
      c === 'edge 2' ||
      c === 'edge2' ||
      c === 'edging 2' ||
      c === 'bottom edge' ||
      c === 'edge bottom' ||
      c === 'edging bottom' ||
      c === 'length 2 edging' ||
      raw === 'edging_l2' ||
      raw === 'edge_l2',
  },
  // 3. Edging Width 1
  {
    id: 'edging_w1',
    matches: (c, raw) =>
      c === 'edging width 1' ||
      c === 'edging_width_1' ||
      c === 'edging width1' ||
      c === 'edging_w1' ||
      c === 'edge_w1' ||
      c === 'edge w1' ||
      c === 'edging w1' ||
      c === 'w1 edging' ||
      c === 'w1' ||
      c === 'edge 3' ||
      c === 'edge3' ||
      c === 'edging 3' ||
      c === 'left edge' ||
      c === 'edge left' ||
      c === 'edging left' ||
      c === 'width 1 edging' ||
      raw === 'edging_w1' ||
      raw === 'edge_w1',
  },
  // 4. Edging Width 2
  {
    id: 'edging_w2',
    matches: (c, raw) =>
      c === 'edging width 2' ||
      c === 'edging_width_2' ||
      c === 'edging width2' ||
      c === 'edging_w2' ||
      c === 'edge_w2' ||
      c === 'edge w2' ||
      c === 'edging w2' ||
      c === 'w2 edging' ||
      c === 'w2' ||
      c === 'edge 4' ||
      c === 'edge4' ||
      c === 'edging 4' ||
      c === 'right edge' ||
      c === 'edge right' ||
      c === 'edging right' ||
      c === 'width 2 edging' ||
      raw === 'edging_w2' ||
      raw === 'edge_w2',
  },
  // 5. Include Edging Thickness
  {
    id: 'include_edging_thickness',
    matches: (c) =>
      c.includes('edging thickness') ||
      c.includes('include edging') ||
      c.includes('deduct edging') ||
      c.includes('reduce for edging'),
  },
  // 6. Note 1 .. Note 4
  {
    id: 'note_1',
    matches: (c) => c === 'note 1' || c === 'note1' || c === 'custom 1' || c === 'user 1',
  },
  {
    id: 'note_2',
    matches: (c) => c === 'note 2' || c === 'note2' || c === 'custom 2' || c === 'user 2',
  },
  {
    id: 'note_3',
    matches: (c) => c === 'note 3' || c === 'note3' || c === 'custom 3' || c === 'user 3',
  },
  {
    id: 'note_4',
    matches: (c) => c === 'note 4' || c === 'note4' || c === 'custom 4' || c === 'user 4',
  },
  // 7. Report Tags
  {
    id: 'report_tags',
    matches: (c) =>
      c === 'report tags' ||
      c === 'report tag' ||
      c === 'report_tags' ||
      c === 'report_tag' ||
      c === 'reporttags' ||
      c === 'tags' ||
      c === 'tag',
  },
  // 8. Can Rotate / Grain
  {
    id: 'can_rotate',
    matches: (c) =>
      c === 'can rotate' ||
      c === 'can_rotate' ||
      c === 'canrotate' ||
      c === 'rotate' ||
      c === 'rotatable' ||
      c === 'rotation' ||
      c === 'allow rotation' ||
      c === 'grain' ||
      c === 'has grain' ||
      c === 'hasgrain' ||
      c === 'has_grain' ||
      c === 'grain direction' ||
      c === 'grain_direction',
  },
  // 9. Length (MUST exclude edging, kerf, trim, sub sizes)
  {
    id: 'length',
    matches: (c) => {
      if (
        c.includes('edging') ||
        c.includes('edge') ||
        c.includes('trim') ||
        c.includes('kerf') ||
        c.includes('sub size') ||
        c.includes('subsize') ||
        c.includes('expansion') ||
        c.includes('waste')
      ) {
        return false;
      }
      return (
        c === 'length' ||
        c === 'cut length' ||
        c === 'cut_length' ||
        c === 'cutlength' ||
        c === 'panel length' ||
        c === 'part length' ||
        c === 'finish length' ||
        c === 'finished length' ||
        c === 'len' ||
        c === 'l' ||
        c === 'height' ||
        c === 'h' ||
        c === 'länge' ||
        c === 'lange' ||
        c === 'longueur' ||
        c === 'largo'
      );
    },
  },
  // 10. Width (MUST exclude edging, kerf, trim, sub sizes)
  {
    id: 'width',
    matches: (c) => {
      if (
        c.includes('edging') ||
        c.includes('edge') ||
        c.includes('trim') ||
        c.includes('kerf') ||
        c.includes('sub size') ||
        c.includes('subsize') ||
        c.includes('expansion') ||
        c.includes('blade')
      ) {
        return false;
      }
      return (
        c === 'width' ||
        c === 'cut width' ||
        c === 'cut_width' ||
        c === 'cutwidth' ||
        c === 'panel width' ||
        c === 'part width' ||
        c === 'finish width' ||
        c === 'finished width' ||
        c === 'wid' ||
        c === 'w' ||
        c === 'breadth' ||
        c === 'depth' ||
        c === 'breite' ||
        c === 'largeur' ||
        c === 'ancho'
      );
    },
  },
  // 11. Quantity
  {
    id: 'quantity',
    matches: (c) => {
      if (
        c.includes('max') ||
        c.includes('charge') ||
        c.includes('price') ||
        c.includes('cost') ||
        c.includes('sub size') ||
        c.includes('subsize')
      ) {
        return false;
      }
      return (
        c === 'quantity' ||
        c === 'qty' ||
        c === 'qnty' ||
        c === 'count' ||
        c === 'amount' ||
        c === 'pcs' ||
        c === 'pieces' ||
        c === 'units' ||
        c === 'copies' ||
        c === 'no' ||
        c === 'no.' ||
        c === 'number' ||
        c === 'stk' ||
        c === 'stück' ||
        c === 'stueck' ||
        c === 'quantité' ||
        c === 'cantidad'
      );
    },
  },
  // 12. Material
  {
    id: 'material',
    matches: (c) => {
      if (
        c.includes('sub size') ||
        c.includes('subsize') ||
        c.includes('sub_size') ||
        c.includes('usage') ||
        c.includes('price') ||
        c.includes('cost') ||
        c.includes('trim') ||
        c.includes('kerf') ||
        c.includes('grain') ||
        c.includes('edging') ||
        c.includes('charge') ||
        c.includes('supplier') ||
        c.includes('website') ||
        c.includes('code') ||
        c.includes('thickness')
      ) {
        return false;
      }
      return (
        c === 'material' ||
        c === 'material name' ||
        c === 'sheet material' ||
        c === 'sheet_material' ||
        c === 'board' ||
        c === 'board type' ||
        c === 'board name' ||
        c === 'sheet' ||
        c === 'sheet type' ||
        c === 'sheet name' ||
        c === 'panel material' ||
        c === 'part material' ||
        c === 'mat' ||
        c === 'mat name' ||
        c === 'substrate' ||
        c === 'core' ||
        c === 'texture' ||
        c === 'color' ||
        c === 'colour' ||
        c === 'finish'
      );
    },
  },
  // 13. Name (Panel / Part Name)
  {
    id: 'name',
    matches: (c) => {
      if (
        c.includes('client') ||
        c.includes('customer') ||
        c.includes('supplier') ||
        c.includes('company') ||
        c.includes('material') ||
        c.includes('short name')
      ) {
        return false;
      }
      return (
        c === 'name' ||
        c === 'part name' ||
        c === 'part_name' ||
        c === 'item name' ||
        c === 'item_name' ||
        c === 'panel name' ||
        c === 'panel_name' ||
        c === 'piece name' ||
        c === 'description' ||
        c === 'part description' ||
        c === 'item description' ||
        c === 'part' ||
        c === 'item' ||
        c === 'panel' ||
        c === 'label' ||
        c === 'piece' ||
        c === 'bezeichnung' ||
        c === 'teilenummer'
      );
    },
  },
  // 14. Group
  {
    id: 'group',
    matches: (c) =>
      c === 'group' ||
      c === 'group tag' ||
      c === 'grouptag' ||
      c === 'group_tag' ||
      c === 'cabinet' ||
      c === 'cabinet name' ||
      c === 'cabinet_name' ||
      c === 'unit' ||
      c === 'room' ||
      c === 'assembly' ||
      c === 'assembly name' ||
      c === 'section',
  },
  // 15. Notes
  {
    id: 'notes',
    matches: (c) =>
      c === 'notes' ||
      c === 'note' ||
      c === 'comment' ||
      c === 'comments' ||
      c === 'remarks' ||
      c === 'remark' ||
      c === 'job notes',
  },
  // 16. Type
  {
    id: 'type',
    matches: (c) =>
      c === 'type' ||
      c === 'item type' ||
      c === 'part type' ||
      c === 'panel type',
  },
];

/**
 * Checks whether a row of cells looks like a table header
 */
export function isHeaderRow(row: string[]): boolean {
  if (!row || row.length === 0) return false;
  let hasKeyword = false;
  let allNumbers = true;

  for (const cell of row) {
    const clean = cleanHeaderCell(cell);
    if (!clean) continue;
    if (isNaN(Number(clean))) {
      allNumbers = false;
    }
    if (
      clean === 'name' ||
      clean === 'part' ||
      clean === 'item' ||
      clean === 'description' ||
      clean === 'length' ||
      clean === 'width' ||
      clean === 'quantity' ||
      clean === 'qty' ||
      clean === 'material' ||
      clean === 'board' ||
      clean === 'sheet' ||
      clean === 'thickness' ||
      clean.includes('edging') ||
      clean.includes('grain') ||
      clean.includes('rotate') ||
      clean.includes('report')
    ) {
      hasKeyword = true;
    }
  }

  return hasKeyword && !allNumbers;
}

/**
 * Dynamic Column Matching Algorithm: Matches CSV header titles to MaxCut field positions.
 * Any field not found in the CSV header is set to null (<None>).
 */
export function matchColumnsToFields(headerRow: string[]): Record<string, number | null> {
  const result: Record<string, number | null> = {};
  IMPORT_FIELDS.forEach((f) => {
    result[f.id] = null;
  });

  const claimedCols = new Set<number>();

  for (const matcher of FIELD_MATCHERS) {
    if (result[matcher.id] !== null) continue;

    for (let idx = 0; idx < headerRow.length; idx++) {
      const colNum = idx + 1;
      if (claimedCols.has(colNum)) continue;

      const raw = headerRow[idx] || '';
      const rawLower = raw.trim().toLowerCase();
      const clean = cleanHeaderCell(raw);

      if (clean.length > 0 && matcher.matches(clean, rawLower)) {
        result[matcher.id] = colNum;
        claimedCols.add(colNum);
        break;
      }
    }
  }

  return result;
}

interface ImportItemsCsvMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  rawCsvContent: string;
  onFileLoaded?: (content: string) => void;
  onConfirmImport: (panels: PanelItem[], references: ImportedMaterialReference[]) => Promise<boolean>;
  onConfirmImportAsProject?: (content: string) => void;
}

export const ImportItemsCsvMappingModal: React.FC<ImportItemsCsvMappingModalProps> = ({
  isOpen,
  onClose,
  rawCsvContent,
  onFileLoaded,
  onConfirmImport,
  onConfirmImportAsProject,
}) => {
  const { materials, edgingMaterials, unit } = useProjectStore();

  // Strip UTF-8 BOM if present (common in Excel-exported CSVs)
  const normalizedCsvContent = useMemo(
    () => (rawCsvContent ? rawCsvContent.replace(/^\uFEFF/, '') : ''),
    [rawCsvContent]
  );

  const [defaultMaterialId, setDefaultMaterialId] = useState<string>(() => {
    const whiteMat = materials.find((m) => m.name.toLowerCase().includes('white'));
    return whiteMat ? whiteMat.id : materials[0]?.id || '';
  });

  // Delimiter states
  const [tabChecked, setTabChecked] = useState(false);
  const [semicolonChecked, setSemicolonChecked] = useState(false);
  const [commaChecked, setCommaChecked] = useState(true);
  const [spaceChecked, setSpaceChecked] = useState(false);
  const [useRegionalChecked, setUseRegionalChecked] = useState(true);
  const [otherChecked, setOtherChecked] = useState(false);
  const [otherChar, setOtherChar] = useState('');
  const [textQualifier, setTextQualifier] = useState('"');

  // Options
  const [excludeFirstRow, setExcludeFirstRow] = useState(true);

  // Field mappings: fieldId -> 1-based column number or null
  const [columnMappings, setColumnMappings] = useState<Record<string, number | null>>(() => ({
    ...DEFAULT_COLUMN_POSITIONS,
  }));

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-detect delimiter from Sep= directive or content
  useEffect(() => {
    if (!normalizedCsvContent) return;
    const firstLine = normalizedCsvContent.split(/\r?\n/)[0]?.trim() || '';
    if (firstLine.toLowerCase().startsWith('sep=')) {
      const sep = firstLine.substring(4).trim();
      if (sep === ';') {
        setSemicolonChecked(true);
        setCommaChecked(false);
        setTabChecked(false);
      } else if (sep === '\t') {
        setTabChecked(true);
        setCommaChecked(false);
        setSemicolonChecked(false);
      } else if (sep === ',') {
        setCommaChecked(true);
        setSemicolonChecked(false);
        setTabChecked(false);
      }
    }
  }, [normalizedCsvContent]);

  // Effective delimiter
  const effectiveDelimiter = useMemo(() => {
    if (tabChecked) return '\t';
    if (semicolonChecked) return ';';
    if (spaceChecked) return ' ';
    if (otherChecked && otherChar) return otherChar;
    return ',';
  }, [tabChecked, semicolonChecked, commaChecked, spaceChecked, otherChecked, otherChar]);

  // Parse CSV lines into rows of cells
  const parsedRows = useMemo(() => {
    if (!normalizedCsvContent) return [];
    let lines = normalizedCsvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length > 0 && lines[0].toLowerCase().startsWith('sep=')) {
      lines = lines.slice(1);
    }

    const rows: string[][] = [];
    const delim = effectiveDelimiter;
    const qual = textQualifier || '"';

    for (let rowIdx = 0; rowIdx < lines.length; rowIdx++) {
      const line = lines[rowIdx];
      const cells: string[] = [];
      let current = '';
      let inQuotes = false;
      let i = 0;

      while (i < line.length) {
        const char = line[i];
        if (char === qual) {
          if (inQuotes && i + 1 < line.length && line[i + 1] === qual) {
            current += qual;
            i += 2;
            continue;
          }
          inQuotes = !inQuotes;
          i++;
          continue;
        }

        if (char === delim && !inQuotes) {
          cells.push(current.trim());
          current = '';
          i++;
          continue;
        }

        current += char;
        i++;
      }
      cells.push(current.trim());
      rows.push(cells);
    }
    return rows;
  }, [normalizedCsvContent, effectiveDelimiter, textQualifier]);

  // Determine maximum column count
  const maxColumns = useMemo(() => {
    let max = 0;
    parsedRows.forEach((r) => {
      if (r.length > max) max = r.length;
    });
    return Math.max(max, 18);
  }, [parsedRows]);

  // Header row if present
  const headerRow = parsedRows[0] || [];

  // Match column titles dynamically when parsedRows change (falling back to saved preset if no header row)
  useEffect(() => {
    if (parsedRows.length === 0) return;
    const row0 = parsedRows[0];
    if (!row0 || row0.length === 0) return;

    if (isHeaderRow(row0)) {
      setExcludeFirstRow(true);
      const matched = matchColumnsToFields(row0);
      setColumnMappings(matched);
    } else {
      setExcludeFirstRow(false);
      try {
        const saved = localStorage.getItem('maxcut_import_csv_preset');
        if (saved) {
          const parsedPreset = JSON.parse(saved);
          if (parsedPreset && typeof parsedPreset === 'object') {
            setColumnMappings({ ...DEFAULT_COLUMN_POSITIONS, ...parsedPreset });
            return;
          }
        }
      } catch {}
      setColumnMappings({ ...DEFAULT_COLUMN_POSITIONS });
    }
  }, [parsedRows]);

  if (!isOpen) return null;

  const handleRestoreDefaults = () => {
    setTabChecked(false);
    setSemicolonChecked(false);
    setCommaChecked(true);
    setSpaceChecked(false);
    setUseRegionalChecked(true);
    setOtherChecked(false);
    setOtherChar('');
    setTextQualifier('"');
    setExcludeFirstRow(true);
    setColumnMappings({ ...DEFAULT_COLUMN_POSITIONS });
  };

  const handleFieldColChange = (fieldId: string, val: string) => {
    const num = val === '<None>' || !val ? null : parseInt(val, 10);
    setColumnMappings((prev) => ({
      ...prev,
      [fieldId]: isNaN(num as number) ? null : num,
    }));
  };

  // Map from 1-based column number to field label for the top preview header
  const colToFieldLabelMap: Record<number, string> = {};
  Object.entries(columnMappings).forEach(([fieldId, colNum]) => {
    if (colNum !== null && colNum > 0) {
      const fieldDef = IMPORT_FIELDS.find((f) => f.id === fieldId);
      if (fieldDef) {
        colToFieldLabelMap[colNum] = fieldDef.label;
      }
    }
  });

  const handleImport = async () => {
    if (parsedRows.length === 0) {
      onClose();
      return;
    }

    const rowsToProcess = excludeFirstRow ? parsedRows.slice(1) : parsedRows;
    const nameCol = columnMappings['name'];
    const lengthCol = columnMappings['length'];
    const widthCol = columnMappings['width'];
    const qtyCol = columnMappings['quantity'];
    const matCol = columnMappings['material'];
    const notesCol = columnMappings['notes'];
    const groupCol = columnMappings['group'];
    const rotateCol = columnMappings['can_rotate'];
    const edgeL1Col = columnMappings['edging_l1'];
    const edgeL2Col = columnMappings['edging_l2'];
    const edgeW1Col = columnMappings['edging_w1'];
    const edgeW2Col = columnMappings['edging_w2'];
    const includeEdgingCol = columnMappings['include_edging_thickness'];
    const note1Col = columnMappings['note_1'];
    const note2Col = columnMappings['note_2'];
    const note3Col = columnMappings['note_3'];
    const note4Col = columnMappings['note_4'];
    const reportTagsCol = columnMappings['report_tags'];

    const materialReferences: ImportedMaterialReference[] = [];
    const referenceId = (kind: 'sheet' | 'edging', name: string) => {
      const existing = materialReferences.find(r => r.kind === kind && r.name === name);
      if (existing) return existing.id;
      const id = `import-${kind}-${materialReferences.length}`;
      materialReferences.push({id, name, kind});
      return id;
    };
    const resolveEdgingId = (rawEdge: string): string | undefined => {
      const name = rawEdge.trim().replace(/^["']|["']$/g, '');
      if (!name || ['none','<none>','0','false'].includes(name.toLowerCase())) return undefined;
      return findExactMaterial({id:name, name}, edgingMaterials)?.id || referenceId('edging', name);
    };

    const parseNum = (val: string | undefined): number => {
      if (!val) return 0;
      const parsed = parseDimension(val, unit);
      if (parsed !== null && !isNaN(parsed)) return parsed;
      const cleaned = val.replace(/mm/gi, '').replace(/in/gi, '').replace(/[^0-9.-]/g, '').trim();
      const n = parseFloat(cleaned);
      if (isNaN(n)) return 0;
      return unit === 'mm' ? n / 25.4 : n;
    };

    const newPanels: PanelItem[] = [];


    rowsToProcess.forEach((row, idx) => {
      const getVal = (colNum: number | null | undefined): string => {
        if (!colNum || colNum < 1 || colNum > row.length) return '';
        return row[colNum - 1] || '';
      };

      const name = getVal(nameCol) || `Item ${idx + 1}`;
      const lenIn = parseNum(getVal(lengthCol));
      const widIn = parseNum(getVal(widthCol));
      const rawQty = parseInt(getVal(qtyCol), 10) || 1;
      const matName = getVal(matCol);
      const notes = getVal(notesCol);
      const groupTag = getVal(groupCol);
      const canRotateVal = getVal(rotateCol).toLowerCase();

      const cleanMat = matName.trim().replace(/^["']|["']$/g, '');
      const matchedMatId = cleanMat
        ? findExactMaterial({id:cleanMat, name:cleanMat}, materials)?.id || referenceId('sheet', cleanMat)
        : defaultMaterialId || referenceId('sheet', '(No material)');
      const rotCompact = canRotateVal.replace(/[\s_-]+/g, '');
      const rotationMode: PanelItem['rotationMode'] = [
        'false',
        '0',
        'no',
        'length',
        'norotation',
        'neverrotate',
      ].includes(rotCompact)
        ? 'never_rotate'
        : ['width', 'forcerotated', 'alwaysrotated'].includes(rotCompact)
          ? 'force_rotated'
          : ['true', '1', 'yes', 'always', 'alwaysrotate', 'alwaysallow', 'alwaysallowrotation'].includes(rotCompact)
            ? 'always_allow'
            : 'allow_when_no_grain';
      const grain = rotationMode === 'force_rotated' ? 'width' : rotationMode === 'always_allow' ? 'none' : 'length';

      const rawNote1 = getVal(note1Col).trim();
      const extraNotes = [notes, rawNote1].map((s) => s.trim()).filter(Boolean).join(' | ');
      const rawNote2 = getVal(note2Col).trim() || undefined;
      const rawNote3 = getVal(note3Col).trim() || undefined;
      const rawNote4 = getVal(note4Col).trim() || undefined;
      const rawReportTags = getVal(reportTagsCol).trim() || undefined;
      const rawIncludeEdge = getVal(includeEdgingCol).trim().toLowerCase();
      const includeEdgingOverride: 'default' | 'include' | 'exclude' | undefined =
        rawIncludeEdge === 'true' || rawIncludeEdge === 'yes' || rawIncludeEdge === '1' || rawIncludeEdge === 'include'
          ? 'include'
          : rawIncludeEdge === 'false' || rawIncludeEdge === 'no' || rawIncludeEdge === '0' || rawIncludeEdge === 'exclude'
          ? 'exclude'
          : undefined;

      newPanels.push({
        id: `panel-imp-${Date.now()}-${idx}`,
        name,
        groupTag,
        reportTags: rawReportTags,
        materialId: matchedMatId,
        length: Math.max(0.1, lenIn || 100 / 25.4),
        width: Math.max(0.1, widIn || 100 / 25.4),
        quantity: Math.max(1, rawQty),
        grain,
        rotationMode,
        enabled: true,
        edging: {
          length1: resolveEdgingId(getVal(edgeL1Col)),
          length2: resolveEdgingId(getVal(edgeL2Col)),
          width1: resolveEdgingId(getVal(edgeW1Col)),
          width2: resolveEdgingId(getVal(edgeW2Col)),
        },
        includeEdgingThicknessOverride: includeEdgingOverride,
        longExpansion: 0,
        shortExpansion: 0,
        notes: extraNotes,
        note2: rawNote2,
        note3: rawNote3,
        note4: rawNote4,
      });
    });

    if (await onConfirmImport(newPanels, materialReferences)) onClose();
  };

  const handleOpenCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      try {
        const csvText = await parseXlsxFileToCsv(file);
        if (onFileLoaded) onFileLoaded(csvText);
      } catch {
        alert('Could not parse Excel workbook.');
      }
      return;
    }

    const isMc3 =
      lower.endsWith('.mc3') ||
      lower.endsWith('.mcx') ||
      lower.endsWith('.mcpack');

    const text = await file.text();
    // .mc3 files should be opened, not imported!
    if (
      isMc3 ||
      text.startsWith('<?xml') ||
      text.startsWith('<MaxCut') ||
      text.includes('<MaxCut') ||
      text.includes('<JobDetails>')
    ) {
      onClose();
      if (onConfirmImportAsProject) {
        onConfirmImportAsProject(text);
      }
      return;
    }

    if (onFileLoaded) {
      onFileLoaded(text);
    }
  };

  const previewSlice = parsedRows.slice(0, 50);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[0.5px]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.txt,.tsv,.xlsx,.xls"
        className="hidden"
        onChange={handleOpenCsvFile}
      />

      {/* Main Dialog Window */}
      <div className="flex flex-col w-[clamp(780px,68vw,1220px)] max-w-[95vw] h-[clamp(520px,76vh,840px)] max-h-[92vh] bg-[#f0f0f0] border border-[#7a7a7a] rounded-[2px] shadow-2xl font-sans text-[12px] select-none overflow-hidden">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-gradient-to-r from-[#eaeaea] to-[#dfdfdf] border-b border-[#c4c4c4] px-2 py-1 select-none">
          <div className="flex items-center gap-1.5">
            <MaxCutLogo size={16} />
            <span className="text-[12px] text-[#222] font-normal">Import CSV</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Subtitle / Instructions Header */}
        <div className="bg-[#fcfcfc] border-b border-[#d8d8d8] px-3 py-1.5 text-[11px] text-[#333]">
          Select the column number of each field as it appears in your CSV file. Select how your text is separated with the delimiters.
        </div>

        {/* Dialog Body: Left Column Positions Table + Right Preview & Delimiters */}
        <div className="flex-1 flex gap-2.5 p-2.5 min-h-0 overflow-hidden bg-[#f0f0f0]">
          {/* Left Panel: Column Positions (Field | Column) */}
          <div className="w-[260px] border border-[#7a7a7a] bg-white rounded-[2px] flex flex-col min-h-0 overflow-hidden shrink-0">
            {/* Header Box Title */}
            <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111]">
              Column Positions
            </div>

            {/* Table Header */}
            <div className="grid grid-cols-12 bg-[#efefef] border-b border-[#c8c8c8] text-[11px] font-semibold text-[#111] py-1 px-2 shrink-0">
              <div className="col-span-6">Field</div>
              <div className="col-span-6 text-right pr-2">Column</div>
            </div>

            {/* Scrollable Rows */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#ececec] text-[11px]">
              {IMPORT_FIELDS.map((field) => {
                const curVal = columnMappings[field.id];
                return (
                  <div
                    key={field.id}
                    className="grid grid-cols-12 items-center px-2 py-0.5 hover:bg-[#eef5fc]"
                  >
                    <div className="col-span-6 text-[#222] truncate" title={field.label}>
                      {field.label}
                    </div>
                    <div className="col-span-6 flex justify-end">
                      <select
                        value={curVal === null ? '<None>' : String(curVal)}
                        onChange={(e) => handleFieldColChange(field.id, e.target.value)}
                        className="w-[115px] h-[20px] border border-[#7a7a7a] bg-white text-[11px] px-1 text-right focus:outline-none focus:border-[#0078d7]"
                      >
                        <option value="<None>">&lt;None&gt;</option>
                        {Array.from({ length: maxColumns }, (_, i) => i + 1).map((num) => {
                          const colTitle = headerRow && headerRow[num - 1] ? ` - ${cleanHeaderCell(headerRow[num - 1])}` : '';
                          return (
                            <option key={num} value={String(num)}>
                              {num}{colTitle}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Preview, Delimiters, Options */}
          <div className="flex-1 flex flex-col gap-2 min-w-0 overflow-hidden">
            {/* Top: Preview (showing X of Y rows) */}
            <div className="flex-1 border border-[#7a7a7a] bg-[#f0f0f0] rounded-[2px] flex flex-col min-h-0 overflow-hidden">
              <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111] shrink-0">
                Preview (showing {previewSlice.length} of {parsedRows.length} rows)
              </div>

              {/* Scrollable Preview Table */}
              <div className="flex-1 overflow-auto bg-white">
                <table className="w-full border-collapse text-[11px] text-[#111]">
                  <thead>
                    {/* Header Row 1: Field Names mapped to columns */}
                    <tr className="bg-[#efefef] border-b border-[#c8c8c8]">
                      {Array.from({ length: maxColumns }, (_, i) => i + 1).map((colNum) => (
                        <th
                          key={colNum}
                          className="border-r border-[#d4d4d4] px-2 py-1 text-left font-semibold text-[#111] whitespace-nowrap min-w-[90px]"
                        >
                          {colToFieldLabelMap[colNum] || ''}
                        </th>
                      ))}
                    </tr>
                    {/* Header Row 2: Column numbers 1, 2, 3, 4, 5... */}
                    <tr className="bg-[#f7f7f7] border-b border-[#b0b0b0]">
                      {Array.from({ length: maxColumns }, (_, i) => i + 1).map((colNum) => (
                        <th
                          key={colNum}
                          className="border-r border-[#d4d4d4] px-2 py-0.5 text-left font-bold text-[#111] whitespace-nowrap min-w-[90px]"
                        >
                          {colNum}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewSlice.map((row, rowIdx) => {
                      const isHeaderRowLine = rowIdx === 0 && excludeFirstRow;
                      return (
                        <tr
                          key={rowIdx}
                          className={`border-b border-[#e5e5e5] hover:bg-[#eef5fc] ${
                            isHeaderRowLine ? 'text-[#888] italic bg-[#fafafa]' : 'text-[#111]'
                          }`}
                        >
                          {Array.from({ length: maxColumns }, (_, colIdx) => (
                            <td
                              key={colIdx}
                              className="border-r border-[#e0e0e0] px-2 py-1 whitespace-nowrap truncate max-w-[200px]"
                              title={row[colIdx] || ''}
                            >
                              {row[colIdx] || ''}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Middle: Delimiters */}
            <div className="border border-[#7a7a7a] bg-[#f0f0f0] rounded-[2px] overflow-hidden shrink-0">
              <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111]">
                Delimiters
              </div>
              <div className="p-2.5 space-y-2">
                <div className="flex items-center gap-4 flex-wrap text-[11px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tabChecked}
                      onChange={(e) => setTabChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Tab</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={semicolonChecked}
                      onChange={(e) => setSemicolonChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Semicolon</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={commaChecked}
                      onChange={(e) => setCommaChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Comma</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={spaceChecked}
                      onChange={(e) => setSpaceChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Space</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useRegionalChecked}
                      onChange={(e) => setUseRegionalChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Use Regional Setting</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={otherChecked}
                      onChange={(e) => setOtherChecked(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-[2px]"
                    />
                    <span>Other</span>
                  </label>
                  {otherChecked && (
                    <input
                      type="text"
                      maxLength={1}
                      value={otherChar}
                      onChange={(e) => setOtherChar(e.target.value)}
                      className="w-7 h-[20px] border border-[#7a7a7a] bg-white px-1 text-center text-[11px]"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[11px] text-[#111]">Text Qualifier:</span>
                  <input
                    type="text"
                    maxLength={1}
                    value={textQualifier}
                    onChange={(e) => setTextQualifier(e.target.value)}
                    className="w-32 h-[20px] border border-[#7a7a7a] bg-white px-1.5 text-[11px] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Bottom: Options... */}
            <div className="border border-[#7a7a7a] bg-[#f0f0f0] rounded-[2px] overflow-hidden shrink-0">
              <div className="bg-[#dcdcdc] border-b border-[#c0c0c0] px-2.5 py-1 text-[11px] font-normal text-[#111]">
                Options...
              </div>
              <div className="p-2 space-y-2">
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    checked={excludeFirstRow}
                    onChange={(e) => setExcludeFirstRow(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-[2px]"
                  />
                  <span>Exclude First Row</span>
                </label>

                <div className="flex items-center gap-2 pt-1 border-t border-[#d8d8d8] text-[11px]">
                  <span className="text-[#333]">Default Material if unmapped:</span>
                  <select
                    value={defaultMaterialId}
                    onChange={(e) => setDefaultMaterialId(e.target.value)}
                    className="border border-[#7a7a7a] bg-white px-2 py-0.5 text-[11px] rounded-[2px] max-w-[240px] focus:outline-none focus:border-[#0078d7]"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Toolbar: Help, Open, Save, Restore Defaults on Left | Import, Cancel on Right */}
        <div className="flex items-center justify-between bg-[#f0f0f0] px-3 py-2 border-t border-[#d8d8d8] shrink-0">
          {/* Left Buttons */}
          <div className="flex items-center gap-3">
            {/* Help (?) */}
            <button
              type="button"
              title="Help"
              onClick={() => alert('MaxCut CSV Importer:\nMap each field to its corresponding column in your CSV file. Delimiters and qualifier determine how lines are split into columns.')}
              className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer"
            >
              <span className="font-bold text-[12px]">?</span>
            </button>

            {/* Open Folder */}
            <button
              type="button"
              title="Open CSV File"
              onClick={() => fileInputRef.current?.click()}
              className="p-1 border border-[#8e8f8f] bg-[#fcfcfc] hover:bg-[#e5f1fb] rounded-[2px] cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 text-[#d97706]" />
            </button>

            {/* Floppy Disk Save Preset */}
            <button
              type="button"
              title="Save Preset"
              onClick={() => {
                localStorage.setItem('maxcut_import_csv_preset', JSON.stringify(columnMappings));
                alert('Column mapping preset saved!');
              }}
              className="p-1 border border-[#8e8f8f] bg-[#fcfcfc] hover:bg-[#e5f1fb] rounded-[2px] cursor-pointer"
            >
              <Save className="w-4 h-4 text-[#2d72d2]" />
            </button>

            <button
              type="button"
              onClick={() => {
                try {
                  const saved = localStorage.getItem('maxcut_import_csv_preset');
                  if (!saved) {
                    alert('No saved column mapping preset found yet.');
                    return;
                  }
                  const parsedPreset = JSON.parse(saved);
                  if (parsedPreset && typeof parsedPreset === 'object') {
                    setColumnMappings({ ...DEFAULT_COLUMN_POSITIONS, ...parsedPreset });
                  }
                } catch {
                  alert('Saved preset could not be loaded.');
                }
              }}
              className="text-[#0066cc] hover:underline cursor-pointer text-[11px]"
            >
              Load Preset
            </button>

            {/* Restore Defaults */}
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="text-[#0066cc] hover:underline cursor-pointer text-[11px] ml-1"
            >
              Restore Defaults
            </button>
          </div>

          {/* Right Buttons: Import & Cancel */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleImport}
              className="w-[78px] h-[24px] border border-[#0078d7] bg-gradient-to-b from-[#e5f1fb] to-[#cde4fc] hover:from-[#d2e7fa] hover:to-[#b7daf7] text-[11px] text-[#111] rounded-[2px] cursor-pointer font-normal"
            >
              Import
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[78px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#e6e6e6] hover:to-[#cccccc] text-[11px] text-[#111] rounded-[2px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
