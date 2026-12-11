/**
 * Odoo Online v20 External API Client
 * Primary protocol: Odoo JSON-2 REST API (/json/2/<model>/<method> with Bearer API Key)
 * Optional legacy protocol: Odoo JSON-RPC (/jsonrpc)
 */

import { desktopHttpRequest } from './desktopBridge';
import { OdooAddonSettings } from './types';
import { OdooProductLite } from './odooProductClassifier';

export interface OdooSaleOrderRecord {
  id: number;
  name: string;
  partner_id: [number, string] | false;
  state: string;
  date_order?: string;
  amount_total?: number;
  client_order_ref?: string | false;
  templateName?: string;
}

export interface OdooQuotationTemplate {
  id: number;
  name: string;
  sale_order_template_line_ids: number[];
}

export interface OdooQuotationCustomer {
  id: number;
  name: string;
}

export interface OdooOrderLinePayload {
  product_id?: number;
  name: string;
  product_uom_qty: number;
  price_unit?: number;
  display_type?: 'line_section' | 'line_note';
}

export function normalizeOdooConnection(cfg: Pick<OdooAddonSettings, 'serverUrl' | 'database' | 'apiMode'>): {
  serverUrl: string;
  database: string;
} {
  const clean = cfg.serverUrl?.trim();
  if (!clean) throw new Error('Odoo Server URL is required.');
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Enter the full HTTPS address of your Odoo server.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Enter an HTTPS Odoo server URL without credentials, query parameters, or fragments.');
  }
  // An Odoo Online tenant is already a subdomain. A second "www." prefix
  // normally does not resolve. Leave custom domains and www.odoo.com alone.
  if (/^www\.[a-z0-9-]+\.odoo\.com$/.test(parsed.hostname)) {
    parsed.hostname = parsed.hostname.slice(4);
  }
  let database = cfg.database?.trim() ?? '';
  if (cfg.apiMode === 'json2' && /^[a-z0-9-]+\.odoo\.com$/.test(parsed.hostname)) {
    const databaseHost = database.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
    // For a tenant URL entered in the Database field, let Odoo select the
    // database from the Host header. Keep explicit database names intact.
    if (databaseHost === parsed.hostname) database = '';
  }
  return { serverUrl: parsed.href.replace(/\/+$/, ''), database };
}

