/**
 * MaxCut <-> Odoo Product Naming, Classification & Matching Engine
 * Implements the exact normalization, 4-attribute board decomposition,
 * edging roll/service parsing, strict guardrails, and auto-save job naming.
 */

export type BoardSubstrate =
  | 'mdf'
  | 'particle'
  | 'waterproof'
  | 'plywood'
  | 'block_board'
  | 'eco_board'
  | 'hardboard'
  | 'unknown';

export type BoardFinish = 'gloss' | 'matt' | 'textured' | 'standard';

export type OdooProductRole =
  | 'physical_board'
  | 'cutting_service'
  | 'edging_roll'
  | 'edging_service'
  | 'grooving_service'
  | 'optimised_panels'
  | 'other';

export interface BoardAttributes {
  normalized: string;
  thicknessMm: number | null;
  substrate: BoardSubstrate;
  finish: BoardFinish;
  colorFamily: string;
}

export interface EdgingAttributes {
  normalized: string;
  color: string;
  thicknessMm: number | null;
  widthMm: number | null; // e.g., 22, 36, 42 when explicitly present
}

export interface OdooProductLite {
  id: number;
  name: string;
  default_code?: string | false;
  list_price?: number;
  standard_price?: number;
  categ_id?: [number, string] | false;
  type?: string;
}

const SERVICE_GUARD_KEYWORDS = [
  'service',
  'grooving',
  'drilling',
  'hinge',
  'edging',
  'edge band',
  'cutting',
  'optimised panels',
  'optimized panels',
];

const FILLER_WORDS = new Set([
  'board',
  'sheet',
  'panel',
  'wood',
  'egger',
  'kronospan',
  'alvic',
]);

/**
 * Normalize text per spec:
 * - Lowercase
 * - Collapse multiple spaces into one & trim
 * - Normalize dimension multipliers (×, * -> ' x ')
 */
