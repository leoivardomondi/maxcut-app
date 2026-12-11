import { SheetMaterial } from './types';

export const MAXCUT_MATERIAL_CSV_HEADERS = [
  'Name',
  'Short Name',
  'SupplierWebsite',
  'Import Code',
  'Thickness',
  'Length',
  'Width',
  'Has Grain',
  'Cost',
  'Price',
  'Tax Apply 1',
  'Tax Apply 2',
  'PriceMethod (1 = Per Full Sheet / 0 = Per SQM)',
  'Report Tags',
  'Cutting Charge Per Unit',
  'Cutting Cost Per Unit',
  'Cutting Price per Unit',
  'Cutting Charge per Sheet',
  'Cutting Cost Per Sheet',
  'Cutting Price per Sheet',
  'Cutting Charge Per Cut',
  'Cutting Cost Per Cut',
  'Cutting Price Per Cut',
  'Material Sub Sizes (LengthxWidthxMax Quantity)',
  'Override Saw Kerf',
  'Saw Kerf',
  'Sheet Trim Top',
  'Sheet Trim Left',
  'Sheet Trim Bottom',
  'Sheet Trim Right',
  'Wastage %',
  'Exclude trim from cutting price',
  'Override Global Sheet Trim',
  'Material Sub Size Usage (0 = Use any number of available sub sizes to minimize wastage / 1 = Use only for the last sheet of the material)',
];

/**
 * Format a value for CSV export according to qualifier and delimiter settings
 */