async function callOdooJson2<T>(
  cfg: OdooAddonSettings,
  model: string,
  method: string,
  payload: Record<string, unknown>
): Promise<T> {
  const { serverUrl: baseUrl, database } = normalizeOdooConnection(cfg);
  if (!cfg.apiKey?.trim()) throw new Error('Odoo API Key is required.');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey.trim()}`,
  };
  if (database) {
    headers['X-Odoo-Database'] = database;
  }

  const endpoint = `${baseUrl}/json/2/${model}/${method}`;
  const res = await desktopHttpRequest(endpoint, 'POST', headers, JSON.stringify(payload));

  if (!res.ok) {
    if (res.status && res.status >= 300 && res.status < 400) {
      throw new Error('The Odoo server redirected the request. Enter the final HTTPS address of your Odoo instance.');
    }
    if (!res.status && (!res.error || /an error occurred while sending the request|failed to fetch|networkerror/i.test(res.error))) {
      throw new Error(`Could not connect to ${new URL(baseUrl).hostname} over HTTPS. Check the server address and your internet connection.`);
    }
    try {
      const errorBody = JSON.parse(res.body || '{}');
      const message = errorBody.message || errorBody.error?.data?.message || errorBody.error?.message;
      if (typeof message === 'string') throw new Error(message);
    } catch (err) {
      if (err instanceof Error && !(err instanceof SyntaxError)) throw err;
    }
    throw new Error(res.error || `Odoo JSON-2 request failed (${res.status ?? 'network error'})`);
  }

  const parsed = res.body ? JSON.parse(res.body) : null;
  if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
    const errObj = parsed.error as { message?: string; data?: { message?: string } };
    throw new Error(errObj.data?.message || errObj.message || 'Odoo API error');
  }
  return parsed as T;
}

let cachedRpcUid: { key: string; uid: number } | null = null;

async function callOdooJsonRpc<T>(
  cfg: OdooAddonSettings,
  model: string,
  method: string,
  args: unknown[],
  kwargs: Record<string, unknown> = {}
): Promise<T> {
  const { serverUrl: baseUrl, database } = normalizeOdooConnection(cfg);
  if (!database) throw new Error('Odoo Database name is required for JSON-RPC.');
  if (!cfg.username?.trim() || !cfg.apiKey?.trim()) {
    throw new Error('Odoo Username and API Key are required.');
  }

  const endpoint = `${baseUrl}/jsonrpc`;
  const headers = { 'Content-Type': 'application/json' };
  const cacheKey = `${baseUrl}|${database}|${cfg.username}|${cfg.apiKey}`;

  let uid = cachedRpcUid?.key === cacheKey ? cachedRpcUid.uid : 0;
  if (!uid) {
    const authRes = await desktopHttpRequest(
      endpoint,
      'POST',
      headers,
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        params: {
          service: 'common',
          method: 'authenticate',
          args: [database, cfg.username.trim(), cfg.apiKey.trim(), {}],
        },
        id: Date.now(),
      })
    );
    if (!authRes.ok) throw new Error(authRes.error || 'Odoo authentication failed');
    const authJson = JSON.parse(authRes.body || '{}');
    if (authJson.error) {
      throw new Error(authJson.error?.data?.message || authJson.error?.message || 'Odoo auth error');
    }
    if (!authJson.result) {
      throw new Error('Invalid Odoo credentials or API Key.');
    }
    uid = Number(authJson.result);
    cachedRpcUid = { key: cacheKey, uid };
  }

  const callRes = await desktopHttpRequest(
    endpoint,
    'POST',
    headers,
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'call',
      params: {
        service: 'object',
        method: 'execute_kw',
        args: [database, uid, cfg.apiKey.trim(), model, method, args, kwargs],
      },
      id: Date.now() + 1,
    })
  );
  if (!callRes.ok) throw new Error(callRes.error || 'Odoo RPC call failed');
  const callJson = JSON.parse(callRes.body || '{}');
  if (callJson.error) {
    throw new Error(callJson.error?.data?.message || callJson.error?.message || 'Odoo RPC error');
  }
  return callJson.result as T;
}

export async function odooSearchRead<T>(
  cfg: OdooAddonSettings,
  model: string,
  domain: unknown[],
  fields: string[],
  limit = 200,
  order?: string,
  offset = 0
): Promise<T[]> {
  if (cfg.apiMode === 'jsonrpc') {
    const kwargs: Record<string, unknown> = { fields, limit, offset };
    if (order) kwargs.order = order;
    return callOdooJsonRpc<T[]>(cfg, model, 'search_read', [domain], kwargs);
  }
  const payload: Record<string, unknown> = { domain, fields, limit, offset };
  if (order) payload.order = order;
  return callOdooJson2<T[]>(cfg, model, 'search_read', payload);
}

export async function odooSearchReadAll<T>(
  cfg: OdooAddonSettings, model: string, domain: unknown[], fields: string[], pageSize = 200
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error('Page size must be positive.');
  const rows: T[] = [];
  for (;;) {
    const page = await odooSearchRead<T>(cfg, model, domain, fields, pageSize, 'id asc', rows.length);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function odooAvailableFields(
  cfg: OdooAddonSettings, model: string, fields: string[]
): Promise<Set<string>> {
  const options = { allfields: fields, attributes: ['type'] };
  const result = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<Record<string, unknown>>(cfg, model, 'fields_get', [], options)
    : await callOdooJson2<Record<string, unknown>>(cfg, model, 'fields_get', options);
  return new Set(Object.keys(result));
}

export async function postOdooPurchaseOrderNote(
  cfg: OdooAddonSettings, orderId: number, subject: string, body: string
): Promise<void> {
  const payload = {
    subject,
    body,
    body_is_html: true,
    message_type: 'comment',
    subtype_xmlid: 'mail.mt_note',
    context: { mail_post_autofollow: false, mail_post_autofollow_author_skip: true },
  };
  const result = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<number | number[]>(cfg, 'purchase.order', 'message_post', [[orderId]], payload)
    : await callOdooJson2<number | number[]>(cfg, 'purchase.order', 'message_post', { ids: [orderId], ...payload });
  const id = Array.isArray(result) ? result[0] : result;
  if (!Number.isInteger(id) || id <= 0) throw new Error('Odoo did not confirm that the PO note was posted.');
}

export async function odooCreate(
  cfg: OdooAddonSettings,
  model: string,
  vals: Record<string, unknown>
): Promise<number> {
  if (cfg.apiMode === 'jsonrpc') {
    const res = await callOdooJsonRpc<number | number[]>(cfg, model, 'create', [[vals]]);
    return Array.isArray(res) ? res[0] : res;
  }
  const res = await callOdooJson2<number | number[]>(cfg, model, 'create', {
    vals_list: [vals],
  });
  return Array.isArray(res) ? res[0] : res;
}

export async function odooUnlink(
  cfg: OdooAddonSettings,
  model: string,
  ids: number[]
): Promise<boolean> {
  if (ids.length === 0) return true;
  if (cfg.apiMode === 'jsonrpc') {
    return callOdooJsonRpc<boolean>(cfg, model, 'unlink', [ids]);
  }
  return callOdooJson2<boolean>(cfg, model, 'unlink', { ids });
}

/**
 * Test connectivity and return the authenticated company/user info.
 */
export async function testOdooConnection(
  cfg: OdooAddonSettings
): Promise<{ ok: boolean; companyName?: string; userCount?: number; message: string }> {
  try {
    const companies = await odooSearchRead<{ id: number; name: string }>(
      cfg,
      'res.company',
      [],
      ['id', 'name'],
      5
    );
    const companyName = companies[0]?.name || 'Odoo Connected';
    return {
      ok: true,
      companyName,
      message: `Connected successfully to "${companyName}" (${cfg.apiMode === 'json2' ? 'Odoo v20 JSON-2' : 'JSON-RPC'}).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Look up a customer for one quotation. Results are never added to the local catalog. */
