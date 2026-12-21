import { describe, expect, it, vi } from 'vitest';
import { desktopHttpRequest } from '../desktopBridge';
import { createOdooQuotation, fetchDefaultOdooQuotationTemplate, fetchOdooBoardProducts, fetchOdooCustomers,
  fetchOdooOrderLinkDetails, fetchOdooQuotationTemplates, normalizeOdooConnection, postOdooJobSummary, searchOdooQuotationCustomers,
  searchOdooSaleOrders, testOdooConnection } from '../odooClient';
import { buildJobSummaryPdfBase64 } from '../jobSummaryPdf';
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

  it('creates a new draft with the native template and selected MaxCut lines in one save', async () => {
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
        expect(args.ids).toEqual([]);
        expect(args.vals).toEqual({ partner_id: 12, sale_order_template_id: 5, client_order_ref: 'MC-01', order_line: [
          [0, 0, { display_type: 'line_section', name: 'Template items', sequence: -99 }],
          [0, 0, { product_id: 7, tax_ids: [[6, 0, [3]]], sequence: 20 }],
          [0, 0, { display_type: 'line_section', name: 'MaxCut Job Summary', sequence: 30 }],
          [0, 0, { product_id: 8, name: 'Cutting', product_uom_qty: 4, price_unit: 500, sequence: 40 }],
        ] });
        return response([{ id: 29, name: 'S00029', state: 'draft', partner_id: { id: 12, display_name: 'Customer' } }]);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const order = await createOdooQuotation(cfg, { partnerId: 12, template, clientOrderRef: 'MC-01',
      lines: [{ product_id: 8, name: 'Cutting', product_uom_qty: 4, price_unit: 500 }] });
    expect(order).toMatchObject({ id: 29, name: 'S00029', templateName: template.name, state: 'draft' });
  });

  it('stops before creating a draft if Odoo does not supply its template lines', async () => {
    request.mockReset().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ value: {} }));
    await expect(createOdooQuotation(cfg, { partnerId: 12, template })).rejects.toThrow('Odoo did not apply all template lines');
    expect(request.mock.calls.some(([url]) => url.endsWith('/web_save'))).toBe(false);
  });

  it('resolves the configured default template instead of choosing the first result', async () => {
    request.mockReset().mockResolvedValueOnce(response({ template_type: {} }))
      .mockResolvedValueOnce(response({ company_id: 2 }))
      .mockResolvedValueOnce(response([{ ...template, id: 4 }, template]));
    expect(await fetchDefaultOdooQuotationTemplate({ ...cfg, defaultQuotationTemplateId: 5 })).toEqual(template);
  });

  it('uses the default configured for the active Odoo company where available', async () => {
    request.mockReset().mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response({ company_id: 2 })).mockResolvedValueOnce(response([template]))
      .mockResolvedValueOnce(response({ company_id: 2 })).mockResolvedValueOnce(response({ sale_order_template_id: {} }))
      .mockResolvedValueOnce(response([{ sale_order_template_id: [5, template.name] }]));
    expect(await fetchDefaultOdooQuotationTemplate(cfg)).toEqual(template);
  });

  it('imports goods from the exact Boards category, excluding descendants, services and unrelated categories', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ id: 7 }])).mockResolvedValueOnce(response([
      { id: 19, name: 'Plain white', type: 'consu', categ_id: [7, 'Goods / Boards'] },
      { id: 20, name: 'MDF 18mm', type: 'consu', categ_id: [8, 'Goods / Boards / MDF'] },
      { id: 21, name: 'Cutting', type: 'service', categ_id: [7, 'Goods / Boards'] },
      { id: 22, name: 'Edging', type: 'consu', categ_id: [9, 'Goods / Edging'] },
    ]));
    expect((await fetchOdooBoardProducts(cfg)).map(product => product.id)).toEqual([19]);
    expect(JSON.parse(request.mock.calls[0][3] || '{}').domain).toEqual([['complete_name', '=', 'Goods / Boards']]);
    expect(JSON.parse(request.mock.calls[1][3] || '{}').domain).toContainEqual(['categ_id', 'in', [7]]);
  });

  it('imports active customers with their Odoo identity and contact details', async () => {
    request.mockReset().mockResolvedValueOnce(response({ mobile: {} })).mockResolvedValueOnce(response([
      { id: 21, name: 'Example Customer', email: 'example@example.test', phone: '123', mobile: '456',
        street: '12 Main Street', city: 'Nairobi', zip: '00100', vat: 'P100', country_id: [1, 'Kenya'] },
    ]));
    expect(await fetchOdooCustomers(cfg)).toMatchObject([{ id: 'customer-odoo-21', odooPartnerId: 21,
      name: 'Example Customer', email: 'example@example.test', cell: '456', country: 'Kenya' }]);
    expect(JSON.parse(request.mock.calls[1][3] || '{}').domain).toEqual([['active', '=', true], ['customer_rank', '>', 0]]);
  });

  it('uses customer names for automatic candidates and order numbers for manual search', async () => {
    request.mockReset().mockResolvedValue(response([]));
    await searchOdooSaleOrders(cfg, 'Example Customer', 'customer');
    await searchOdooSaleOrders(cfg, 'S00029');
    expect(request.mock.calls.map(call => JSON.parse(call[3] || '{}').domain)).toEqual([
      [['partner_id.name', 'ilike', 'Example Customer']], [['name', 'ilike', 'S00029']],
    ]);
  });

  const linked = { orderId: 29, orderName: 'S00029' };
  const sale = { id: 29, name: 'S00029', state: 'sale', partner_id: [21, 'Example Customer'] };
  it('reads the linked order, customer and latest posted customer invoice', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, invoice_ids: [7, 9, 11] }]))
      .mockResolvedValueOnce(response([{ name: 'INV/2026/0011' }]));
    expect(await fetchOdooOrderLinkDetails(cfg, linked)).toMatchObject({ order: sale, invoiceNumber: 'INV/2026/0011' });
    expect(JSON.parse(request.mock.calls[0][3] || '{}').domain).toEqual([['id', '=', 29], ['name', '=', 'S00029']]);
    expect(new URL(request.mock.calls[1][0]).pathname).toBe('/json/2/account.move/search_read');
    expect(JSON.parse(request.mock.calls[1][3] || '{}')).toMatchObject({
      domain: [['id', 'in', [7, 9, 11]], ['move_type', '=', 'out_invoice'], ['state', '=', 'posted'],
        ['name', 'not in', [false, '/']]], order: 'invoice_date desc, id desc', limit: 1,
    });
  });

  it('does not look up accounting records when a quotation has no invoices', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, state: 'draft', invoice_ids: [] }]));
    expect(await fetchOdooOrderLinkDetails(cfg, linked)).toMatchObject({ invoiceNumber: '' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('still returns the order and customer if the sales user cannot read invoices', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, invoice_ids: [7] }]))
      .mockResolvedValueOnce({ ok: false, status: 403 });
    const details = await fetchOdooOrderLinkDetails(cfg, linked);
    expect(details.order).toMatchObject(sale);
    expect(details.invoiceNumber).toBeUndefined();
  });

  it('posts a summary to the chatter of an unlocked confirmed order without editing order lines', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, locked: false }])).mockResolvedValueOnce(response(100));
    await expect(postOdooJobSummary(cfg, linked, ['Board <Sample>: 4 sheets'])).resolves.toMatchObject({ id: 29 });
    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(['/json/2/sale.order/search_read', '/json/2/sale.order/message_post']);
    expect(JSON.parse(request.mock.calls[1][3] || '{}')).toMatchObject({ ids: [29], subtype_xmlid: 'mail.mt_note',
      body: '<p>Board &lt;Sample&gt;: 4 sheets</p>' });
  });

  it.each([{ ...sale, locked: true }, sale])(
    'allows posting a summary to locked or confirmed active orders', async (order) => {
      request.mockReset().mockResolvedValueOnce(response([order])).mockResolvedValueOnce(response(101));
      await expect(postOdooJobSummary(cfg, linked, ['4 sheets'])).resolves.toMatchObject({ id: 29 });
      expect(request).toHaveBeenCalledTimes(2);
    }
  );

  it('refuses a cancelled record', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, state: 'cancel', locked: false }]));
    await expect(postOdooJobSummary(cfg, linked, ['4 sheets'])).rejects.toThrow('is cancelled or inactive in Odoo');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('attaches a Job Summary PDF via ir.attachment when posting both text and PDF', async () => {
    const pdfBase64 = buildJobSummaryPdfBase64({
      jobName: 'SMART CLASS INTERIOR',
      customerName: 'SMART INTERIOR DESIGNS',
      orderName: 'S00029',
      totalPanels: 375,
      totalSheets: 64,
      uniqueLayouts: 42,
      overallWastePercent: 14.89,
      sheets: [{ materialName: 'White Particle 18mm', sheetSizeLabel: '2440 x 1220 mm', sheets: 23, wastePercent: 11.2 }],
      edging: [{ name: 'White 1mm', requiredMeters: 299.4, roundedMeters: 300 }],
      totalGrooveMeters: 10,
      totalGrooveCount: 5,
      totalHoleCount: 16,
    });
    expect(Buffer.from(pdfBase64, 'base64').toString('latin1').startsWith('%PDF-1.4')).toBe(true);

    request
      .mockReset()
      .mockResolvedValueOnce(response([{ ...sale, locked: false }]))
      .mockResolvedValueOnce(response(501))
      .mockResolvedValueOnce(response(101));

    await expect(
      postOdooJobSummary(cfg, linked, ['White Particle 18mm: 23 sheets'], {
        filename: 'Job Summary - S00029.pdf',
        base64: pdfBase64,
      })
    ).resolves.toMatchObject({ id: 29 });

    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/json/2/sale.order/search_read',
      '/json/2/ir.attachment/create',
      '/json/2/sale.order/message_post',
    ]);
    expect(JSON.parse(request.mock.calls[1][3] || '{}').vals_list[0]).toMatchObject({
      name: 'Job Summary - S00029.pdf',
      res_model: 'sale.order',
      res_id: 29,
      mimetype: 'application/pdf',
    });
    expect(JSON.parse(request.mock.calls[2][3] || '{}')).toMatchObject({
      ids: [29],
      attachment_ids: [501],
      subtype_xmlid: 'mail.mt_note',
    });
  });

  it('posts a PDF-only job summary with empty text body', async () => {
    const pdfBase64 = buildJobSummaryPdfBase64({
      jobName: 'S00029',
      totalPanels: 10,
      totalSheets: 2,
      uniqueLayouts: 2,
      overallWastePercent: 10,
      jobCutLengthLabel: '5000 mm',
      sheets: [],
      edging: [],
    });
    request.mockReset()
      .mockResolvedValueOnce(response([{ ...sale, locked: false }]))
      .mockResolvedValueOnce(response(502))
      .mockResolvedValueOnce(response(110));

    const res = await postOdooJobSummary(cfg, linked, [], {
      filename: 'Job Summary - S00029.pdf',
      base64: pdfBase64,
    });
    expect(res).toMatchObject({ id: 29, summaryMessageId: 110, summaryAttachmentIds: [502], summaryUpdated: false });
    expect(JSON.parse(request.mock.calls[2][3] || '{}')).toMatchObject({
      ids: [29],
      body: '',
      attachment_ids: [502],
      subtype_xmlid: 'mail.mt_note',
    });
  });

  it('edits the last Job Summary log and replaces its PDF attachment when resending with replaceLastLog', async () => {
    const pdfBase64 = buildJobSummaryPdfBase64({
      jobName: 'S00029',
      totalPanels: 12,
      totalSheets: 3,
      uniqueLayouts: 2,
      overallWastePercent: 8,
      jobCutLengthLabel: '6000 mm',
      sheets: [],
      edging: [],
    });
    request.mockReset()
      .mockResolvedValueOnce(response([{ ...sale, locked: false }])) // sale.order search_read
      .mockResolvedValueOnce(response(601)) // ir.attachment create (new PDF)
      .mockResolvedValueOnce(response([{ id: 110, attachment_ids: [502] }])) // mail.message search_read
      .mockResolvedValueOnce(response(true)) // mail.message write
      .mockResolvedValueOnce(response(true)); // ir.attachment unlink old PDF

    const res = await postOdooJobSummary(
      cfg,
      linked,
      [],
      [{ filename: 'Job Summary - S00029.pdf', base64: pdfBase64 }],
      { replaceLastLog: true, lastSummaryMessageId: 110, lastSummaryAttachmentIds: [502] }
    );

    expect(res).toMatchObject({ id: 29, summaryMessageId: 110, summaryAttachmentIds: [601], summaryUpdated: true });
    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/json/2/sale.order/search_read',
      '/json/2/ir.attachment/create',
      '/json/2/mail.message/search_read',
      '/json/2/mail.message/write',
      '/json/2/ir.attachment/unlink',
    ]);
    expect(JSON.parse(request.mock.calls[3][3] || '{}')).toMatchObject({
      ids: [110],
      vals: {
        body: '',
        attachment_ids: [[6, 0, [601]]],
      },
    });
    expect(JSON.parse(request.mock.calls[4][3] || '{}')).toMatchObject({ ids: [502] });
  });

  it('requires re-linking if the saved order number no longer matches', async () => {
    request.mockReset().mockResolvedValueOnce(response([{ ...sale, name: 'S00030', locked: false }]));
    await expect(postOdooJobSummary(cfg, linked, ['4 sheets'])).rejects.toThrow('could not be verified');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
