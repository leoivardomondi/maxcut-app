import { beforeEach, describe, expect, it, vi } from 'vitest';
import { desktopHttpRequest } from '../desktopBridge';
import { auditOdooQuantities } from '../odooQuantityAudit';
import type { QuantityRequirement } from '../odooQuantityAudit';
import type { OdooAddonSettings } from '../types';

vi.mock('../desktopBridge', () => ({ desktopHttpRequest: vi.fn() }));

const request = vi.mocked(desktopHttpRequest);
const cfg = { apiMode: 'json2', serverUrl: 'https://example.odoo.com', apiKey: 'test-key' } as OdooAddonSettings;
const link = { orderId: 101, orderName: 'S02182' };
const requirements: QuantityRequirement[] = [
  { kind: 'board', name: 'Backer White 3mm', quantity: 15 },
  { kind: 'edging', name: 'Dark Grey 1mm', quantity: 35.5 },
];

function mockOdoo({ sheets = 5, edging = 50, edgingUnit = 'm', noPo = false, purchaseError = false, noteError = false,
  companyId = 1, poPrefix = 'P', notes = new Map<number, string>(), orderState = 'sale',
  soBoards = 15, soCutting = null }: {
  sheets?: number;
  edging?: number | null;
  edgingUnit?: string;
  noPo?: boolean;
  purchaseError?: boolean;
  noteError?: boolean;
  companyId?: number;
  poPrefix?: string;
  notes?: Map<number, string>;
  orderState?: string;
  soBoards?: number | null;
  soCutting?: number | null;
} = {}) {
  request.mockImplementation(async (url, _method, _headers, body) => {
    const [model, method] = url.split('/').slice(-2);
    const payload = JSON.parse(body || '{}');
    const response = (value: unknown) => ({ ok: true, body: JSON.stringify(value) });
    if (method === 'message_post') {
      expect(model).toBe('purchase.order');
      expect(payload).toMatchObject({ message_type: 'comment', subtype_xmlid: 'mail.mt_note', body_is_html: true });
      if (noteError) return { ok: false, error: 'PO chatter access denied' };
      notes.set(payload.ids[0], payload.body);
      return response(123);
    }
    if (method === 'fields_get') {
      const supported: Record<string, string[]> = {
        'mrp.production': [], 'purchase.order.line': ['uom_id'], 'sale.order.line': ['product_uom_id'],
        'uom.uom': ['relative_uom_id', 'relative_factor'],
      };
      return response(Object.fromEntries(supported[model].map((field) => [field, { type: 'many2one' }])));
    }
    expect(method).toBe('search_read');
    switch (model) {
      case 'sale.order':
        return response([{ id: 101, name: 'S02182', state: orderState, company_id: [companyId, 'Test Company'] }]);
      case 'mrp.production':
        return response([{ name: 'WH/MO/05412', origin: 'S02182' }]);
      case 'purchase.order':
        expect(payload.domain).toContainEqual(['state', 'in', ['purchase', 'done']]);
        expect(payload.domain).toContainEqual(['origin', 'ilike', 'WH/MO/05412']);
        if (purchaseError) return { ok: false, error: 'Purchase order access denied' };
        return response(noPo ? [] : [
          { id: 1, name: `${poPrefix}001`, origin: 'S02182:WH/MO/05412' },
          { id: 2, name: `${poPrefix}002`, origin: 'WH/MO/05412' },
          { id: 3, name: 'P003', origin: 'S021820' },
        ]);
      case 'purchase.order.line':
        expect(payload.domain).toContainEqual(['order_id', 'in', [1, 2]]);
        expect(payload.fields).toContain('uom_id');
        return response([
          { id: 1, product_id: [1, 'Backer White 3mm'], product_qty: 10, uom_id: [1, 'Units'] },
          { id: 2, product_id: [1, 'Backer White 3mm'], product_qty: sheets, uom_id: [1, 'Units'] },
          { id: 3, product_id: [2, 'Edge Banding Service Dark Grey'], product_qty: 100, uom_id: [2, 'm'] },
        ]);
      case 'sale.order.line': {
        const soLines = [
          ...(soBoards === null ? [] : [
            { id: 10, product_id: [1, 'Backer White 3mm'], product_uom_qty: soBoards, product_uom_id: [1, 'Piece'] },
          ]),
          ...(soCutting === null ? [] : [
            { id: 11, product_id: [4, 'Cutting Backer White 3mm'], product_uom_qty: soCutting, product_uom_id: [30, 'Panel'] },
          ]),
          ...(edging === null ? [] : [
            { id: 4, product_id: [2, 'Edge Banding Service Dark Grey'], product_uom_qty: edging, product_uom_id: [2, edgingUnit] },
            { id: 5, product_id: [3, 'Edge Banding Service Dark Grey 36mm'], product_uom_qty: 100, product_uom_id: [3, 'm'] },
          ]),
        ];
        return response(soLines);
      }
      case 'product.product':
        return response([
          { id: 1, name: 'Backer White 3mm', type: 'consu', categ_id: [10, 'Goods / Boards'] },
          { id: 2, name: 'Edge Banding Service Dark Grey', type: 'service', categ_id: [11, 'Services / Edging services'] },
          { id: 3, name: 'Edge Banding Service Dark Grey 36mm', type: 'service', categ_id: [11, 'Services / Edging services'] },
          { id: 4, name: 'Cutting Backer White 3mm', type: 'consu', categ_id: [6, 'Services / Cutting'] },
        ].filter((product) => payload.domain[0][2].includes(product.id)));
      case 'uom.uom':
        return response(edgingUnit === 'Pack of 5 m' && payload.domain[0][2].includes(2)
          ? [{ id: 2, name: edgingUnit, relative_factor: 5, relative_uom_id: [3, 'm'] }]
          : []);
      case 'mail.message': {
        expect(payload.domain).toContainEqual(['model', '=', 'purchase.order']);
        expect(payload.domain).toContainEqual(['subject', '=', 'From MaxCut | Board quantity audit | S02182']);
        const note = notes.get(payload.domain[1][2]);
        return response(note ? [{ body: note }] : []);
      }
      default:
        throw new Error(`Unexpected Odoo call: ${url}`);
    }
  });
}

