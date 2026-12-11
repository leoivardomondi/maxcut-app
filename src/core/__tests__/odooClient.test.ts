import { describe, expect, it, vi } from 'vitest';
import { desktopHttpRequest } from '../desktopBridge';
import { createOdooQuotation, fetchOdooQuotationTemplates, normalizeOdooConnection, pushOdooOrderLines, searchOdooQuotationCustomers, testOdooConnection } from '../odooClient';
import type { OdooAddonSettings } from '../types';

vi.mock('../desktopBridge', () => ({ desktopHttpRequest: vi.fn() }));

describe('Odoo connection settings', () => {
  it('uses the canonical Odoo Online host and infers the database from it', async () => {
    const request = vi.mocked(desktopHttpRequest);
    request.mockResolvedValueOnce({ ok: true, body: '[{"id":1,"name":"Example Workshop"}]' });
    const cfg = {
      apiMode: 'json2',
      apiKey: 'test-key',
      serverUrl: 'https://www.workshop.odoo.com/',
      database: 'workshop.odoo.com',
    } as OdooAddonSettings;

    expect(await testOdooConnection(cfg)).toMatchObject({ ok: true, companyName: 'Example Workshop' });
    expect(request).toHaveBeenCalledWith(
      'https://workshop.odoo.com/json/2/res.company/search_read',
      'POST',
      { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' },
      expect.any(String)
    );
  });

  it('preserves custom server addresses and explicit database names', () => {
    const config = { apiMode: 'json2', serverUrl: 'https://www.example.com/erp', database: 'workshop-production' } as const;
    expect(normalizeOdooConnection(config)).toEqual({ serverUrl: config.serverUrl, database: config.database });
    expect(normalizeOdooConnection({ ...config, apiMode: 'jsonrpc', database: 'workshop.odoo.com' }).database)
      .toBe('workshop.odoo.com');
  });
});

describe('Odoo quotation templates', () => {
  const cfg = { apiMode: 'json2', serverUrl: 'https://workshop.odoo.com', apiKey: 'test-key', database: '' } as OdooAddonSettings;
  const template = { id: 5, name: 'Workshop Quotation', sale_order_template_line_ids: [21, 22] };
  const response = (value: unknown) => ({ ok: true, body: JSON.stringify(value) });
  const request = vi.mocked(desktopHttpRequest);

  it('looks up a quotation customer by name without downloading contact details', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ id: 12, name: 'Example Customer' }]));
    expect(await searchOdooQuotationCustomers(cfg, ' ')).toEqual([]);
    expect(request).not.toHaveBeenCalled();
    expect(await searchOdooQuotationCustomers(cfg, ' Example ')).toEqual([{ id: 12, name: 'Example Customer' }]);
    const [url, method, , body] = request.mock.calls[0];
    expect(url).toMatch(/\/res\.partner\/search_read$/);
    expect(method).toBe('POST');
    expect(JSON.parse(body || '{}')).toMatchObject({
      domain: [['active', '=', true], ['name', 'ilike', 'Example']], fields: ['id', 'name'], limit: 25,
    });
  });

  it('lists quotation templates for the active company, excluding section templates', async () => {
    request.mockReset().mockResolvedValueOnce(response({ template_type: { type: 'selection' } }))
      .mockResolvedValueOnce(response({ company_id: 2 })).mockResolvedValueOnce(response([template]));
    expect(await fetchOdooQuotationTemplates(cfg)).toEqual([template]);
    const query = JSON.parse(request.mock.calls[2][3] || '{}');
    expect(query.domain).toEqual([['template_type', '=', 'quotation'], '|', ['company_id', '=', false], ['company_id', '=', 2]]);
  });

  it('saves native template lines on the draft without overwriting Odoo terms or totals', async () => {
    request.mockReset().mockImplementation(async (url, _, __, body) => {
      const args = JSON.parse(body || '{}');
      if (url.endsWith('/sale.order.line/fields_get')) return response({ product_id: {}, tax_ids: {}, sequence: {}, name: {}, display_type: {} });
      if (url.endsWith('/sale.order/fields_get')) return response({});
      if (url.endsWith('/sale.order/onchange')) {
        expect(args).toMatchObject({ ids: [], field_names: [], values: { partner_id: 12, sale_order_template_id: 5 } });
        return response({ value: { order_line: [
          [0, 'virtual_1', { display_type: 'line_section', name: 'Template items', sequence: -99 }],
          [0, 'virtual_2', { product_id: { id: 7 }, tax_ids: [[4, 3, {}]], sequence: 20 }],
        ] } });
      }
      if (url.endsWith('/sale.order/web_save')) {
        expect(args.vals).toEqual({ partner_id: 12, sale_order_template_id: 5, client_order_ref: 'MC-01', order_line: [
          [0, 0, { display_type: 'line_section', name: 'Template items', sequence: -99 }],
          [0, 0, { product_id: 7, tax_ids: [[6, 0, [3]]], sequence: 20 }],
        ] });
        return response([{ id: 29, name: 'S00029', state: 'draft', partner_id: { id: 12, display_name: 'Customer' } }]);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const order = await createOdooQuotation(cfg, { partnerId: 12, template, clientOrderRef: 'MC-01' });
    expect(order).toMatchObject({ id: 29, name: 'S00029', templateName: template.name, state: 'draft' });
  });

  it('stops before creating a draft if Odoo does not supply its template lines', async () => {
    request.mockReset().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ value: {} }));
    await expect(createOdooQuotation(cfg, { partnerId: 12, template })).rejects.toThrow('Odoo did not apply all template lines');
    expect(request.mock.calls.some(([url]) => url.endsWith('/web_save'))).toBe(false);
  });

  it('adds or replaces only the MaxCut section on a template quotation', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ id: 4, sequence: 20, product_id: [7, 'Template product'] }, { id: 5, sequence: 30 }]))
      .mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response([{ id: 4 }, { id: 6 }, { id: 7 }]));
    const result = await pushOdooOrderLines(cfg, {
      orderId: 29, lines: [{ product_id: 8, name: 'Cutting', product_uom_qty: 4 }],
      replaceLineIds: [5], templateSection: { knownMaxCutLineIds: [5] },
    });
    expect(JSON.parse(request.mock.calls[1][3] || '{}').vals.order_line).toEqual([
      [2, 5, 0],
      [0, 0, { display_type: 'line_section', name: 'MaxCut Job Summary', sequence: 40 }],
      [0, 0, { name: 'Cutting', product_id: 8, product_uom_qty: 4, sequence: 50 }],
    ]);
    expect(result.createdLineIds).toEqual([6, 7]);
  });

  it('asks for review before sending a product already on a template or manual line', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ id: 4, sequence: 20, product_id: [7, 'Cutting'] }]));
    await expect(pushOdooOrderLines(cfg, {
      orderId: 29, lines: [{ product_id: 7, name: 'Cutting', product_uom_qty: 4 }],
      templateSection: { knownMaxCutLineIds: [] },
    })).rejects.toThrow('The quotation already contains Cutting');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
