const PANEL_NAME_HISTORY_KEY = 'maxcut_panel_name_history_v1';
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
  const existing = loadPanelNameHistory();
  const key = trimmed.toLowerCase();
  const next = [trimmed, ...existing.filter((item) => item.toLowerCase() !== key)];
  return savePanelNameHistory(next);
}

export function removePanelNameHistory(name: string): string[] {
  const key = name.trim().toLowerCase();
  const existing = loadPanelNameHistory();
  const next = existing.filter((item) => item.toLowerCase() !== key);
  return savePanelNameHistory(next);
}