export function normalizeOdooText(raw: string): string {
  return (raw || '')
    .replace(/[×*]/g, ' x ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Classify an Odoo product into its operational role.
 */
export function classifyOdooProduct(name: string, categoryName = ''): OdooProductRole {
  const norm = normalizeOdooText(name);
  const normCat = normalizeOdooText(categoryName);

  if (!norm) return 'other';

  if (norm === 'optimised panels' || norm === 'optimized panels') {
    return 'optimised_panels';
  }

  if (norm.includes('grooving')) {
    return 'grooving_service';
  }

  if (/^edge\s+band\s+rolls?\b/i.test(norm)) {
    return 'edging_roll';
  }

  if (
    /^(?:edge|edging)\s+band(?:ing)?\s+service\b/i.test(norm) ||
    normCat.includes('edging service')
  ) {
    return 'edging_service';
  }

  if (/^cutting[\s+]/i.test(norm) || normCat.includes('services / cutting')) {
    return 'cutting_service';
  }

  // Guardrail: never classify services or edging as physical boards
  if (SERVICE_GUARD_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'other';
  }

  const attrs = decomposeBoardName(name);
  if (
    normCat.includes('goods / boards') ||
    normCat.includes('boards') ||
    attrs.thicknessMm !== null ||
    attrs.substrate !== 'unknown'
  ) {
    return 'physical_board';
  }

  return 'other';
}

/**
 * Strip leading 'cutting ' or 'cutting+' from a Cutting Service name to get the raw board name.
 */
export function stripCuttingPrefix(name: string): string {
  return (name || '').trim().replace(/^cutting(?:\s*\+\s*|\s+)/i, '').trim();
}

/**
 * Decompose a board name into 4 structured attributes:
 * thicknessMm, substrate, finish, colorFamily
 */
export function decomposeBoardName(rawName: string): BoardAttributes {
  const stripped = stripCuttingPrefix(rawName);
  const norm = normalizeOdooText(stripped);

  // 1. thicknessMm: \b(\d+(?:\.\d+)?)\s*mm\b
  const thickMatch = norm.match(/\b(\d+(?:\.\d+)?)\s*mm\b/i);
  const thicknessMm = thickMatch ? parseFloat(thickMatch[1]) : null;

  // 2. substrate
  let substrate: BoardSubstrate = 'unknown';
  if (/\b(?:mdf|hdf|medium\s+density\s+fiberboard)\b/.test(norm)) {
    substrate = 'mdf';
  } else if (/\b(?:particle|chipboard|pb|mfc)\b/.test(norm)) {
    substrate = 'particle';
  } else if (/\b(?:waterproof|water-proof|wpc|pvc)\b/.test(norm)) {
    substrate = 'waterproof';
  } else if (/\b(?:plywood|ply|marine)\b/.test(norm)) {
    substrate = 'plywood';
  } else if (/\b(?:block\s+board|blockboard)\b/.test(norm)) {
    substrate = 'block_board';
  } else if (/\b(?:eco\s+board|fixo\s+board)\b/.test(norm)) {
    substrate = 'eco_board';
  } else if (/\b(?:hardboard|backer)\b/.test(norm)) {
    substrate = 'hardboard';
  }

  // 3. finish
  let finish: BoardFinish = 'standard';
  if (/\b(?:high\s+gloss|gloss|hg)\b/.test(norm)) {
    finish = 'gloss';
  } else if (/\b(?:matt|matte|sm)\b/.test(norm)) {
    finish = 'matt';
  } else if (/\b(?:textured|embossed)\b/.test(norm)) {
    finish = 'textured';
  }

  // 4. colorFamily: remove dimensions, thickness, substrate, finish, and filler words
  let cleaned = norm
    // Remove 2D dimensions like "2440 x 1220" or "2700 x 1200"
    .replace(/\b\d+(?:\.\d+)?\s*x\s*\d+(?:\.\d+)?(?:\s*x\s*\d+(?:\.\d+)?)?\b/g, ' ')
    // Remove thickness token
    .replace(/\b\d+(?:\.\d+)?\s*mm\b/g, ' ')
    // Remove substrate phrases
    .replace(
      /\b(?:medium\s+density\s+fiberboard|mdf|hdf|particle|chipboard|pb|mfc|water-proof|waterproof|wpc|pvc|plywood|ply|marine|block\s+board|blockboard|eco\s+board|fixo\s+board|hardboard|backer)\b/g,
      ' '
    )
    // Remove finish phrases
    .replace(/\b(?:high\s+gloss|gloss|hg|matte|matt|sm|textured|embossed)\b/g, ' ')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const colorTokens = cleaned
    .split(' ')
    .filter((tok) => tok.length > 0 && !FILLER_WORDS.has(tok));

  return {
    normalized: norm,
    thicknessMm,
    substrate,
    finish,
    colorFamily: colorTokens.join(' '),
  };
}

/**
 * Parse an edging name (MaxCut edging, Odoo Edge Band Roll, or Odoo Edge Banding Service)
 * into color, thicknessMm, and optional specialty widthMm (e.g. 22mm, 36mm, 42mm).
 */
export function parseEdgingAttributes(rawName: string): EdgingAttributes {
  const norm = normalizeOdooText(rawName);

  // Case A: Odoo Edge Band Roll -> "edge band rolls 1mm (dark grey)" or "edge band roll 1mm (royal teak 36mm)"
  const rollMatch = norm.match(
    /^edge\s+band\s+rolls?\s+(\d+(?:\.\d+)?)\s*mm\s*\(([^)]+)\)/i
  );
  if (rollMatch) {
    const thicknessMm = parseFloat(rollMatch[1]);
    const inner = rollMatch[2].trim();
    const widthMatch = inner.match(/\b(22|36|42|45|50)\s*mm\b/i);
    const widthMm = widthMatch ? parseFloat(widthMatch[1]) : null;
    const color = inner
      .replace(/\b(22|36|42|45|50)\s*mm\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { normalized: norm, color, thicknessMm, widthMm };
  }

  // Case B: Odoo Edge Banding Service -> strip service prefix
  let body = norm
    .replace(/^(?:edge|edging)\s+band(?:ing)?\s+service\b/i, '')
    .trim();

  // Extract specialty width tokens (22mm, 36mm, 42mm, 45mm, 50mm) BEFORE thickness
  let widthMm: number | null = null;
  const widthMatch = body.match(/\b(22|36|42|45|50)\s*mm\b/i);
  if (widthMatch) {
    widthMm = parseFloat(widthMatch[1]);
    body = body.replace(/\b(22|36|42|45|50)\s*mm\b/gi, ' ');
  }

  // Extract tape thickness (e.g., 0.4mm, 0.8mm, 1mm, 2mm)
  let thicknessMm: number | null = null;
  const thickMatch = body.match(/\b(\d+(?:\.\d+)?)\s*mm\b/i);
  if (thickMatch) {
    thicknessMm = parseFloat(thickMatch[1]);
    body = body.replace(/\b\d+(?:\.\d+)?\s*mm\b/gi, ' ');
  }

  const color = body
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { normalized: norm, color, thicknessMm, widthMm };
}

/**
 * Strict board compatibility check enforcing all safety guardrails:
 * - Never cross-match different thicknesses
 * - Never cross-match different substrates
 * - Never cross-match incompatible finishes (gloss vs standard/matt)
 */
export function areBoardsStrictlyCompatible(
  a: BoardAttributes,
  b: BoardAttributes
): boolean {
  if (!a.colorFamily || !b.colorFamily) return false;
  if (a.colorFamily !== b.colorFamily) return false;

  // Guardrail 1: Never cross-match different thicknesses
  if (a.thicknessMm !== null && b.thicknessMm !== null && a.thicknessMm !== b.thicknessMm) {
    return false;
  }

  // Guardrail 2: Never cross-match different substrates (allow color-only board where one is 'unknown')
  if (a.substrate !== 'unknown' && b.substrate !== 'unknown' && a.substrate !== b.substrate) {
    return false;
  }

  // Guardrail 3: Never cross-match incompatible finishes
  if (a.finish !== b.finish) {
    return false;
  }

  return true;
}

/**
 * Match a MaxCut Sheet Material against active Odoo Goods / Boards products
 * by checking board color/name, substrate/type, thickness, finish, and backer parity.
 */
export function matchBoardToOdooPhysicalBoard(
  maxcutBoardName: string,
  thicknessMm: number | null,
  odooBoards: OdooProductLite[]
): OdooProductLite | null {
  const parsed = decomposeBoardName(maxcutBoardName);
  const target: BoardAttributes = {
    ...parsed,
    thicknessMm: parsed.thicknessMm ?? (thicknessMm !== null && Number.isFinite(thicknessMm) ? Math.round(thicknessMm * 10) / 10 : null),
  };
  if (!target.normalized) return null;

  // 1. Exact normalized name match
  const exact = odooBoards.find((p) => normalizeOdooText(p.name) === target.normalized);
  if (exact) return exact;

  // 2. Strict attribute match (colorFamily + substrate + thicknessMm + finish + backer parity)
  const targetIsBacker = /\bbacker\b/i.test(target.normalized);
  const strict = odooBoards.find((p) => {
    const candidate = decomposeBoardName(p.name);
    const candidateIsBacker = /\bbacker\b/i.test(candidate.normalized);
    if (targetIsBacker !== candidateIsBacker) return false;
    return areBoardsStrictlyCompatible(target, candidate);
  });
  return strict ?? null;
}

/**
 * Match a MaxCut Sheet Material name (e.g. "White MDF 18mm") to an Odoo Cutting Service
 * (e.g. "Cutting White MDF 18mm").
 */
export function matchBoardToOdooCuttingService(
  maxcutBoardName: string,
  odooProducts: OdooProductLite[]
): OdooProductLite | null {
  const target = decomposeBoardName(maxcutBoardName);
  const cuttingServices = odooProducts.filter(
    (p) => classifyOdooProduct(p.name, p.categ_id ? p.categ_id[1] : '') === 'cutting_service'
  );

  // 1. Exact normalized match on stripped name
  const exact = cuttingServices.find(
    (p) => normalizeOdooText(stripCuttingPrefix(p.name)) === target.normalized
  );
  if (exact) return exact;

  // 2. Strict 4-attribute match
  const strict = cuttingServices.find((p) => {
    const candidate = decomposeBoardName(p.name);
    return areBoardsStrictlyCompatible(target, candidate);
  });
  return strict ?? null;
}

/**
 * Match a MaxCut Edging Material name (e.g. "Dark grey 1mm" or "Royal Teak 36mm")
 * to an Odoo Edge Banding Service (e.g. "Edge Banding  Service Dark Grey").
 */
export function matchEdgingToOdooService(
  maxcutEdgingName: string,
  odooProducts: OdooProductLite[]
): OdooProductLite | null {
  const target = parseEdgingAttributes(maxcutEdgingName);
  if (!target.color) return null;

  const edgingServices = odooProducts.filter(
    (p) => classifyOdooProduct(p.name, p.categ_id ? p.categ_id[1] : '') === 'edging_service'
  );

  // Match color case-insensitively AND preserve width token (36mm != standard)
  const match = edgingServices.find((p) => {
    const cand = parseEdgingAttributes(p.name);
    if (cand.color !== target.color) return false;
    if (target.widthMm !== cand.widthMm) return false;
    if (target.thicknessMm !== null && cand.thicknessMm !== null && target.thicknessMm !== cand.thicknessMm) return false;
    return true;
  });

  return match ?? null;
}

/**
 * Match an Odoo product by normalized name (e.g. "Grooving 6mm", "Optimised Panels").
 */
export function matchOdooServiceByName(
  serviceName: string,
  odooProducts: OdooProductLite[]
): OdooProductLite | null {
  const target = normalizeOdooText(serviceName);
  if (!target) return null;
  return (
    odooProducts.find((p) => normalizeOdooText(p.name) === target) ?? null
  );
}

/**
 * Convert an Odoo Edge Band Roll name to MaxCut's Edging Material naming convention:
 * "Edge Band Rolls 1mm (Dark grey)" -> "Dark grey 1mm"
 */
export function odooEdgingRollToMaxCutName(odooRollName: string): {
  name: string;
  thicknessMm: number;
  widthMm: number | null;
} | null {
  const parsed = parseEdgingAttributes(odooRollName);
  if (!parsed.color) return null;
  const thick = parsed.thicknessMm ?? 1;
  const titleColor = parsed.color
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  const widthPart = parsed.widthMm ? ` ${parsed.widthMm}mm` : '';
  return {
    name: `${titleColor}${widthPart} ${thick}mm`,
    thicknessMm: thick,
    widthMm: parsed.widthMm,
  };
}

/**
 * Convert a MaxCut Sheet Material name to Odoo Physical Board + Cutting Service names.
 */
export function formatMaxCutBoardForOdoo(boardName: string): {
  physicalBoardName: string;
  cuttingServiceName: string;
} {
  const clean = boardName.replace(/\s+/g, ' ').trim();
  return {
    physicalBoardName: clean,
    cuttingServiceName: `Cutting ${clean}`,
  };
}

/**
 * Convert a MaxCut Edging Material name to Odoo Edge Band Roll + Edge Banding Service names.
 */
export function formatMaxCutEdgingForOdoo(
  edgingName: string,
  fallbackThicknessMm = 1
): {
  rollName: string;
  serviceName: string;
  colorTitle: string;
  thicknessMm: number;
} {
  const parsed = parseEdgingAttributes(edgingName);
  const thick = parsed.thicknessMm ?? fallbackThicknessMm;
  const colorTitle = (parsed.color || edgingName.trim())
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
  const widthSuffix = parsed.widthMm ? ` ${parsed.widthMm}mm` : '';
  return {
    rollName: `Edge Band Rolls ${thick}mm (${colorTitle}${widthSuffix})`,
    serviceName: `Edge Banding Service ${colorTitle}${widthSuffix}`,
    colorTitle,
    thicknessMm: thick,
  };
}

/**
 * Format an ordinal day + month string (e.g. "5th August", "1st January", "22nd May").
 */
export function formatOrdinalDayMonth(date: Date = new Date()): string {
  const day = date.getDate();
  const rem100 = day % 100;
  let suffix = 'th';
  if (rem100 < 11 || rem100 > 13) {
    if (day % 10 === 1) suffix = 'st';
    else if (day % 10 === 2) suffix = 'nd';
    else if (day % 10 === 3) suffix = 'rd';
  }
  const month = date.toLocaleString('en-US', { month: 'long' });
  return `${day}${suffix} ${month}`;
}

/**
 * Build the standardized auto-save job name / filename stem:
 * "<Customer Name> - <5th August> - <SO Number>"
 */
export function formatOdooAutoSaveJobName(
  customerName: string,
  createdAt: Date | string | undefined,
  salesOrderNumber: string
): string {
  const dateObj =
    createdAt instanceof Date
      ? createdAt
      : createdAt
        ? new Date(createdAt)
        : new Date();
  const safeDate = isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const dateLabel = formatOrdinalDayMonth(safeDate);
  const cleanCustomer = (customerName || 'Customer')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanSo = (salesOrderNumber || '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleanSo
    ? `${cleanCustomer} - ${dateLabel} - ${cleanSo}`
    : `${cleanCustomer} - ${dateLabel}`;
}
