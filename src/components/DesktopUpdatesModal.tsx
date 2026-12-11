import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { desktopUpdateRequest, isDesktopHost, type DesktopUpdateInfo } from '../core/desktopBridge';
import { OdooDialog } from './OdooDialog';

interface DesktopUpdatesModalProps {
  mode: 'check' | 'about';
  onClose: () => void;
  onRestart: () => void;
}

export function DesktopUpdatesModal({ mode, onClose, onRestart }: DesktopUpdatesModalProps) {
  const [info, setInfo] = useState<DesktopUpdateInfo | null>(null);
  const [busy, setBusy] = useState(isDesktopHost());
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isDesktopHost()) return;
    let active = true;
    void desktopUpdateRequest(mode === 'about' ? 'getDesktopInfo' : 'checkDesktopUpdate').then((result) => {
      if (!active) return;
      if (result.ok) setInfo(result);
      else setError(result.error || 'MaxCut could not check for updates.');
      setBusy(false);
    });
    return () => { active = false; };
  }, [mode]);

  const apply = async () => {
    setError('');
    setBusy(true);
    const result = await desktopUpdateRequest(downloaded ? 'prepareDesktopUpdate' : 'downloadDesktopUpdate');
    setBusy(false);
    if (!result.ok) setError(result.error || 'MaxCut could not prepare the update.');
    else if (downloaded) onRestart();
    else setDownloaded(true);
  };

  const version = info?.version || new URLSearchParams(window.location.search).get('appVersion');
  return (
    <OdooDialog
      title={mode === 'about' ? 'About MaxCut' : 'Check for Updates'}
      icon={<Info className="size-3.5 text-[#005a9e]" />}
      sizeClassName="w-[480px]"
      onClose={() => { if (!busy) onClose(); }}
    >
      <div className="mc-odoo-banner"><h2>MaxCut Business Edition</h2></div>
      <div className="space-y-2 overflow-auto p-3">
        {version && <p>Running version {version}</p>}
        {!isDesktopHost() && <p>Install MaxCut on Windows to use desktop updates.</p>}
        {info && mode === 'about' && <p>{info.installed ? 'Windows installation' : 'Portable desktop build'}</p>}
        {info && mode === 'check' && !info.installed && <p>Use MaxCut Setup to install this app and enable desktop updates.</p>}
        {info?.installed && !info.configured && mode === 'check' && <p>No release channel is configured. Run the next MaxCut Setup package to update.</p>}
        {info?.configured && !info.availableVersion && mode === 'check' && <p>MaxCut is up to date.</p>}
        {info?.availableVersion && (
          <div className="space-y-2">
            <p><strong>Version {info.availableVersion} available</strong></p>
            {info.notes && <p className="max-h-48 overflow-auto whitespace-pre-wrap border border-[#b8b8b8] bg-white p-2">{info.notes}</p>}
            {downloaded && <p>The update is ready. Save any open jobs before restarting.</p>}
          </div>
        )}
        {busy && <p role="status">{info ? (downloaded ? 'Preparing the update…' : 'Downloading and verifying the update…') : 'Checking MaxCut…'}</p>}
        {error && <p role="alert" className="text-[#991b1b]">{error}</p>}
      </div>
      <div className="mc-odoo-footer justify-end">
        {info?.availableVersion && <button type="button" disabled={busy} className="mc-odoo-button mc-odoo-button-primary" onClick={() => void apply()}>{downloaded ? 'Install and Restart' : 'Download Update'}</button>}
        <button type="button" disabled={busy} className="mc-odoo-button min-w-[74px]" onClick={onClose}>{info?.availableVersion ? 'Later' : 'Close'}</button>
      </div>
    </OdooDialog>
  );
}