export async function searchOdooQuotationCustomers(
  cfg: OdooAddonSettings, name: string
): Promise<OdooQuotationCustomer[]> {
  const query = name.trim();
  if (query.length < 2) return [];
  return odooSearchRead<OdooQuotationCustomer>(
    cfg, 'res.partner', [['active', '=', true], ['name', 'ilike', query]], ['id', 'name'], 25, 'name asc, id asc'
  );
}

/**
 * Fetch active products from Odoo (product.product).
 */
export async function fetchOdooProducts(
  cfg: OdooAddonSettings,
  limit = 1000
): Promise<OdooProductLite[]> {
  return odooSearchReadAll<OdooProductLite>(
    cfg,
    'product.product',
    [['active', '=', true]],
    ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type'],
    limit
  );
}

/**
 * Search Quotations / Sales Orders in Odoo (sale.order).
 */
export async function searchOdooSaleOrders(
  cfg: OdooAddonSettings,
  query = '',
  limit = 40
): Promise<OdooSaleOrderRecord[]> {
  const q = query.trim();
  const domain: unknown[] = q
    ? ['|', ['name', 'ilike', q], ['partner_id.name', 'ilike', q]]
    : [];
  return odooSearchRead<OdooSaleOrderRecord>(
    cfg,
    'sale.order',
    domain,
    ['id', 'name', 'partner_id', 'state', 'date_order', 'amount_total', 'client_order_ref'],
    limit,
    'id desc'
  );
}

export async function fetchOdooQuotationTemplates(cfg: OdooAddonSettings): Promise<OdooQuotationTemplate[]> {
  const templateModel = 'sale.order.template';
  const [templateFields, defaults] = await Promise.all([
    odooAvailableFields(cfg, templateModel, ['template_type']),
    cfg.apiMode === 'jsonrpc'
      ? callOdooJsonRpc<{ company_id?: number }>(cfg, 'sale.order', 'default_get', [['company_id']])
      : callOdooJson2<{ company_id?: number }>(cfg, 'sale.order', 'default_get', { fields_list: ['company_id'] }),
  ]);
  const domain: unknown[] = templateFields.has('template_type') ? [['template_type', '=', 'quotation']] : [];
  if (defaults.company_id) domain.push('|', ['company_id', '=', false], ['company_id', '=', defaults.company_id]);
  return odooSearchReadAll<OdooQuotationTemplate>(cfg, templateModel, domain, ['id', 'name', 'sale_order_template_line_ids']);
}

// Odoo's form onchange returns relation objects and virtual line IDs. A create
// must use persisted relation IDs and new records for the template lines.
const quotationRelations = new Set([
  'product_id', 'product_uom', 'product_uom_id', 'section_uom_id', 'uom_id', 'custom_product_template_attribute_value_id',
]);
const quotationLineSets = new Set(['tax_id', 'tax_ids', 'product_no_variant_attribute_value_ids']);

