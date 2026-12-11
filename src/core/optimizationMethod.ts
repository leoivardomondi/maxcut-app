export const MAX_SHEET_TURNS = 10;

export function normalizeSheetTurns(value: number | undefined, fallback = 3): number {
  const turns = Number.isFinite(value) ? Math.trunc(value!) : fallback;
  return Math.max(1, Math.min(MAX_SHEET_TURNS, turns));
}
