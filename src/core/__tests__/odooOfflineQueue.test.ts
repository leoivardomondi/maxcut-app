import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enqueueOdooOfflineAction,
  isLikelyOfflineError,
  loadOdooOfflineQueue,
  removeOdooOfflineAction,
} from '../odooOfflineQueue';

describe('odooOfflineQueue', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });

  it('detects common offline and DNS/network errors', () => {
    expect(isLikelyOfflineError(new Error('Failed to fetch'))).toBe(true);
    expect(isLikelyOfflineError(new Error('The remote name could not be resolved'))).toBe(true);
    expect(isLikelyOfflineError(new Error('ERR_INTERNET_DISCONNECTED'))).toBe(true);
    expect(isLikelyOfflineError(new Error('Select an Odoo customer.'))).toBe(false);
  });

  it('persists queued draft quotation actions and removes them cleanly', () => {
    expect(loadOdooOfflineQueue()).toEqual([]);
    const queued = enqueueOdooOfflineAction({
      id: 'q-1',
      kind: 'create_draft_quotation',
      createdAt: '2026-12-14T00:00:00Z',
      jobLabel: 'Kitchen Job',
      partnerId: 42,
      partnerName: 'DEMO 2',
      lines: [{ product_id: 10, name: 'White MDF 18mm', product_uom_qty: 5, price_unit: 3650 }],
    });
    expect(queued).toHaveLength(1);
    expect(loadOdooOfflineQueue()[0].id).toBe('q-1');
    expect(removeOdooOfflineAction('q-1')).toEqual([]);
  });
});