function prepareTemplateCommands(value: unknown): unknown[][] {
  if (value === undefined || value === false) return [];
  if (!Array.isArray(value)) throw new Error('Odoo returned an invalid quotation template line list.');
  return value.flatMap((command) => {
    if (!Array.isArray(command)) throw new Error('Odoo returned an invalid template line.');
    if (command[0] === 5) return [];
    if (command[0] !== 0 || !command[2] || typeof command[2] !== 'object') {
      throw new Error('Odoo returned an existing line where a new template line was expected.');
    }
    const values: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(command[2])) {
      if (quotationRelations.has(key)) {
        const id = Array.isArray(field) ? field[0] : field && typeof field === 'object' && 'id' in field ? field.id : field;
        if (id !== false && (!Number.isInteger(id) || Number(id) < 1)) throw new Error(`Odoo returned an invalid ${key} on a template line.`);
        values[key] = id;
      } else if (quotationLineSets.has(key)) {
        if (!Array.isArray(field)) throw new Error(`Odoo returned an invalid ${key} list on a template line.`);
        const ids = new Set<number>();
        for (const entry of field) {
          if (typeof entry === 'number') ids.add(entry);
          else if (Array.isArray(entry) && entry[0] === 4 && Number.isInteger(entry[1])) ids.add(entry[1]);
          else if (Array.isArray(entry) && entry[0] === 6 && Array.isArray(entry[2])) {
            ids.clear();
            for (const id of entry[2]) ids.add(id);
          } else if (Array.isArray(entry) && entry[0] === 5) ids.clear();
          else throw new Error(`Odoo returned an unsupported ${key} value on a template line.`);
        }
        values[key] = [[6, 0, [...ids]]];
      } else if (key === 'product_custom_attribute_value_ids') {
        values[key] = prepareTemplateCommands(field);
      } else if (key !== 'id') {
        values[key] = field;
      }
    }
    return [[0, 0, values]];
  });
}

/**
 * Create a new draft Quotation (sale.order) in Odoo.
 */
export async function createOdooQuotation(
  cfg: OdooAddonSettings,
  params: { partnerId: number; template: OdooQuotationTemplate; clientOrderRef?: string }
): Promise<OdooSaleOrderRecord> {
  if (!Number.isInteger(params.partnerId) || params.partnerId <= 0) throw new Error('Select an Odoo customer.');
  if (!Number.isInteger(params.template?.id) || params.template.id <= 0) throw new Error('Select an Odoo quotation template.');
  const vals: Record<string, unknown> = {
    partner_id: params.partnerId,
    sale_order_template_id: params.template.id,
    ...(params.clientOrderRef ? { client_order_ref: params.clientOrderRef } : {}),
  };
  const candidateLineFields = [
    'sequence', 'name', 'display_type', 'product_id', 'product_uom', 'product_uom_id', 'product_uom_qty',
    'price_unit', 'discount', 'tax_id', 'tax_ids', 'is_optional', 'collapse_composition', 'collapse_prices',
    'section_qty', 'section_uom_id', 'product_no_variant_attribute_value_ids', 'product_custom_attribute_value_ids',
  ];
  const [lineFields, orderFields] = await Promise.all([
    odooAvailableFields(cfg, 'sale.order.line', candidateLineFields),
    odooAvailableFields(cfg, 'sale.order', ['sale_order_option_ids']),
  ]);
  const fieldSpec = (names: Iterable<string>) => Object.fromEntries([...names].map((name) => [name, quotationRelations.has(name) ? { fields: {} } : {}]));
  const lineSpec: Record<string, unknown> = fieldSpec(lineFields);
  if (lineFields.has('product_custom_attribute_value_ids')) {
    lineSpec.product_custom_attribute_value_ids = { fields: fieldSpec(['custom_product_template_attribute_value_id', 'custom_value']) };
  }
  const fieldsSpec: Record<string, unknown> = {
    partner_id: {}, sale_order_template_id: {}, order_line: { fields: lineSpec },
  };
  if (orderFields.has('sale_order_option_ids')) {
    const optionFields = await odooAvailableFields(cfg, 'sale.order.option', ['sequence', 'name', 'product_id', 'uom_id', 'quantity', 'price_unit', 'discount']);
    fieldsSpec.sale_order_option_ids = { fields: fieldSpec(optionFields) };
  }
  const payload = { values: vals, field_names: [], fields_spec: fieldsSpec };
  type FormResult = { value?: Record<string, unknown>; warning?: { message?: string } };
  const prepared = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<FormResult>(cfg, 'sale.order', 'onchange', [[], vals, [], fieldsSpec])
    : await callOdooJson2<FormResult>(cfg, 'sale.order', 'onchange', { ids: [], ...payload });
  if (prepared?.warning?.message) throw new Error(prepared.warning.message);
  const lines = prepareTemplateCommands(prepared?.value?.order_line);
  if (!prepared?.value || lines.length < params.template.sale_order_template_line_ids.length) {
    throw new Error('Odoo did not apply all template lines. Create the quotation in Odoo and link it in MaxCut.');
  }
  const options = prepareTemplateCommands(prepared.value.sale_order_option_ids);
  const saveValues = { ...vals, order_line: lines, ...(options.length ? { sale_order_option_ids: options } : {}) };
  const specification = { name: {}, state: {}, partner_id: { fields: { display_name: {} } } };
  type SavedDraft = { id: number; name: string; state: string; partner_id: { id: number; display_name: string } };
  const rows = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<SavedDraft[]>(cfg, 'sale.order', 'web_save', [[], saveValues, specification])
    : await callOdooJson2<SavedDraft[]>(cfg, 'sale.order', 'web_save', { ids: [], vals: saveValues, specification });
  const draft = rows?.[0];
  if (!draft?.id || !draft.name || !draft.partner_id) {
    throw new Error('Odoo did not return the saved quotation. Search for it before trying to create it again.');
  }
  return { ...draft, partner_id: [draft.partner_id.id, draft.partner_id.display_name], templateName: params.template.name };
}

