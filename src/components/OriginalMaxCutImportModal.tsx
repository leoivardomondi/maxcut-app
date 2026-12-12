import { useEffect, useState } from 'react';
import { desktopReadOriginalMaxCut } from '../core/desktopBridge';
import { readOriginalMaxCut } from '../core/originalMaxCutImport';

export type OriginalMaxCutData = ReturnType<typeof readOriginalMaxCut>;

export function OriginalMaxCutImportModal({ onClose, onImport }: {
  onClose: () => void;
  onImport: (data: OriginalMaxCutData, includeSettings: boolean) => void;
}) {
  const [preview, setPreview] = useState<OriginalMaxCutData>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [includeSettings, setIncludeSettings] = useState(true);

  async function scan(browse: boolean) {
    setBusy(true);
    setStatus('');
    try {
      const result = await desktopReadOriginalMaxCut(browse);
      if (result.canceled) return;
      if (!result.ok || !result.files) throw new Error(result.error || 'Could not read original MaxCut data.');
      setPreview(readOriginalMaxCut(result.files));
    } catch (error) {
      setPreview(undefined);
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void scan(false); }, []);

  const counts = preview ? [
    ['Sheet materials', preview.materials.length],
    ['Edging materials', preview.edgingMaterials.length],
    ['Hardware', preview.hardware.length],
    ['Labour resources', preview.labour.length],
    ['Customers', preview.customers.length],
    ['Library entries', preview.library.length],
  ] as const : [];
  const canImport = counts.some(([, count]) => count > 0) || (preview?.hasSettings && includeSettings);
  const button = 'rounded border border-slate-400 px-3 py-1.5 hover:bg-slate-100 disabled:opacity-40';

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/35">
      <section role="dialog" aria-modal="true" aria-labelledby="original-maxcut-title" data-original-maxcut-import
        className="max-h-[90vh] w-[min(96vw,500px)] overflow-y-auto rounded-md border border-slate-300 bg-white p-5 text-[13px] text-slate-900 shadow-xl">
        <h2 id="original-maxcut-title" className="mb-3 text-lg font-semibold">Import from Original MaxCut</h2>
        <p className="mb-3">Review the data found on this PC. Entries with matching IDs will be updated.</p>
        {busy && <p role="status">Reading original MaxCut data…</p>}
        {status && <p role="alert" className="mb-3 text-red-700">{status}</p>}
        {preview && (
          <>
            <dl className="mb-3 grid grid-cols-[1fr_auto] gap-1 rounded bg-slate-100 px-3 py-2">
              {counts.map(([label, count]) => <div key={label} className="contents">
                <dt>{label}</dt><dd>{count}</dd>
              </div>)}
            </dl>
            <label className="mb-3 flex items-center gap-2">
              <input type="checkbox" checked={includeSettings && preview.hasSettings} disabled={!preview.hasSettings}
                onChange={event => setIncludeSettings(event.target.checked)} />
              Apply supported MaxCut settings
            </label>
            {preview.warnings.length > 0 && (
              <ul className="mb-3 list-disc space-y-1 pl-5 text-amber-900">
                {preview.warnings.map(warning => <li key={warning}>{warning}</li>)}
              </ul>
            )}
          </>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => void scan(true)}>Choose Folder</button>
          <button type="button" className={button} onClick={onClose}>Cancel</button>
          <button type="button" disabled={busy || !canImport || !preview}
            className="rounded bg-sky-700 px-3 py-1.5 text-white hover:bg-sky-800 disabled:opacity-40"
            onClick={() => { if (preview) onImport(preview, includeSettings); }}>Import</button>
        </div>
      </section>
    </div>
  );
}
