import { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { desktopUpdateRequest, isDesktopHost, type DesktopUpdateInfo } from '../core/desktopBridge';
import {
  checkGithubReleaseUpdate,
  GITHUB_LATEST_RELEASE_PAGE,
  setSkippedUpdateVersion,
  type GithubReleaseCheckResult,
} from '../core/githubUpdates';
import { MaxCutLogo } from './MaxCutLogo';
import { OdooDialog } from './OdooDialog';

interface DesktopUpdatesModalProps {
  mode: 'check' | 'about';
  initialGithubUpdate?: GithubReleaseCheckResult | null;
  onClose: () => void;
  onRestart: () => void;
}

export function DesktopUpdatesModal({
  mode,
  initialGithubUpdate = null,
  onClose,
  onRestart,
}: DesktopUpdatesModalProps) {
  const [info, setInfo] = useState<DesktopUpdateInfo | null>(null);
  const [githubUpdate, setGithubUpdate] = useState<GithubReleaseCheckResult | null>(initialGithubUpdate);
  const [busy, setBusy] = useState(true);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const run = async () => {
      let currentVersion = new URLSearchParams(window.location.search).get('appVersion') || '';
      let desktopInfo: DesktopUpdateInfo | null = null;
      if (isDesktopHost()) {
        const result = await desktopUpdateRequest(mode === 'about' ? 'getDesktopInfo' : 'checkDesktopUpdate');
        if (!active) return;
        if (result.ok) {
          desktopInfo = result;
          setInfo(result);
          if (result.version) currentVersion = result.version;
        } else if (mode === 'about') {
          setError(result.error || 'Could not read desktop version information.');
        }
      }

      if (mode === 'check' && (!desktopInfo?.configured || !desktopInfo?.availableVersion)) {
        if (initialGithubUpdate) {
          setGithubUpdate(initialGithubUpdate);
        } else {
          try {
            const gh = await checkGithubReleaseUpdate(currentVersion);
            if (!active) return;
            setGithubUpdate(gh);
          } catch (err) {
            if (!active) return;
            if (!desktopInfo?.configured) {
              setError(err instanceof Error ? err.message : 'Could not check GitHub for updates.');
            }
          }
        }
      }

      if (active) setBusy(false);
    };

    void run();
    return () => { active = false; };
  }, [mode, initialGithubUpdate]);

  const applySignedUpdate = async () => {
    setError('');
    setBusy(true);
    const result = await desktopUpdateRequest(downloaded ? 'prepareDesktopUpdate' : 'downloadDesktopUpdate');
    setBusy(false);
    if (!result.ok) setError(result.error || 'MaxCut could not prepare the update.');
    else if (downloaded) onRestart();
    else setDownloaded(true);
  };

  const launchUpdater = async () => {
    setError('');
    setBusy(true);
    const result = await desktopUpdateRequest('launchDesktopUpdater');
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'Could not start MaxCut Launcher.');
      return;
    }
    onRestart();
  };

  const openLauncher = async () => {
    setError('');
    setBusy(true);
    const result = await desktopUpdateRequest('openDesktopLauncher');
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'Could not open MaxCut Launcher.');
    }
  };

  const openDownloadInBrowser = () => {
    const url = githubUpdate?.installerUrl || githubUpdate?.releaseUrl || GITHUB_LATEST_RELEASE_PAGE;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const version = info?.version || new URLSearchParams(window.location.search).get('appVersion') || '2.9.6';
  const signedAvailable = Boolean(info?.configured && info?.availableVersion);
  const githubAvailable = Boolean(!signedAvailable && githubUpdate?.isUpdateAvailable);
  const hasAnyUpdate = signedAvailable || githubAvailable;
  const availableVersion = signedAvailable ? info?.availableVersion : githubUpdate?.latestVersion;
  const releaseNotes = signedAvailable ? info?.notes : githubUpdate?.notes;

  return (
    <OdooDialog
      title={mode === 'about' ? 'About MaxCut' : hasAnyUpdate ? 'Update Available' : 'Check for Updates'}
      icon={<MaxCutLogo size={16} className="w-4 h-4 rounded-[1px]" />}
      sizeClassName="w-[500px] max-w-[94vw]"
      onClose={() => { if (!busy) onClose(); }}
    >
      <div className="mc-odoo-banner">
        <h2>{hasAnyUpdate ? `MaxCut ${availableVersion} Available` : 'MaxCut Business Edition'}</h2>
      </div>
      <div className="space-y-2.5 overflow-auto p-3.5 text-[12px]">
        <div className="flex items-center justify-between text-[#333]">
          <span>Installed version: <strong>{version}</strong></span>
          {githubUpdate?.latestVersion && mode === 'check' && (
            <span className="text-[#555]">Latest on GitHub: <strong>{githubUpdate.latestVersion}</strong></span>
          )}
        </div>

        {info && mode === 'about' && (
          <p className="text-[#444]">
            {info.installed ? 'Windows Desktop Installation (with MaxCut Launcher)' : 'Portable Desktop Build'}
          </p>
        )}

        {mode === 'check' && !busy && !hasAnyUpdate && !error && (
          <p className="text-[#166534] font-medium">MaxCut is up to date.</p>
        )}

        {hasAnyUpdate && (
          <div className="space-y-2">
            <p className="text-[#111]">
              A newer version of MaxCut (<strong>v{availableVersion}</strong>) is ready to install.
            </p>
            {releaseNotes && (
              <div className="max-h-48 overflow-auto whitespace-pre-wrap border border-[#b8b8b8] bg-white p-2.5 text-[11.5px] leading-relaxed text-[#222]">
                {releaseNotes}
              </div>
            )}
            {signedAvailable && downloaded && (
              <p className="text-[#005a9e]">The update is ready. Save any open jobs before restarting.</p>
            )}
            {githubAvailable && info?.hasLauncher && (
              <p className="text-[#444] text-[11px]">
                Clicking <strong>Update via Launcher</strong> will close MaxCut, download and verify the SHA-256 checksum from GitHub, install v{availableVersion}, and reopen MaxCut automatically.
              </p>
            )}
          </div>
        )}

        {busy && (
          <p role="status" className="text-[#444] flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#005a9e]" />
            <span>
              {info && signedAvailable
                ? (downloaded ? 'Preparing the update…' : 'Downloading and verifying the update…')
                : 'Checking GitHub Releases…'}
            </span>
          </p>
        )}

        {error && <p role="alert" className="text-[#991b1b]">{error}</p>}
      </div>

      <div className="mc-odoo-footer justify-between">
        <div>
          {githubAvailable && githubUpdate?.latestVersion && (
            <button
              type="button"
              disabled={busy}
              className="text-[11px] text-[#555] hover:underline cursor-pointer"
              onClick={() => {
                setSkippedUpdateVersion(githubUpdate.latestVersion);
                onClose();
              }}
            >
              Skip this version
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {signedAvailable && (
            <button
              type="button"
              disabled={busy}
              className="mc-odoo-button mc-odoo-button-primary"
              onClick={() => void applySignedUpdate()}
            >
              {downloaded ? 'Install and Restart' : 'Download Update'}
            </button>
          )}
          {githubAvailable && info?.hasLauncher && (
            <button
              type="button"
              disabled={busy}
              className="mc-odoo-button mc-odoo-button-primary"
              onClick={() => void launchUpdater()}
            >
              <Download className="w-3.5 h-3.5" />
              Update via Launcher
            </button>
          )}
          {!githubAvailable && info?.hasLauncher && (
            <button
              type="button"
              disabled={busy}
              className="mc-odoo-button"
              onClick={() => void openLauncher()}
            >
              Open Launcher
            </button>
          )}
          {githubAvailable && !info?.hasLauncher && (
            <button
              type="button"
              disabled={busy}
              className="mc-odoo-button mc-odoo-button-primary"
              onClick={openDownloadInBrowser}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Download Installer
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className="mc-odoo-button min-w-[74px]"
            onClick={onClose}
          >
            {hasAnyUpdate ? 'Later' : 'Close'}
          </button>
        </div>
      </div>
    </OdooDialog>
  );
}