function formatCsvField(val: any, delimiter: string, includeQualifier: boolean, qualifier: string): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (includeQualifier) {
    const escaped = str.split(qualifier).join(qualifier + qualifier);
    return `${qualifier}${escaped}${qualifier}`;
  }
  if (str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export Sheet Materials matching MaxCut Business Edition 2.9.6.7 exactly (34 Columns)
 */
export function exportMaterialsToCsv(
  materials: SheetMaterial[],
  delimiter = ',',
  includeQualifier = true,
  qualifier = '"'
): string {
  const lines: string[] = [];

  // Line 1: Sep directive (Standard MaxCut export behavior)
  lines.push(`Sep=${delimiter}`);

  // Line 2: Headers
  const headerLine = MAXCUT_MATERIAL_CSV_HEADERS.map((h) =>
    formatCsvField(h, delimiter, includeQualifier, qualifier)
  ).join(delimiter);
  lines.push(headerLine);

  // Data Lines
  materials.forEach((m) => {
    const thicknessMm = Math.round(m.thickness * 25.4);
    const lengthMm = Math.round(m.length * 25.4);
    const widthMm = Math.round(m.width * 25.4);
    const kerfMm = Number((m.kerf * 25.4).toFixed(1));
    const trimTopMm = Math.round((m.trimTop || 0) * 25.4);
    const trimLeftMm = Math.round((m.trimLeft || 0) * 25.4);
    const trimBottomMm = Math.round((m.trimBottom || 0) * 25.4);
    const trimRightMm = Math.round((m.trimRight || 0) * 25.4);

    const row = [
      m.name, // 1. Name
      m.code || '', // 2. Short Name
      '', // 3. SupplierWebsite
      '', // 4. Import Code
      `${thicknessMm} mm`, // 5. Thickness
      `${lengthMm} mm`, // 6. Length
      `${widthMm} mm`, // 7. Width
      m.hasGrain ? 'True' : 'False', // 8. Has Grain
      String(m.costPerSheet || 0), // 9. Cost
      String(m.costPerSheet || 0), // 10. Price
      'True', // 11. Tax Apply 1
      'True', // 12. Tax Apply 2
      '1', // 13. PriceMethod
      "''", // 14. Report Tags
      'False', // 15. Cutting Charge Per Unit
      '0', // 16. Cutting Cost Per Unit
      '0', // 17. Cutting Price per Unit
      'True', // 18. Cutting Charge per Sheet
      '0', // 19. Cutting Cost Per Sheet
      '200', // 20. Cutting Price per Sheet
      'False', // 21. Cutting Charge Per Cut
      '0', // 22. Cutting Cost Per Cut
      '0', // 23. Cutting Price Per Cut
      '', // 24. Material Sub Sizes
      'False', // 25. Override Saw Kerf
      `${kerfMm} mm`, // 26. Saw Kerf
      `${trimTopMm} mm`, // 27. Sheet Trim Top
      `${trimLeftMm} mm`, // 28. Sheet Trim Left
      `${trimBottomMm} mm`, // 29. Sheet Trim Bottom
      `${trimRightMm} mm`, // 30. Sheet Trim Right
      '0', // 31. Wastage %
      'False', // 32. Exclude trim from cutting price
      'False', // 33. Override Global Sheet Trim
      '0', // 34. Material Sub Size Usage
    ];

    const formattedRow = row
      .map((col) => formatCsvField(col, delimiter, includeQualifier, qualifier))
      .join(delimiter);
    lines.push(formattedRow);
  });

  return lines.join('\r\n');
}

/**
 * Robust CSV Line Parser taking care of delimiters and quotes
 */
function parseCsvLine(line: string, delimiter: string, qualifier: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (char === qualifier) {
      if (inQuotes && i + 1 < line.length && line[i + 1] === qualifier) {
        current += qualifier;
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i++;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      result.push(current);
      current = '';
      i++;
      continue;
    }

    current += char;
    i++;
  }

  result.push(current);
  return result;
}

/**
 * Parse dimension string like "18 mm" or "2440 mm" or "18" into inches
 */
function parseDimensionToInches(val: string): number {
  if (!val) return 0;
  const cleaned = val.toLowerCase().replace(/mm/g, '').trim();
  const num = parseFloat(cleaned);
  if (isNaN(num)) return 0;
  return num / 25.4;
}

/**
 * Import Sheet Materials from CSV file matching MaxCut specifications
 */
export function importMaterialsFromCsv(
  csvContent: string,
  preferredDelimiter = ',',
  preferredQualifier = '"'
): SheetMaterial[] {
  const rawLines = csvContent.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (rawLines.length === 0) return [];

  let lineIdx = 0;
  let delimiter = preferredDelimiter;
  const qualifier = preferredQualifier;

  // Check for Sep= directive
  if (rawLines[0].toLowerCase().startsWith('sep=')) {
    delimiter = rawLines[0].substring(4).trim() || delimiter;
    lineIdx++;
  }

  if (lineIdx >= rawLines.length) return [];

  // Parse header
  const headerCols = parseCsvLine(rawLines[lineIdx], delimiter, qualifier).map((h) =>
    h.trim().replace(/^["']|["']$/g, '').toLowerCase()
  );
  lineIdx++;

  const colIndexMap: Record<string, number> = {};
  headerCols.forEach((col, idx) => {
    colIndexMap[col] = idx;
  });

  const getCol = (cols: string[], possibleNames: string[]): string => {
    for (const name of possibleNames) {
      const idx = colIndexMap[name.toLowerCase()];
      if (idx !== undefined && idx < cols.length) {
        return cols[idx].trim();
      }
    }
    return '';
  };

  const results: SheetMaterial[] = [];

  for (; lineIdx < rawLines.length; lineIdx++) {
    const raw = rawLines[lineIdx];
    if (!raw) continue;
    const cols = parseCsvLine(raw, delimiter, qualifier);
    if (cols.length === 0) continue;

    // Extract columns
    const name =
      getCol(cols, ['name']) ||
      (colIndexMap['name'] !== undefined ? cols[colIndexMap['name']] : cols[0]);

    if (!name || name === 'Name') continue;

    const shortName = getCol(cols, ['short name', 'shortname', 'code']);
    const thicknessStr = getCol(cols, ['thickness']) || (cols.length > 4 ? cols[4] : '18 mm');
    const lengthStr = getCol(cols, ['length']) || (cols.length > 5 ? cols[5] : '2440 mm');
    const widthStr = getCol(cols, ['width']) || (cols.length > 6 ? cols[6] : '1220 mm');
    const grainStr = getCol(cols, ['has grain', 'grain']) || (cols.length > 7 ? cols[7] : 'false');
    const costStr = getCol(cols, ['cost', 'price']) || '0';
    const kerfStr = getCol(cols, ['saw kerf', 'kerf']) || '3.5 mm';
    const trimTopStr = getCol(cols, ['sheet trim top', 'trim top']) || '0 mm';
    const trimLeftStr = getCol(cols, ['sheet trim left', 'trim left']) || '0 mm';
    const trimBottomStr = getCol(cols, ['sheet trim bottom', 'trim bottom']) || '0 mm';
    const trimRightStr = getCol(cols, ['sheet trim right', 'trim right']) || '0 mm';

    const thickness = parseDimensionToInches(thicknessStr) || 18 / 25.4;
    const length = parseDimensionToInches(lengthStr) || 2440 / 25.4;
    const width = parseDimensionToInches(widthStr) || 1220 / 25.4;
    const kerf = parseDimensionToInches(kerfStr) || 3.5 / 25.4;
    const trimTop = parseDimensionToInches(trimTopStr);
    const trimLeft = parseDimensionToInches(trimLeftStr);
    const trimBottom = parseDimensionToInches(trimBottomStr);
    const trimRight = parseDimensionToInches(trimRightStr);
    const hasGrain = grainStr.toLowerCase() === 'true' || grainStr === '1';
    const cost = parseFloat(costStr.replace(/[^0-9.-]/g, '')) || 0;

    const safeId = `mat-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${results.length}`;

    results.push({
      id: safeId,
      name,
      code: shortName || name.substring(0, 10).toUpperCase(),
      length,
      width,
      thickness,
      kerf,
      trimTop,
      trimBottom,
      trimLeft,
      trimRight,
      hasGrain,
      costPerSheet: cost,
      color: '#b84a00',
    });
  }

  return results;
}
