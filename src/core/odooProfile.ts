import { desktopOdooProfileRequest, isDesktopHost } from './desktopBridge';
import type { OdooAddonSettings, OptimizationSettings } from './types';

export const DEFAULT_ODOO_ADDON_SETTINGS: OdooAddonSettings = {
  enabled: false,
  serverUrl: '',
  database: '',
  username: '',
  apiKey: '',
  apiMode: 'json2',
  autoSaveJobWithOdooName: true,
  groovingCostPerMeter: 0,
  groovingPricePerMeter: 0,
  groovingServiceName: 'Grooving 6mm',
  includeOptimisedPanelsLine: true,
};

const BROWSER_PROFILE_KEY = 'maxcut_odoo_profile_v1';

export function withoutOdooAddon<T extends Partial<OptimizationSettings>>(settings: T): Omit<T, 'odooAddon'> {
  if (!Object.prototype.hasOwnProperty.call(settings, 'odooAddon')) return settings;
  const { odooAddon: _local, ...publicSettings } = settings;
  return publicSettings;
}

export async function loadOdooProfile(): Promise<OdooAddonSettings | null> {
  let saved: string | null;
  if (isDesktopHost()) {
    const result = await desktopOdooProfileRequest();
    if (!result.ok) throw new Error(result.error || 'Could not read the saved Odoo connection.');
    saved = result.profile ?? null;
  } else {
    saved = localStorage.getItem(BROWSER_PROFILE_KEY);
  }
  return saved ? { ...DEFAULT_ODOO_ADDON_SETTINGS, ...JSON.parse(saved) } : null;
}

export async function saveOdooProfile(profile: OdooAddonSettings): Promise<void> {
  if (isDesktopHost()) {
    const result = await desktopOdooProfileRequest(JSON.stringify(profile));
    if (!result.ok) throw new Error(result.error || 'Could not save the Odoo connection.');
  } else {
    // A browser preview has no access to protected Windows storage.
    const { apiKey: _key, ...publicSettings } = profile;
    localStorage.setItem(BROWSER_PROFILE_KEY, JSON.stringify(publicSettings));
  }
}
