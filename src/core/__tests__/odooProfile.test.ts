import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopOdooProfileRequest, isDesktopHost } from '../desktopBridge';
import { DEFAULT_ODOO_ADDON_SETTINGS, loadOdooProfile, saveOdooProfile } from '../odooProfile';

vi.mock('../desktopBridge', () => ({ isDesktopHost: vi.fn(), desktopOdooProfileRequest: vi.fn() }));

const profile = { ...DEFAULT_ODOO_ADDON_SETTINGS, enabled: true, serverUrl: 'https://workshop.odoo.com', apiKey: 'test-local-key' };

describe('local Odoo connection profile', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads and saves the connection through the desktop profile bridge', async () => {
    vi.mocked(isDesktopHost).mockReturnValue(true);
    const bridge = vi.mocked(desktopOdooProfileRequest);
    bridge.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true, profile: JSON.stringify(profile) });

    await saveOdooProfile(profile);
    expect(bridge).toHaveBeenNthCalledWith(1, JSON.stringify(profile));
    expect(await loadOdooProfile()).toEqual(profile);
    expect(bridge).toHaveBeenNthCalledWith(2);
  });

  it('keeps browser preferences without persisting its API key', async () => {
    vi.mocked(isDesktopHost).mockReturnValue(false);
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
    await saveOdooProfile(profile);
    expect([...data.values()].join('')).not.toContain(profile.apiKey);
    expect(await loadOdooProfile()).toEqual({ ...profile, apiKey: '' });
  });
});
