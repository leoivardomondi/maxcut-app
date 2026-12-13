import { beforeEach, describe, expect, it, vi } from 'vitest';
import { compareVersions, checkGithubReleaseUpdate, normalizeVersion } from '../githubUpdates';

describe('githubUpdates', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes and compares 4-part Windows versions accurately', () => {
    expect(normalizeVersion('v2.9.6.68')).toBe('2.9.6.68');
    expect(compareVersions('2.9.6.68', '2.9.6.67')).toBe(1);
    expect(compareVersions('v2.9.6.67', '2.9.6.67')).toBe(0);
    expect(compareVersions('2.9.6.9', '2.9.6.10')).toBe(-1);
    expect(compareVersions('3.0.0.0', '2.9.6.99')).toBe(1);
  });

  it('detects a newer GitHub Release and extracts the Windows Setup .exe URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          tag_name: 'v2.9.6.68',
          body: 'Added MaxCut Launcher and in-app update reminders.',
          html_url: 'https://github.com/leoivardomondi/maxcut-app/releases/tag/v2.9.6.68',
          assets: [
            {
              name: 'MaxCut-Setup-2.9.6.68.exe',
              browser_download_url: 'https://github.com/leoivardomondi/maxcut-app/releases/download/v2.9.6.68/MaxCut-Setup-2.9.6.68.exe',
            },
            {
              name: 'MaxCut-Setup-2.9.6.68.exe.sha256',
              browser_download_url: 'https://github.com/leoivardomondi/maxcut-app/releases/download/v2.9.6.68/MaxCut-Setup-2.9.6.68.exe.sha256',
            },
          ],
        }),
      })
    );

    const result = await checkGithubReleaseUpdate('2.9.6.67');
    expect(result.latestVersion).toBe('2.9.6.68');
    expect(result.isUpdateAvailable).toBe(true);
    expect(result.installerName).toBe('MaxCut-Setup-2.9.6.68.exe');
    expect(result.installerUrl).toContain('MaxCut-Setup-2.9.6.68.exe');
    expect(result.notes).toContain('MaxCut Launcher');
  });
});
