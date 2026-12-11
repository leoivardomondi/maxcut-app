import { UnitSystem } from './types';

const MM_PER_INCH = 25.4;
const CM_PER_INCH = 2.54;
const M_PER_INCH = 0.0254;

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a || 1;
}

/**
 * Formats a canonical value in inches into the target unit string.
 * - 'in_frac': e.g. 24 3/8" (rounded to nearest 1/maxDenominator")
 * - 'in_dec':  e.g. 24.375"
 * - 'mm':      e.g. 619.1 mm
 * - 'cm':      e.g. 61.91 cm
 * - 'm':       e.g. 0.619 m
 */
export function formatDimension(
  inches: number,
  unit: UnitSystem,
  includeUnitSuffix = false,
  maxDenominator = 64
): string {
  if (!Number.isFinite(inches)) return '0';
  const isNeg = inches < 0;
  const absInches = Math.abs(inches);

  if (unit === 'mm') {
    const rounded = Math.round(absInches * MM_PER_INCH * 100) / 100;
    const sign = isNeg && rounded > 0 ? '-' : '';
    return `${sign}${rounded}${includeUnitSuffix ? ' mm' : ''}`;
  }

  if (unit === 'cm') {
    const rounded = Math.round(absInches * CM_PER_INCH * 100) / 100;
    const sign = isNeg && rounded > 0 ? '-' : '';
    return `${sign}${rounded}${includeUnitSuffix ? ' cm' : ''}`;
  }

  if (unit === 'm') {
    const rounded = Math.round(absInches * M_PER_INCH * 1000) / 1000;
    const sign = isNeg && rounded > 0 ? '-' : '';
    return `${sign}${rounded}${includeUnitSuffix ? ' m' : ''}`;
  }

  if (unit === 'in_dec') {
    const rounded = Math.round(absInches * 10000) / 10000;
    const sign = isNeg && rounded > 0 ? '-' : '';
    return `${sign}${rounded}${includeUnitSuffix ? '"' : ''}`;
  }

  // Fractional inches ('in_frac')
  const totalTicks = Math.round(absInches * maxDenominator);
  const sign = isNeg && totalTicks > 0 ? '-' : '';
  const whole = Math.floor(totalTicks / maxDenominator);
  const remainder = totalTicks % maxDenominator;

  if (remainder === 0) {
    return `${sign}${whole}${includeUnitSuffix ? '"' : ''}`;
  }

  const divisor = gcd(remainder, maxDenominator);
  const num = remainder / divisor;
  const den = maxDenominator / divisor;

  if (whole === 0) {
    return `${sign}${num}/${den}${includeUnitSuffix ? '"' : ''}`;
  }

  return `${sign}${whole} ${num}/${den}${includeUnitSuffix ? '"' : ''}`;
}

/**
 * Parses user input into canonical inches.
 * Supports:
 * - Fractional inches: "24 3/8", "24-3/8", "3/4", "48\""
 * - Feet and inches: "4' 8\"", "4' 6 1/2\""
 * - Explicit unit override: "600mm", "60cm", "2.44m", "24.5in"
 * - Comma thousands separators: "1,200 mm"
 * - Plain numbers in the active UnitSystem
 */
export function parseDimension(input: string, currentUnit: UnitSystem): number | null {
  if (typeof input !== 'string') return null;
  let raw = input.trim().toLowerCase().replace(/,/g, '');
  if (!raw) return null;

  // Check for explicit unit suffix override
  let targetUnit: UnitSystem = currentUnit;
  if (raw.endsWith('mm')) {
    targetUnit = 'mm';
    raw = raw.slice(0, -2).trim();
  } else if (raw.endsWith('cm')) {
    targetUnit = 'cm';
    raw = raw.slice(0, -2).trim();
  } else if (raw.endsWith('m') && !raw.endsWith('mm') && !raw.endsWith('cm')) {
    targetUnit = 'm';
    raw = raw.slice(0, -1).trim();
  } else if (raw.endsWith('in') || raw.endsWith('"') || raw.endsWith('″')) {
    targetUnit = 'in_frac';
    raw = raw.replace(/(in|"|″)$/g, '').trim();
  }

  const sign = raw.startsWith('-') ? -1 : 1;
  if (raw.startsWith('-') || raw.startsWith('+')) {
    raw = raw.slice(1).trim();
  }

  // Handle feet + inches notation e.g. 4' 8 1/2
  if (raw.includes("'")) {
    const parts = raw.split("'");
    const feet = parseFloat(parts[0].trim());
    if (Number.isNaN(feet)) return null;
    const rest = parts[1]?.replace(/"/g, '').trim();
    const restInches = rest ? parseDimension(rest, 'in_frac') : 0;
    if (restInches === null) return null;
    return sign * (feet * 12 + restInches);
  }

  let valueInTargetUnit: number | null = null;

  // Check for mixed fraction: "24 3/8" or "24-3/8"
  const mixedMatch = raw.match(/^(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const num = parseInt(mixedMatch[2], 10);
    const den = parseInt(mixedMatch[3], 10);
    if (den === 0) return null;
    valueInTargetUnit = whole + num / den;
  } else {
    // Check for simple fraction: "3/4"
    const fracMatch = raw.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (fracMatch) {
      const num = parseInt(fracMatch[1], 10);
      const den = parseInt(fracMatch[2], 10);
      if (den === 0) return null;
      valueInTargetUnit = num / den;
    } else {
      // Plain decimal/integer
      const numVal = Number(raw);
      if (!Number.isNaN(numVal) && Number.isFinite(numVal)) {
        valueInTargetUnit = numVal;
      }
    }
  }

  if (valueInTargetUnit === null) return null;

  const signedVal = sign * valueInTargetUnit;
  if (targetUnit === 'mm') {
    return signedVal / MM_PER_INCH;
  }
  if (targetUnit === 'cm') {
    return signedVal / CM_PER_INCH;
  }
  if (targetUnit === 'm') {
    return signedVal / M_PER_INCH;
  }
  return signedVal;
}

export function getUnitLabel(unit: UnitSystem): string {
  switch (unit) {
    case 'in_frac':
      return 'in (Frac)';
    case 'in_dec':
      return 'in (Dec)';
    case 'mm':
      return 'mm';
    case 'cm':
      return 'cm';
    case 'm':
      return 'm';
  }
}

export function getUnitShortSuffix(unit: UnitSystem): string {
  switch (unit) {
    case 'in_frac':
    case 'in_dec':
      return '"';
    case 'mm':
      return ' mm';
    case 'cm':
      return ' cm';
    case 'm':
      return ' m';
  }
}

export function formatArea(sqInches: number, unit: UnitSystem): string {
  if (unit === 'mm' || unit === 'cm' || unit === 'm') {
    const sqMeters = (sqInches * 25.4 * 25.4) / 1_000_000;
    return `${sqMeters.toFixed(2)} m²`;
  }
  const sqFeet = sqInches / 144;
  return `${sqFeet.toFixed(2)} sq ft`;
}

export function formatLinearLength(feet: number, unit: UnitSystem): string {
  if (unit === 'mm' || unit === 'cm' || unit === 'm') {
    const meters = feet * 0.3048;
    return `${meters.toFixed(2)} m`;
  }
  return `${feet.toFixed(2)} ft`;
}
