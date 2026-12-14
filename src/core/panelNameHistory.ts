const PANEL_NAME_HISTORY_KEY = 'maxcut_panel_name_history_v1';
const PANEL_NAME_REMOVED_KEY = 'maxcut_panel_name_history_removed_v1';
const MAX_PANEL_NAME_HISTORY = 200;

function sanitizeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= MAX_PANEL_NAME_HISTORY) break;
  }
  return out;
}

function loadRemovedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(PANEL_NAME_REMOVED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

function saveRemovedSet(set: Set<string>): void {
  try {
    localStorage.setItem(PANEL_NAME_REMOVED_KEY, JSON.stringify(Array.from(set).slice(0, 500)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPanelNameHistory(): string[] {
  try {
    const raw = localStorage.getItem(PANEL_NAME_HISTORY_KEY);
    if (!raw) return [];
    return sanitizeList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function savePanelNameHistory(items: string[], notify = true): string[] {
  const clean = sanitizeList(items);
  try {
    localStorage.setItem(PANEL_NAME_HISTORY_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('maxcut-panel-name-history-updated'));
  }
  return clean;
}

export function recordPanelNameHistory(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return loadPanelNameHistory();
  const key = trimmed.toLowerCase();
  const removed = loadRemovedSet();
  if (removed.delete(key)) {
    saveRemovedSet(removed);
  }
  const existing = loadPanelNameHistory();
  const next = [trimmed, ...existing.filter((item) => item.toLowerCase() !== key)];
  return savePanelNameHistory(next);
}

export function removePanelNameHistory(name: string): string[] {
  const key = name.trim().toLowerCase();
  const removed = loadRemovedSet();
  if (key) {
    removed.add(key);
    saveRemovedSet(removed);
  }
  const existing = loadPanelNameHistory();
  const next = existing.filter((item) => item.toLowerCase() !== key);
  return savePanelNameHistory(next);
}

/**
 * Merges non-empty item names from the currently open project into the persistent
 * history (skipping generic 'Panel' placeholders and any entries the user explicitly
 * removed via [x]), so autocomplete works immediately on opened .mc3 projects too.
 */
export function mergeProjectNamesIntoHistory(names: string[]): string[] {
  const existing = loadPanelNameHistory();
  const removed = loadRemovedSet();
  const seen = new Set(existing.map((x) => x.toLowerCase()));
  const additions: string[] = [];

  for (const raw of names) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (key === 'panel') continue;
    if (removed.has(key) || seen.has(key)) continue;
    seen.add(key);
    additions.push(trimmed);
  }

  if (additions.length === 0) return existing;
  return savePanelNameHistory([...existing, ...additions], false);
}