/**
 * Push MaxCut Job Summary order lines to a linked Odoo Quotation/Sales Order.
 */
export async function pushOdooOrderLines(
  cfg: OdooAddonSettings,
  params: {
    orderId: number;
    lines: OdooOrderLinePayload[];
    replaceLineIds?: number[];
    templateSection?: { knownMaxCutLineIds: number[] };
  }
): Promise<{ createdLineIds: number[] }> {
  if (!Number.isInteger(params.orderId) || params.orderId <= 0) throw new Error('Invalid Odoo order.');
  if (!params.lines.length) throw new Error('Select at least one order line.');
  for (const line of params.lines) {
    if (!line.display_type && (!line.product_id || !Number.isFinite(line.product_uom_qty) ||
        line.product_uom_qty <= 0 || (line.price_unit !== undefined && !Number.isFinite(line.price_unit)))) {
      throw new Error('Every billable line needs a matched Odoo product, positive quantity, and valid price.');
    }
  }
  const before = await odooSearchReadAll<{ id: number; sequence?: number; product_id?: [number, string] | false }>(
    cfg, 'sale.order.line', [['order_id', '=', params.orderId]],
    params.templateSection ? ['id', 'sequence', 'product_id'] : ['id'], 500
  );
  const existingIds = new Set(before.map((line) => line.id));
  const commands: unknown[][] = [...new Set(params.replaceLineIds || [])]
    .filter((id) => existingIds.has(id))
    .map((id) => [2, id, 0]);
  let sequence = 0;
  if (params.templateSection) {
    const known = new Set(params.templateSection.knownMaxCutLineIds);
    const outgoingProducts = new Set(params.lines.map((line) => line.product_id));
    const overlaps = before.filter((line) => line.product_id && !known.has(line.id) && outgoingProducts.has(line.product_id[0]));
    if (overlaps.length) {
      const names = [...new Set(overlaps.flatMap((line) => line.product_id ? [line.product_id[1]] : []))];
      throw new Error(`The quotation already contains ${names.join(', ')}. Review those Odoo lines and deselect the matching MaxCut rows before sending.`);
    }
    sequence = before.reduce((max, line) => Math.max(max, line.sequence ?? 0), 0) + 10;
    commands.push([0, 0, { display_type: 'line_section', name: 'MaxCut Job Summary', sequence }]);
  }
  for (const line of params.lines) {
    const vals: Record<string, unknown> = {
      name: line.name,
    };
    if (params.templateSection) vals.sequence = (sequence += 10);
    if (line.display_type) {
      vals.display_type = line.display_type;
    } else {
      if (line.product_id) vals.product_id = line.product_id;
      vals.product_uom_qty = Number(line.product_uom_qty.toFixed(3));
      if (line.price_unit !== undefined) {
        vals.price_unit = Number(line.price_unit.toFixed(2));
      }
    }
    commands.push([0, 0, vals]);
  }
  // Odoo applies all one2many commands in the same transaction. A failed
  // creation rolls back deletions too; never clear unrelated order lines.
  const vals = { order_line: commands };
  const written = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<boolean>(cfg, 'sale.order', 'write', [[params.orderId], vals])
    : await callOdooJson2<boolean>(cfg, 'sale.order', 'write', { ids: [params.orderId], vals });
  if (!written) throw new Error('Odoo did not accept the order update.');
  try {
    const after = await odooSearchReadAll<{ id: number }>(cfg, 'sale.order.line',
      [['order_id', '=', params.orderId]], ['id'], 500);
    const createdLineIds = after.map((line) => line.id).filter((id) => !existingIds.has(id));
    const createdCount = params.lines.length + (params.templateSection ? 1 : 0);
    if (createdLineIds.length !== createdCount) throw new Error('Concurrent order changes detected.');
    return { createdLineIds };
  } catch {
    throw new Error('Odoo accepted the lines, but their IDs could not be verified. Review the order before sending again.');
  }
}
