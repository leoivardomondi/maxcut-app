import { desktopHttpRequest, isDesktopHost } from './desktopBridge';

export const GITHUB_REPO_OWNER = 'leoivardomondi';
export const GITHUB_REPO_NAME = 'maxcut-app';
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_LATEST_RELEASE_PAGE = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

const LAST_CHECKED_KEY = 'maxcut_update_last_checked_v1';
const SKIPPED_VERSION_KEY = 'maxcut_update_skipped_version_v1';
const AUTO_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface GithubReleaseCheckResult {
  latestVersion: string;
  isUpdateAvailable: boolean;
  notes: string;
  releaseUrl: string;
  installerName?: string;
  installerUrl?: string;
}

interface GithubReleaseApiResponse {
  tag_name?: string;
  body?: string;
  html_url?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
  }>;
}

export function normalizeVersion(raw: string | null | undefined): string {
  return String(raw || '').trim().replace(/^v/i, '');
}

export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersion(a).split('.').map((part) => Number.parseInt(part, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((part) => Number.parseInt(part, 10) || 0);
  const len = Math.max(pa.length, pb.length, 4);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function getSkippedUpdateVersion(): string {
  try {
    return localStorage.getItem(SKIPPED_VERSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setSkippedUpdateVersion(version: string): void {
  try {
    if (version) localStorage.setItem(SKIPPED_VERSION_KEY, normalizeVersion(version));
    else localStorage.removeItem(SKIPPED_VERSION_KEY);
  } catch {
    // Ignore storage failures in restricted environments.
  }
}

export function shouldRunAutoUpdateCheck(now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(LAST_CHECKED_KEY);
    if (!raw) return true;
    const last = Number(raw);
    return !Number.isFinite(last) || now - last >= AUTO_CHECK_INTERVAL_MS;
  } catch {
    return true;
  }
}

export function markAutoUpdateChecked(now = Date.now()): void {
  try {
    localStorage.setItem(LAST_CHECKED_KEY, String(now));
  } catch {
    // Ignore storage failures.
  }
}

export async function checkGithubReleaseUpdate(
  currentVersion: string
): Promise<GithubReleaseCheckResult> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MaxCut-Desktop/2.9.6',
  };

  let payload: GithubReleaseApiResponse;
  if (typeof window !== 'undefined' && isDesktopHost()) {
    const res = await desktopHttpRequest(GITHUB_LATEST_RELEASE_API, 'GET', headers);
    if (!res.ok || !res.body) {
      throw new Error(res.error || 'Could not reach GitHub Releases.');
    }
    payload = JSON.parse(res.body) as GithubReleaseApiResponse;
  } else {
    const res = await fetch(GITHUB_LATEST_RELEASE_API, { headers });
    if (!res.ok) {
      throw new Error(`GitHub Releases returned HTTP ${res.status}.`);
    }
    payload = (await res.json()) as GithubReleaseApiResponse;
  }

  const latestVersion = normalizeVersion(payload.tag_name);
  if (!latestVersion) {
    throw new Error('GitHub latest release did not contain a valid version tag.');
  }

  const installerAsset = (payload.assets || []).find(
    (asset) =>
      typeof asset.name === 'string' &&
      /^MaxCut-Setup-.*\.exe$/i.test(asset.name) &&
      typeof asset.browser_download_url === 'string'
  );

  const isUpdateAvailable = Boolean(currentVersion && compareVersions(latestVersion, currentVersion) > 0);
  return {
    latestVersion,
    isUpdateAvailable,
    notes: (payload.body || '').trim(),
    releaseUrl: payload.html_url || GITHUB_LATEST_RELEASE_PAGE,
    installerName: installerAsset?.name,
    installerUrl: installerAsset?.browser_download_url,
  };
}
