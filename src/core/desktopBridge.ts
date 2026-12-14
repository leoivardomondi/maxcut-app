/**
 * Native Windows WebView2 Desktop Bridge (`window.chrome.webview`)
 * Provides native Win32 Open/Save dialogs, direct in-place Ctrl+S file saving,
 * CLI file-argument loading (.mc3 double-click), and clean async close confirmation.
 * Falls back transparently when running in a standard browser.
 */

export interface DesktopSaveResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

export interface DesktopOpenResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  fileName?: string;
  content?: string;
  isBase64?: boolean;
  error?: string;
}

interface WebView2Host {
  postMessage: (message: unknown) => void;
  addEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void
  ) => void;
  removeEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void
  ) => void;
}

function getWebView(): WebView2Host | null {
  const win = window as unknown as {
    chrome?: { webview?: WebView2Host };
  };
  return win.chrome?.webview ?? null;
}

export function isDesktopHost(): boolean {
  return Boolean(getWebView()?.postMessage);
}

export function desktopReadOriginalMaxCut(browse: boolean) {
  return sendRequest<{ ok: boolean; canceled?: boolean; error?: string; files?: Record<string, string> }>(
    'readOriginalMaxCut', { browse },
  );
}

export function desktopLoadUserData() {
  return sendRequest<{ ok: boolean; data?: string | null; error?: string }>(
    'getUserData',
    {},
    15000
  );
}

export function desktopSaveUserData(data: string) {
  return sendRequest<{ ok: boolean; error?: string }>(
    'saveUserData',
    { data },
    15000
  );
}

type PendingResolver = {
  resolve: (value: unknown) => void;
  timer: number;
};

const pendingRequests = new Map<string, PendingResolver>();
let listenerAttached = false;

function ensureListener() {
  if (listenerAttached) return;
  const wv = getWebView();
  if (!wv) return;
  listenerAttached = true;

  wv.addEventListener('message', (event) => {
    let payload: Record<string, unknown> | null = null;
    if (typeof event.data === 'string') {
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
    } else if (event.data && typeof event.data === 'object') {
      payload = event.data as Record<string, unknown>;
    }
    if (!payload) return;

    const reqId = typeof payload.requestId === 'string' ? payload.requestId : null;
    if (reqId && pendingRequests.has(reqId)) {
      const entry = pendingRequests.get(reqId)!;
      window.clearTimeout(entry.timer);
      pendingRequests.delete(reqId);
      entry.resolve(payload);
    }
  });
}

function sendRequest<T>(
  action: string,
  params: Record<string, unknown> = {},
  timeoutMs = 120000
): Promise<T> {
  const wv = getWebView();
  if (!wv) {
    return Promise.resolve({ ok: false, error: 'Desktop host unavailable' } as T);
  }
  ensureListener();

  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise<T>((resolve) => {
    const timer = window.setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ ok: false, error: 'Desktop host request timed out' } as T);
    }, timeoutMs);

    pendingRequests.set(requestId, {
      resolve: (v) => resolve(v as T),
      timer,
    });

    wv.postMessage(JSON.stringify({ requestId, action, ...params }));
  });
}

export async function desktopSaveFile(
  filePath: string,
  content: string
): Promise<DesktopSaveResult> {
  return sendRequest<DesktopSaveResult>('saveFile', { filePath, content }, 15000);
}

export async function desktopSaveFileAs(
  defaultFileName: string,
  content: string,
  filter = 'MaxCut Files (*.mc3)|*.mc3|All Files (*.*)|*.*'
): Promise<DesktopSaveResult> {
  return sendRequest<DesktopSaveResult>('saveFileAs', {
    defaultFileName,
    content,
    filter,
  });
}

export function desktopOutputReport(content: string, defaultFileName: string, savePdf: boolean) {
  return sendRequest<DesktopSaveResult>('outputReport', { content, defaultFileName, savePdf });
}

export async function desktopOpenFile(
  filter = 'MaxCut Files (*.mc3;*.mcx;*.mcpack;*.json)|*.mc3;*.mcx;*.mcpack;*.json|All Files (*.*)|*.*'
): Promise<DesktopOpenResult> {
  return sendRequest<DesktopOpenResult>('openFile', { filter });
}

export async function desktopOpenFileByPath(
  filePath: string
): Promise<DesktopOpenResult> {
  return sendRequest<DesktopOpenResult>('openFilePath', { filePath }, 15000);
}

export async function desktopFindProjectFile(
  fileName: string
): Promise<{ ok: boolean; filePath?: string | null }> {
  return sendRequest<{ ok: boolean; filePath?: string | null }>('findProjectFile', { fileName }, 5000);
}

export async function desktopGetInitialFile(): Promise<DesktopOpenResult> {
  return sendRequest<DesktopOpenResult>('getInitialFile', {}, 10000);
}

export function desktopConfirmCloseReady(allowClose: boolean): void {
  const wv = getWebView();
  if (!wv) return;
  wv.postMessage(JSON.stringify({ action: 'confirmCloseReady', allowClose }));
}

export interface DesktopUpdateInfo {
  ok: boolean;
  version?: string;
  installed?: boolean;
  configured?: boolean;
  hasLauncher?: boolean;
  availableVersion?: string;
  notes?: string;
  error?: string;
}

export function desktopUpdateRequest(
  action: 'getDesktopInfo' | 'checkDesktopUpdate' | 'downloadDesktopUpdate' | 'prepareDesktopUpdate' | 'launchDesktopUpdater' | 'openDesktopLauncher'
): Promise<DesktopUpdateInfo> {
  return sendRequest<DesktopUpdateInfo>(action, {}, action === 'downloadDesktopUpdate' ? 270000 : 30000);
}

export function desktopOdooProfileRequest(profile?: string) {
  return sendRequest<{ ok: boolean; profile?: string | null; error?: string }>(
    profile === undefined ? 'getOdooProfile' : 'saveOdooProfile',
    profile === undefined ? {} : { profile },
    10000
  );
}

export interface DesktopHttpResponse {
  ok: boolean;
  status?: number;
  body?: string;
  error?: string;
}

/**
 * Optional native desktop HTTP proxy for CORS-free API calls (e.g. Odoo Online v20).
 * Uses browser fetch when running outside the desktop host.
 */
export async function desktopHttpRequest(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  headers: Record<string, string>,
  body?: string
): Promise<DesktopHttpResponse> {
  if (isDesktopHost()) {
    const res = await sendRequest<DesktopHttpResponse>(
      'httpRequest',
      { url, method, headers, body },
      30000
    );
    // Never retry a native request through fetch: a timed-out write may have
    // already committed in Odoo.
    return res;
  }

  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: method === 'GET' ? undefined : body,
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    });
    const text = await resp.text();
    return {
      ok: resp.ok,
      status: resp.status,
      body: text,
      error: resp.ok ? undefined : `HTTP ${resp.status}: ${text.slice(0, 300)}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