describe('MaxCut Odoo quantity audit', () => {
  beforeEach(() => {
    request.mockReset();
  });

  it('sums confirmed POs linked by SO or MO and accepts an SO edging surplus', async () => {
    mockOdoo();
    const result = await auditOdooQuantities(cfg, link, requirements);
    expect(result.purchaseOrders).toEqual(['P001', 'P002']);
    expect(result.rows).toMatchObject([
      { ordered: 15, difference: 0, result: 'pass' },
      { ordered: 50, difference: 14.5, result: 'pass' },
    ]);
  });

  it.each([[4, 'short'], [6, 'excess']] as const)('flags board mismatches and ignores PO and wrong-width edging', async (sheets, result) => {
    mockOdoo({ sheets, edging: 20 });
    const audit = await auditOdooQuantities(cfg, link, requirements);
    expect(audit.rows).toMatchObject([{ ordered: 10 + sheets, result }, { ordered: 20, difference: -15.5, result: 'short' }]);
  });

  it('reports missing SO edging independently of whether a PO exists', async () => {
    mockOdoo({ noPo: true, edging: null });
    const { rows } = await auditOdooQuantities(cfg, link, requirements);
    expect(rows).toMatchObject([{ ordered: 0, result: 'short' }, { ordered: 0, difference: -35.5, result: 'short' }]);
  });

  it('converts the configured sales unit and preserves the fractional metre requirement', async () => {
    mockOdoo({ edging: 7, edgingUnit: 'Pack of 5 m' });
    const { rows } = await auditOdooQuantities(cfg, link, requirements);
    expect(rows[1]).toMatchObject({ ordered: 35, difference: -0.5, result: 'short' });
  });

  it('marks unreadable POs and incompatible sales units as unverified', async () => {
    mockOdoo({ purchaseError: true, edgingUnit: 'kg' });
    const { rows } = await auditOdooQuantities(cfg, link, requirements);
    expect(rows).toMatchObject([
      { ordered: null, issue: 'Purchase order access denied', result: 'unverified' },
      { ordered: null, issue: 'Cannot verify quantity in kg.', result: 'unverified' },
    ]);
    expect(request.mock.calls.some(([url]) => url.endsWith('/message_post'))).toBe(false);
  });

  it('logs board matches and discrepancies on POs only and skips an unchanged note', async () => {
    const notes = new Map<number, string>();
    mockOdoo({ edging: 20, notes });
    const first = await auditOdooQuantities(cfg, link, requirements);
    expect(first.purchaseOrderNotes.map((note) => note.status)).toEqual(['posted', 'posted']);
    expect(notes.get(1)).toContain('Procurement Match Confirmed');
    expect(notes.get(1)).toContain('15 sheets required, 15 sheets ordered');
    expect(notes.get(1)).toContain('From MaxCut');
    expect(notes.get(1)).not.toContain('Dark Grey');

    const repeated = await auditOdooQuantities(cfg, link, requirements);
    expect(repeated.purchaseOrderNotes.map((note) => note.status)).toEqual(['existing', 'existing']);
    expect(request.mock.calls.filter(([url]) => url.endsWith('/message_post'))).toHaveLength(2);

    mockOdoo({ sheets: 6, notes });
    await auditOdooQuantities(cfg, link, requirements);
    expect(notes.get(1)).toContain('Job Summary Procurement Mismatch Alert');
    expect(notes.get(1)).toContain('excess of 1 sheets');
    expect(notes.get(1)).toContain('Please provide written clarification');
  });

  it.each([{ companyId: 3 }, { poPrefix: 'VA/' }])('skips note posting for excluded POs (%j)', async (options) => {
    mockOdoo(options);
    const { purchaseOrderNotes } = await auditOdooQuantities(cfg, link, requirements);
    expect(purchaseOrderNotes).toEqual([]);
    expect(request.mock.calls.some(([url]) => url.endsWith('/message_post'))).toBe(false);
  });

  it('reports a PO chatter failure alongside the completed quantity check', async () => {
    mockOdoo({ noteError: true });
    const { rows, purchaseOrderNotes } = await auditOdooQuantities(cfg, link, requirements);
    expect(rows[0].result).toBe('pass');
    expect(purchaseOrderNotes).toMatchObject([{ status: 'failed', error: 'PO chatter access denied' }, { status: 'failed' }]);
  });

  it('checks draft Sales Order lines directly without querying Purchase Orders', async () => {
    mockOdoo({ orderState: 'draft', soBoards: 15, edging: 40 });
    const result = await auditOdooQuantities(cfg, link, requirements);
    expect(result.purchaseOrders).toEqual([]);
    expect(result.purchaseOrderNotes).toEqual([]);
    expect(request.mock.calls.some(([url]) => url.includes('purchase.order'))).toBe(false);
    expect(result.rows).toMatchObject([
      { kind: 'board', ordered: 15, difference: 0, result: 'pass', source: 'Sales order (draft)' },
      { kind: 'edging', ordered: 40, difference: 4.5, result: 'pass', source: 'Sales order' },
    ]);
  });

  it('checks Cutting Services on confirmed Sales Orders with no Goods / Boards lines instead of Purchase Orders', async () => {
    mockOdoo({ orderState: 'sale', soBoards: null, soCutting: 15, edging: 40 });
    const result = await auditOdooQuantities(cfg, link, requirements);
    expect(result.purchaseOrders).toEqual([]);
    expect(result.purchaseOrderNotes).toEqual([]);
    expect(request.mock.calls.some(([url]) => url.includes('purchase.order'))).toBe(false);
    expect(result.rows[0]).toMatchObject({
      kind: 'board',
      ordered: 15,
      difference: 0,
      result: 'pass',
      source: 'Sales order (cutting)',
    });
    expect(result.rows[1]).toMatchObject({ kind: 'edging', ordered: 40, result: 'pass' });

    mockOdoo({ orderState: 'sale', soBoards: null, soCutting: 12, edging: 40 });
    const shortRes = await auditOdooQuantities(cfg, link, requirements);
    expect(shortRes.rows[0]).toMatchObject({
      kind: 'board',
      ordered: 12,
      difference: -3,
      result: 'short',
      source: 'Sales order (cutting)',
    });
  });

  it('allows the 1-sheet offcut exception ONLY when allowOffcut is true, required >= 2, ordered == required - 1, and last layout wastage > 50%', async () => {
    mockOdoo({ sheets: 4, edging: 40 });
    const passRes = await auditOdooQuantities(
      cfg,
      link,
      [{ kind: 'board', name: 'Backer White 3mm', quantity: 15, lastLayoutWastePercent: 62 }],
      { allowOffcut: true }
    );
    expect(passRes.rows[0]).toMatchObject({ ordered: 14, difference: -1, result: 'pass', offcutException: true });

    mockOdoo({ sheets: 4, edging: 40 });
    const lowWasteRes = await auditOdooQuantities(
      cfg,
      link,
      [{ kind: 'board', name: 'Backer White 3mm', quantity: 15, lastLayoutWastePercent: 45 }],
      { allowOffcut: true }
    );
    expect(lowWasteRes.rows[0]).toMatchObject({ ordered: 14, difference: -1, result: 'short' });
    expect(lowWasteRes.rows[0].offcutException).toBeUndefined();

    mockOdoo({ sheets: 3, edging: 40 });
    const twoShortRes = await auditOdooQuantities(
      cfg,
      link,
      [{ kind: 'board', name: 'Backer White 3mm', quantity: 15, lastLayoutWastePercent: 75 }],
      { allowOffcut: true }
    );
    expect(twoShortRes.rows[0]).toMatchObject({ ordered: 13, difference: -2, result: 'short' });

    mockOdoo({ noPo: true, edging: 40 });
    const singleSheetRes = await auditOdooQuantities(
      cfg,
      link,
      [{ kind: 'board', name: 'Backer White 3mm', quantity: 1, lastLayoutWastePercent: 80 }],
      { allowOffcut: true }
    );
    expect(singleSheetRes.rows[0]).toMatchObject({ ordered: 0, difference: -1, result: 'short' });
  });
});
