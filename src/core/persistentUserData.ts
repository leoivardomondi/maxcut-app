import { desktopLoadUserData, desktopSaveUserData, isDesktopHost } from './desktopBridge';
import { withoutOdooAddon } from './odooProfile';
import {
  CustomerRecord,
  EdgingMaterial,
  HardwareCatalogItem,
  LabourCatalogItem,
  LibraryItemRecord,
  OptimizationSettings,
  SheetMaterial,
  UnitSystem,
} from './types';

export interface PersistentRecentFileEntry {
  name: string;
  path?: string;
  openedAt: number;
}

export interface PersistentUserData {
  version: 1;
  savedAt: string;
  unit?: UnitSystem;
  materials?: SheetMaterial[];
  edgingMaterials?: EdgingMaterial[];
  customers?: CustomerRecord[];
  hardwareCatalog?: HardwareCatalogItem[];
  labourCatalog?: LabourCatalogItem[];
  libraryItems?: LibraryItemRecord[];
  recentFiles?: PersistentRecentFileEntry[];
  panelNameHistory?: string[];
  settings?: OptimizationSettings;
}

function sanitizeGlobalSettings(settings: OptimizationSettings): OptimizationSettings {
  const clean = withoutOdooAddon(settings);
  return {
    ...clean,
    manualPlacementOverrides: {},
    lockedSheetIds: [],
    referenceLayouts: undefined,
  };
}

/**
 * Loads durable workshop data (contacts, materials, edging, catalogs, settings)
 * from %LOCALAPPDATA%\MaxCutStudio\UserData\catalog.json when running on desktop.
 * Returns null if unavailable or no file exists yet.
 */
export async function loadPersistentUserData(): Promise<PersistentUserData | null> {
  if (!isDesktopHost()) return null;
  try {
    const res = await desktopLoadUserData();
    if (!res.ok || !res.data || !res.data.trim()) return null;
    const parsed = JSON.parse(res.data) as Partial<PersistentUserData> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      unit:
        parsed.unit === 'mm' ||
        parsed.unit === 'cm' ||
        parsed.unit === 'm' ||
        parsed.unit === 'in_frac' ||
        parsed.unit === 'in_dec'
          ? parsed.unit
          : undefined,
      materials: Array.isArray(parsed.materials) && parsed.materials.length > 0 ? parsed.materials : undefined,
      edgingMaterials: Array.isArray(parsed.edgingMaterials) && parsed.edgingMaterials.length > 0 ? parsed.edgingMaterials : undefined,
      customers: Array.isArray(parsed.customers) ? parsed.customers : undefined,
      hardwareCatalog: Array.isArray(parsed.hardwareCatalog) ? parsed.hardwareCatalog : undefined,
      labourCatalog: Array.isArray(parsed.labourCatalog) ? parsed.labourCatalog : undefined,
      libraryItems: Array.isArray(parsed.libraryItems) ? parsed.libraryItems : undefined,
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles : undefined,
      panelNameHistory: Array.isArray(parsed.panelNameHistory)
        ? parsed.panelNameHistory.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : undefined,
      settings: parsed.settings && typeof parsed.settings === 'object' ? sanitizeGlobalSettings(parsed.settings) : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Persists durable workshop data to %LOCALAPPDATA%\MaxCutStudio\UserData\catalog.json
 * so version upgrades, reinstalls, or WebView2 cache resets never erase contacts,
 * materials, or settings.
 */
export async function savePersistentUserData(
  payload: Omit<PersistentUserData, 'version' | 'savedAt'>
): Promise<boolean> {
  if (!isDesktopHost()) return false;
  try {
    const snapshot: PersistentUserData = {
      version: 1,
      savedAt: new Date().toISOString(),
      ...payload,
      settings: payload.settings ? sanitizeGlobalSettings(payload.settings) : undefined,
    };
    const res = await desktopSaveUserData(JSON.stringify(snapshot));
    return Boolean(res.ok);
  } catch {
    return false;
  }
}
