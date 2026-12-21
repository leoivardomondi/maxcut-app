/**
 * Odoo Online v20 External API Client
 * Primary protocol: Odoo JSON-2 REST API (/json/2/<model>/<method> with Bearer API Key)
 * Optional legacy protocol: Odoo JSON-RPC (/jsonrpc)
 */

import { desktopHttpRequest } from './desktopBridge';
import { CustomerRecord, OdooAddonSettings, SheetMaterial } from './types';
import {
  classifyOdooProduct,
  matchBoardToOdooCuttingService,
  matchBoardToOdooPhysicalBoard,
  OdooProductLite,
} from './odooProductClassifier';

export interface OdooSaleOrderRecord {
  id: number;
  name: string;
  partner_id: [number, string] | false;
  state: string;
  locked?: boolean;
  date_order?: string;
  create_date?: string;
  user_id?: [number, string] | false;
  company_id?: [number, string] | false;
  currency_id?: [number, string] | false;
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

export async function odooWrite(
  cfg: OdooAddonSettings,
  model: string,
  ids: number[],
  vals: Record<string, unknown>
): Promise<boolean> {
  if (ids.length === 0) return true;
  if (cfg.apiMode === 'jsonrpc') {
    return callOdooJsonRpc<boolean>(cfg, model, 'write', [ids, vals]);
  }
  return callOdooJson2<boolean>(cfg, model, 'write', { ids, vals });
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

export async function fetchOdooBoardProducts(cfg: OdooAddonSettings): Promise<OdooProductLite[]> {
  const categories = await odooSearchReadAll<{ id: number }>(
    cfg, 'product.category', [['complete_name', '=', 'Goods / Boards']], ['id']
  );
  const ids = new Set(categories.map(({ id }) => id));
  if (!ids.size) return [];
  const goodsTypes = ['consu', 'product'];
  const products = await odooSearchReadAll<OdooProductLite>(
    cfg, 'product.product', [['active', '=', true], ['categ_id', 'in', [...ids]], ['type', 'in', goodsTypes]],
    ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type']
  );
  return products
    .filter(p => p.categ_id && ids.has(p.categ_id[0]) && goodsTypes.includes(p.type || ''))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export async function fetchOdooEdgingProducts(cfg: OdooAddonSettings): Promise<OdooProductLite[]> {
  const products = await odooSearchReadAll<OdooProductLite>(
    cfg,
    'product.product',
    [
      ['active', '=', true],
      '|',
      ['name', 'ilike', 'edge band'],
      ['categ_id.complete_name', 'ilike', 'edging'],
    ],
    ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type']
  );
  return products
    .filter((p) => {
      const role = classifyOdooProduct(p.name, p.categ_id ? p.categ_id[1] : '');
      return role === 'edging_roll' || role === 'edging_service';
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export interface EnsureOdooBoardResult {
  status: 'existing' | 'created';
  product: OdooProductLite;
  serviceProduct?: OdooProductLite;
  serviceCreated?: boolean;
  bomId?: number;
  bomCreated?: boolean;
}

function normalizeBoardCreationName(rawName: string): string {
  return rawName
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(\d+(?:\.\d+)?)\s+mm\b/gi, '$1mm');
}

async function resolveValidIds(cfg: OdooAddonSettings, model: string, preferredIds: number[]): Promise<number[]> {
  if (!preferredIds.length) return [];
  try {
    const rows = await odooSearchReadAll<{ id: number }>(
      cfg,
      model,
      [['id', 'in', preferredIds]],
      ['id']
    );
    const found = new Set(rows.map((r) => r.id));
    return preferredIds.filter((id) => found.has(id));
  } catch {
    return [];
  }
}

async function resolveUomId(cfg: OdooAddonSettings, name: string, fallbackId: number): Promise<number> {
  try {
    const byName = await odooSearchRead<{ id: number; name: string }>(
      cfg,
      'uom.uom',
      [['name', '=ilike', name]],
      ['id', 'name'],
      5
    );
    if (byName[0]?.id) return byName[0].id;
    const byId = await odooSearchRead<{ id: number }>(cfg, 'uom.uom', [['id', '=', fallbackId]], ['id'], 1);
    if (byId[0]?.id) return byId[0].id;
  } catch {
    // Fall back to standard Urban Vibe ID if lookup fails.
  }
  return fallbackId;
}

async function resolveCategoryId(cfg: OdooAddonSettings, completeName: string, fallbackId?: number): Promise<number> {
  const categories = await odooSearchReadAll<{ id: number; complete_name?: string }>(
    cfg,
    'product.category',
    [['complete_name', '=', completeName]],
    ['id', 'complete_name']
  );
  if (categories[0]?.id) return categories[0].id;
  if (fallbackId) {
    const byId = await odooSearchRead<{ id: number }>(cfg, 'product.category', [['id', '=', fallbackId]], ['id'], 1);
    if (byId[0]?.id) return byId[0].id;
  }
  throw new Error(`Odoo product category "${completeName}" was not found.`);
}

async function resolveProductVariantByTemplate(
  cfg: OdooAddonSettings,
  templateId: number
): Promise<OdooProductLite & { product_tmpl_id?: [number, string] | number }> {
  const rows = await odooSearchRead<OdooProductLite & { product_tmpl_id?: [number, string] | number }>(
    cfg,
    'product.product',
    [['product_tmpl_id', '=', templateId], ['active', 'in', [true, false]]],
    ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type', 'product_tmpl_id'],
    1
  );
  if (!rows[0]?.id) {
    throw new Error(`Odoo created template #${templateId} but its product variant could not be read.`);
  }
  return rows[0];
}

/**
 * Ensures all 3 linked Odoo records exist for a MaxCut SheetMaterial following Urban Vibe rules:
 * 1. Raw Physical Board (`Goods / Boards`, storable, Piece UoM, Buy + MTO routes)
 * 2. Matching Cutting Service (`Services / Cutting`, `Cutting <Board Name>`, Panel UoM, KES 200 / 35, Manufacture + MTO)
 * 3. Strictly 1 active Cutting BoM (`mrp.bom`) linking `Cutting <Board Name>` -> 1 Piece of Raw Board on `Table Saw Area`.
 * Checks both active and archived records before creating anything so duplicates are never created.
 */
export async function ensureOdooBoardProduct(
  cfg: OdooAddonSettings,
  material: Pick<SheetMaterial, 'name' | 'code' | 'importCode' | 'thickness' | 'costPerSheet' | 'pricePerSheet'>,
  existingBoards?: OdooProductLite[]
): Promise<EnsureOdooBoardResult> {
  const canonicalName = normalizeBoardCreationName(material.name);
  const thicknessMm = material.thickness > 0 ? Math.round(material.thickness * 25.4 * 10) / 10 : null;
  const boardsCategoryId = await resolveCategoryId(cfg, 'Goods / Boards', 7);

  // Rule 1: Mandatory duplicate check across BOTH active and archived boards (Goods / Boards + exact name safety net)
  let rawProduct: OdooProductLite | null = existingBoards
    ? matchBoardToOdooPhysicalBoard(canonicalName, thicknessMm, existingBoards)
    : null;
  if (!rawProduct) {
    const allBoards = await odooSearchReadAll<OdooProductLite>(
      cfg,
      'product.product',
      [['active', 'in', [true, false]], ['categ_id', '=', boardsCategoryId], ['type', 'in', ['consu', 'product']]],
      ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type']
    );
    rawProduct = matchBoardToOdooPhysicalBoard(canonicalName, thicknessMm, allBoards);
  }
  if (!rawProduct) {
    // Safety net: also check exact case-insensitive name across all categories (active & archived)
    const exactMatches = await odooSearchRead<OdooProductLite>(
      cfg,
      'product.product',
      [['active', 'in', [true, false]], ['name', '=ilike', canonicalName], ['type', 'in', ['consu', 'product']]],
      ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type'],
      5
    );
    rawProduct = matchBoardToOdooPhysicalBoard(canonicalName, thicknessMm, exactMatches) ?? exactMatches[0] ?? null;
  }

  const [pieceUomId, panelUomId, cuttingCategoryId, tmplFields] = await Promise.all([
    resolveUomId(cfg, 'Piece', 31),
    resolveUomId(cfg, 'Panel', 30),
    resolveCategoryId(cfg, 'Services / Cutting', 6),
    odooAvailableFields(cfg, 'product.template', [
      'is_storable',
      'tracking',
      'uom_id',
      'uom_po_id',
      'sale_ok',
      'purchase_ok',
      'route_ids',
      'company_id',
      'taxes_id',
      'supplier_taxes_id',
      'default_code',
    ]),
  ]);

  let boardStatus: 'existing' | 'created' = 'existing';

  // Rule 3: Create Record 1 — Raw Physical Board (`product.template`)
  if (!rawProduct) {
    const validBoardRoutes = await resolveValidIds(cfg, 'stock.route', [26, 22, 1, 18]);
    const defaultCode = (material.importCode || material.code || '').trim() || false;
    const rawVals: Record<string, unknown> = {
      name: canonicalName,
      categ_id: boardsCategoryId,
      type: 'consu',
      ...(tmplFields.has('is_storable') ? { is_storable: true } : {}),
      ...(tmplFields.has('tracking') ? { tracking: 'none' } : {}),
      ...(tmplFields.has('uom_id') ? { uom_id: pieceUomId } : {}),
      ...(tmplFields.has('uom_po_id') ? { uom_po_id: pieceUomId } : {}),
      ...(tmplFields.has('sale_ok') ? { sale_ok: true } : {}),
      ...(tmplFields.has('purchase_ok') ? { purchase_ok: true } : {}),
      ...(tmplFields.has('company_id') ? { company_id: false } : {}),
      ...(tmplFields.has('taxes_id') ? { taxes_id: [[6, 0, []]] } : {}),
      ...(tmplFields.has('supplier_taxes_id') ? { supplier_taxes_id: [[6, 0, []]] } : {}),
      ...(tmplFields.has('route_ids') && validBoardRoutes.length ? { route_ids: [[6, 0, validBoardRoutes]] } : {}),
      ...(defaultCode && tmplFields.has('default_code') ? { default_code: defaultCode } : {}),
      standard_price: material.costPerSheet || 0,
      list_price: material.pricePerSheet || material.costPerSheet || 0,
    };

    const rawTmplId = await odooCreate(cfg, 'product.template', rawVals);
    if (!Number.isInteger(rawTmplId) || rawTmplId <= 0) {
      throw new Error(`Odoo did not return a valid template ID when creating "${canonicalName}".`);
    }
    rawProduct = await resolveProductVariantByTemplate(cfg, rawTmplId);
    boardStatus = 'created';
  }

  const exactBoardName = normalizeBoardCreationName(rawProduct.name);
  const cuttingServiceName = `Cutting ${exactBoardName}`;

  // Rule 4: Create Record 2 — Matching Cutting Service (`product.template`)
  const existingCuttingServices = await odooSearchReadAll<OdooProductLite & { product_tmpl_id?: [number, string] | number }>(
    cfg,
    'product.product',
    [['active', 'in', [true, false]], ['categ_id', '=', cuttingCategoryId]],
    ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type', 'product_tmpl_id']
  );
  let cuttingVariant = matchBoardToOdooCuttingService(exactBoardName, existingCuttingServices) as
    | (OdooProductLite & { product_tmpl_id?: [number, string] | number })
    | null;
  if (!cuttingVariant) {
    // Safety net: also check exact case-insensitive cutting service name across all categories (active & archived)
    const exactCutMatches = await odooSearchRead<OdooProductLite & { product_tmpl_id?: [number, string] | number }>(
      cfg,
      'product.product',
      [['active', 'in', [true, false]], ['name', '=ilike', cuttingServiceName]],
      ['id', 'name', 'default_code', 'list_price', 'standard_price', 'categ_id', 'type', 'product_tmpl_id'],
      5
    );
    cuttingVariant = exactCutMatches[0] ?? null;
  }
  let cuttingTmplId: number | undefined = cuttingVariant
    ? Array.isArray(cuttingVariant.product_tmpl_id)
      ? cuttingVariant.product_tmpl_id[0]
      : cuttingVariant.product_tmpl_id
    : undefined;
  let serviceCreated = false;

  if (!cuttingVariant) {
    const validCuttingRoutes = await resolveValidIds(cfg, 'stock.route', [23, 24]);
    const cuttingVals: Record<string, unknown> = {
      name: cuttingServiceName,
      categ_id: cuttingCategoryId,
      type: 'consu',
      ...(tmplFields.has('is_storable') ? { is_storable: false } : {}),
      ...(tmplFields.has('uom_id') ? { uom_id: panelUomId } : {}),
      ...(tmplFields.has('uom_po_id') ? { uom_po_id: panelUomId } : {}),
      ...(tmplFields.has('sale_ok') ? { sale_ok: true } : {}),
      ...(tmplFields.has('purchase_ok') ? { purchase_ok: false } : {}),
      ...(tmplFields.has('company_id') ? { company_id: false } : {}),
      ...(tmplFields.has('route_ids') && validCuttingRoutes.length ? { route_ids: [[6, 0, validCuttingRoutes]] } : {}),
      list_price: 200,
      standard_price: 35,
    };
    const newCuttingTmplId = await odooCreate(cfg, 'product.template', cuttingVals);
    if (!Number.isInteger(newCuttingTmplId) || newCuttingTmplId <= 0) {
      throw new Error(`Odoo did not return a valid template ID when creating "${cuttingServiceName}".`);
    }
    cuttingTmplId = newCuttingTmplId;
    cuttingVariant = await resolveProductVariantByTemplate(cfg, newCuttingTmplId);
    serviceCreated = true;
  }

  // Rule 5: Create Record 3 — Strictly 1 active Cutting BoM (`mrp.bom`)
  let bomId: number | undefined;
  let bomCreated = false;
  if (cuttingTmplId) {
    const existingBoms = await odooSearchRead<{ id: number }>(
      cfg,
      'mrp.bom',
      [['product_tmpl_id', '=', cuttingTmplId], ['active', '=', true]],
      ['id'],
      1
    );
    if (existingBoms[0]?.id) {
      bomId = existingBoms[0].id;
    } else {
      let tableSawWorkcenterId: number | undefined;
      try {
        const workcenters = await odooSearchRead<{ id: number; name: string }>(
          cfg,
          'mrp.workcenter',
          [['name', 'ilike', 'Table Saw Area']],
          ['id', 'name'],
          5
        );
        tableSawWorkcenterId = workcenters[0]?.id;
      } catch {
        // Proceed without operation if workcenters are not accessible.
      }

      const bomVals: Record<string, unknown> = {
        product_tmpl_id: cuttingTmplId,
        type: 'normal',
        product_qty: 1,
        product_uom_id: panelUomId,
        company_id: false,
        bom_line_ids: [
          [0, 0, { product_id: rawProduct.id, product_qty: 1, product_uom_id: pieceUomId }],
        ],
        ...(tableSawWorkcenterId
          ? {
              operation_ids: [
                [0, 0, { name: cuttingServiceName, workcenter_id: tableSawWorkcenterId, time_cycle_manual: 60 }],
              ],
            }
          : {}),
      };
      const createdBomId = await odooCreate(cfg, 'mrp.bom', bomVals);
      if (Number.isInteger(createdBomId) && createdBomId > 0) {
        bomId = createdBomId;
        bomCreated = true;
      }
    }
  }

  return {
    status: boardStatus,
    product: rawProduct,
    serviceProduct: cuttingVariant || undefined,
    serviceCreated,
    bomId,
    bomCreated,
  };
}

export async function fetchOdooCustomers(cfg: OdooAddonSettings): Promise<CustomerRecord[]> {
  type Partner = { id: number; name: string; email: string | false; phone: string | false; mobile?: string | false;
    street: string | false; street2: string | false; city: string | false; zip: string | false;
    vat: string | false; state_id: [number, string] | false; country_id: [number, string] | false };
  const mobile = await odooAvailableFields(cfg, 'res.partner', ['mobile']);
  const partners = await odooSearchReadAll<Partner>(cfg, 'res.partner', [['active', '=', true], ['customer_rank', '>', 0]],
    ['id', 'name', 'email', 'phone', 'street', 'street2', 'city', 'zip', 'vat', 'state_id', 'country_id', ...mobile]);
  return partners.filter(partner => partner.name?.trim()).map(partner => ({
    id: `customer-odoo-${partner.id}`,
    odooPartnerId: partner.id,
    name: partner.name.trim(),
    email: partner.email || '',
    phone: partner.phone || '',
    cell: partner.mobile || '',
    address: [partner.street, partner.street2, partner.city, partner.zip].filter(Boolean).join(', '),
    taxRegistrationNo: partner.vat || '',
    areaName: partner.city || '',
    areaCode: partner.zip || '',
    province: partner.state_id ? partner.state_id[1] : '',
    country: partner.country_id ? partner.country_id[1] : '',
  }));
}

export interface EnsureOdooCustomerResult {
  status: 'existing' | 'created';
  partnerId: number;
  name: string;
}

/**
 * Checks whether a MaxCut customer already exists in Odoo (`res.partner`, active or archived)
 * by exact name, email, or phone/mobile. Creates it in Odoo only if absent.
 */
export async function ensureOdooCustomer(
  cfg: OdooAddonSettings,
  customer: Pick<
    CustomerRecord,
    'name' | 'email' | 'phone' | 'cell' | 'address' | 'deliveryAddress1' | 'deliveryAddress2' | 'areaName' | 'areaCode' | 'taxRegistrationNo'
  >
): Promise<EnsureOdooCustomerResult> {
  const cleanName = customer.name.trim().replace(/\s+/g, ' ');
  if (!cleanName) throw new Error('Customer name is required.');

  const cleanEmail = (customer.email || '').trim();
  const cleanPhone = (customer.phone || '').trim();
  const cleanCell = (customer.cell || '').trim();

  const partnerFields = await odooAvailableFields(cfg, 'res.partner', [
    'mobile',
    'customer_rank',
    'street',
    'street2',
    'city',
    'zip',
    'vat',
    'company_id',
  ]);

  // 1. Existence check across BOTH active and archived partners by exact name
  const byName = await odooSearchRead<{ id: number; name: string }>(
    cfg,
    'res.partner',
    [['active', 'in', [true, false]], ['name', '=ilike', cleanName]],
    ['id', 'name'],
    5
  );
  if (byName[0]?.id) {
    return { status: 'existing', partnerId: byName[0].id, name: byName[0].name };
  }

  // 2. Check by exact email if provided
  if (cleanEmail) {
    const byEmail = await odooSearchRead<{ id: number; name: string }>(
      cfg,
      'res.partner',
      [['active', 'in', [true, false]], ['email', '=ilike', cleanEmail]],
      ['id', 'name'],
      5
    );
    if (byEmail[0]?.id) {
      return { status: 'existing', partnerId: byEmail[0].id, name: byEmail[0].name };
    }
  }

  // 3. Check by phone / mobile if provided
  const phoneCandidates = [cleanPhone, cleanCell].filter((v) => v.length >= 6);
  for (const num of phoneCandidates) {
    const domain: unknown[] = partnerFields.has('mobile')
      ? [['active', 'in', [true, false]], '|', ['phone', '=', num], ['mobile', '=', num]]
      : [['active', 'in', [true, false]], ['phone', '=', num]];
    const byPhone = await odooSearchRead<{ id: number; name: string }>(
      cfg,
      'res.partner',
      domain,
      ['id', 'name'],
      5
    );
    if (byPhone[0]?.id) {
      return { status: 'existing', partnerId: byPhone[0].id, name: byPhone[0].name };
    }
  }

  // 4. Not found -> create new customer in Odoo `res.partner`
  const vals: Record<string, unknown> = {
    name: cleanName,
    ...(partnerFields.has('customer_rank') ? { customer_rank: 1 } : {}),
    ...(cleanEmail ? { email: cleanEmail } : {}),
    ...(cleanPhone ? { phone: cleanPhone } : {}),
    ...(cleanCell && partnerFields.has('mobile') ? { mobile: cleanCell } : {}),
    ...(partnerFields.has('street') && (customer.address || customer.deliveryAddress1)
      ? { street: (customer.address || customer.deliveryAddress1 || '').trim() }
      : {}),
    ...(partnerFields.has('street2') && customer.deliveryAddress2
      ? { street2: customer.deliveryAddress2.trim() }
      : {}),
    ...(partnerFields.has('city') && customer.areaName ? { city: customer.areaName.trim() } : {}),
    ...(partnerFields.has('zip') && customer.areaCode ? { zip: customer.areaCode.trim() } : {}),
    ...(partnerFields.has('vat') && customer.taxRegistrationNo ? { vat: customer.taxRegistrationNo.trim() } : {}),
    ...(partnerFields.has('company_id') ? { company_id: false } : {}),
  };

  const createdId = await odooCreate(cfg, 'res.partner', vals);
  if (!Number.isInteger(createdId) || createdId <= 0) {
    throw new Error(`Odoo did not return a valid partner ID when creating customer "${cleanName}".`);
  }
  return { status: 'created', partnerId: createdId, name: cleanName };
}

/**
 * Search Quotations / Sales Orders in Odoo (sale.order).
 */
export async function searchOdooSaleOrders(
  cfg: OdooAddonSettings,
  query: string,
  by: 'customer' | 'number' = 'number'
): Promise<OdooSaleOrderRecord[]> {
  const q = query.trim();
  if (!q) return [];
  return odooSearchRead<OdooSaleOrderRecord>(
    cfg, 'sale.order', [[by === 'customer' ? 'partner_id.name' : 'name', 'ilike', q]],
    ['id', 'name', 'partner_id', 'state', 'locked', 'date_order', 'create_date', 'user_id', 'company_id', 'amount_total', 'currency_id'],
    40, 'id desc'
  );
}

export async function fetchOdooOrderLinkDetails(cfg: OdooAddonSettings, link: { orderId: number; orderName: string }):
  Promise<{ order: OdooSaleOrderRecord; invoiceNumber?: string }> {
  const [order] = await odooSearchRead<OdooSaleOrderRecord & { invoice_ids?: number[] }>(cfg, 'sale.order',
    [['id', '=', link.orderId], ['name', '=', link.orderName]], ['id', 'name', 'partner_id', 'state', 'locked', 'invoice_ids'], 1);
  if (!order || order.id !== link.orderId || order.name !== link.orderName) {
    throw new Error('The Odoo order could not be verified. Search for it again.');
  }
  if (!Array.isArray(order.invoice_ids)) return { order };
  if (!order.invoice_ids.length) return { order, invoiceNumber: '' };

  try {
    const [invoice] = await odooSearchRead<{ name: string }>(cfg, 'account.move', [
      ['id', 'in', order.invoice_ids], ['move_type', '=', 'out_invoice'], ['state', '=', 'posted'],
      ['name', 'not in', [false, '/']],
    ], ['name'], 1, 'invoice_date desc, id desc');
    return { order, invoiceNumber: invoice?.name?.trim() || '' };
  } catch {
    // Sales users may be able to read the order but lack access to Accounting.
    return { order };
  }
}

export interface OdooPdfAttachment {
  filename: string;
  base64: string;
  mimetype?: string;
}

async function resolveOdooMentionPartner(
  cfg: OdooAddonSettings,
  userName: string
): Promise<{ partnerId: number; name: string } | null> {
  const q = userName.trim();
  if (!q) return null;
  try {
    const users = await odooSearchRead<{ id: number; name: string; partner_id: [number, string] | false }>(
      cfg,
      'res.users',
      [['active', '=', true], ['name', 'ilike', q]],
      ['id', 'name', 'partner_id'],
      5
    );
    const match = users.find((u) => Array.isArray(u.partner_id) && u.partner_id[0] > 0);
    if (match && Array.isArray(match.partner_id)) {
      return { partnerId: match.partner_id[0], name: match.partner_id[1] || match.name };
    }
  } catch {
    // Fall back to res.partner lookup if res.users is restricted.
  }
  try {
    const partners = await odooSearchRead<{ id: number; name: string }>(
      cfg,
      'res.partner',
      [['active', '=', true], ['name', 'ilike', q]],
      ['id', 'name'],
      5
    );
    if (partners[0]?.id) {
      return { partnerId: partners[0].id, name: partners[0].name };
    }
  } catch {
    // Best-effort lookup; never block sending the lognote.
  }
  return null;
}

export interface PostOdooJobSummaryOptions {
  mentionUserName?: string;
  /** When true, edit the last MaxCut Job Summary chatter lognote and replace its PDF attachment(s). */
  replaceLastLog?: boolean;
  lastSummaryMessageId?: number;
  lastSummaryAttachmentIds?: number[];
}

export interface PostOdooJobSummaryResult extends OdooSaleOrderRecord {
  summaryMessageId?: number;
  summaryAttachmentIds?: number[];
  summaryUpdated?: boolean;
}

export async function postOdooJobSummary(
  cfg: OdooAddonSettings,
  link: { orderId: number; orderName: string },
  lines: readonly string[],
  attachments?: OdooPdfAttachment | readonly OdooPdfAttachment[],
  mentionOrOptions?: string | PostOdooJobSummaryOptions
): Promise<PostOdooJobSummaryResult> {
  if (!Number.isInteger(link.orderId) || link.orderId < 1 || !link.orderName.trim()) throw new Error('Link an Odoo order first.');
  const options: PostOdooJobSummaryOptions =
    typeof mentionOrOptions === 'string'
      ? { mentionUserName: mentionOrOptions }
      : (mentionOrOptions ?? {});
  const attachmentList: OdooPdfAttachment[] = !attachments
    ? []
    : Array.isArray(attachments)
      ? [...attachments]
      : [attachments as OdooPdfAttachment];
  const hasLines = lines.some(line => line.trim());
  const hasAttachments = attachmentList.some(att => Boolean(att?.base64?.trim()));
  if (!hasLines && !hasAttachments) throw new Error('The job summary is empty.');
  const [order] = await odooSearchRead<OdooSaleOrderRecord>(cfg, 'sale.order',
    [['id', '=', link.orderId], ['name', '=', link.orderName]], ['id', 'name', 'partner_id', 'state', 'locked'], 1);
  if (!order || order.id !== link.orderId || order.name !== link.orderName) throw new Error('The linked order could not be verified. Search and link it again.');
  if (!['draft', 'sent', 'sale', 'done'].includes(order.state)) {
    throw new Error(`${order.name} is cancelled or inactive in Odoo and cannot receive a job summary.`);
  }
  const attachmentIds: number[] = [];
  for (const att of attachmentList) {
    if (!att?.base64?.trim()) continue;
    const safeFilename = (att.filename || `Job Summary - ${order.name}.pdf`).trim();
    const createdAttId = await odooCreate(cfg, 'ir.attachment', {
      name: safeFilename,
      type: 'binary',
      datas: att.base64,
      res_model: 'sale.order',
      res_id: order.id,
      mimetype: att.mimetype || 'application/pdf',
    });
    if (!Number.isInteger(createdAttId) || createdAttId <= 0) {
      throw new Error(`Odoo did not confirm the PDF attachment "${safeFilename}".`);
    }
    attachmentIds.push(createdAttId);
  }
  const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let mentionPrefix = '';
  const partnerIds: number[] = [];
  if (options.mentionUserName?.trim()) {
    const resolved = await resolveOdooMentionPartner(cfg, options.mentionUserName);
    if (resolved) {
      partnerIds.push(resolved.partnerId);
      mentionPrefix = `<p><a href="#" class="o_mail_redirect" data-oe-model="res.partner" data-oe-id="${resolved.partnerId}">@${escapeHtml(resolved.name)}</a></p>`;
    } else {
      mentionPrefix = `<p>@${escapeHtml(options.mentionUserName.trim())}</p>`;
    }
  }
  const body = mentionPrefix + lines.filter(l => l.trim()).map(line => `<p>${escapeHtml(line)}</p>`).join('');

  if (options.replaceLastLog) {
    let existingMsg: { id: number; attachment_ids?: number[] } | undefined;
    try {
      if (options.lastSummaryMessageId && options.lastSummaryMessageId > 0) {
        const [found] = await odooSearchRead<{ id: number; attachment_ids?: number[] }>(
          cfg,
          'mail.message',
          [
            ['id', '=', options.lastSummaryMessageId],
            ['model', '=', 'sale.order'],
            ['res_id', '=', order.id],
          ],
          ['id', 'attachment_ids'],
          1
        );
        existingMsg = found;
      }
      if (!existingMsg) {
        const [latest] = await odooSearchRead<{ id: number; attachment_ids?: number[] }>(
          cfg,
          'mail.message',
          [
            ['model', '=', 'sale.order'],
            ['res_id', '=', order.id],
            ['subject', '=', 'MaxCut Job Summary'],
          ],
          ['id', 'attachment_ids'],
          1,
          'id desc'
        );
        existingMsg = latest;
      }
    } catch {
      existingMsg = undefined;
    }

    if (existingMsg && Number.isInteger(existingMsg.id) && existingMsg.id > 0) {
      const oldAttachmentIds = Array.from(
        new Set([
          ...(Array.isArray(existingMsg.attachment_ids) ? existingMsg.attachment_ids : []),
          ...(options.lastSummaryAttachmentIds ?? []),
        ])
      ).filter((aid) => Number.isInteger(aid) && aid > 0 && !attachmentIds.includes(aid));
      try {
        const writeVals: Record<string, unknown> = {
          body,
          attachment_ids: [[6, 0, attachmentIds]],
          ...(partnerIds.length ? { partner_ids: partnerIds.map((pid) => [4, pid]) } : {}),
        };
        const updated = await odooWrite(cfg, 'mail.message', [existingMsg.id], writeVals);
        if (updated) {
          if (oldAttachmentIds.length > 0) {
            try {
              await odooUnlink(cfg, 'ir.attachment', oldAttachmentIds);
            } catch {
              // Best-effort cleanup of replaced attachments; the log already points to the new PDF(s).
            }
          }
          return {
            ...order,
            summaryMessageId: existingMsg.id,
            summaryAttachmentIds: attachmentIds,
            summaryUpdated: true,
          };
        }
      } catch {
        // Fall through to creating a new chatter message if editing the previous log is restricted.
      }
    }
  }

  const values = {
    subject: 'MaxCut Job Summary', body, body_is_html: true, message_type: 'comment', subtype_xmlid: 'mail.mt_note',
    ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}),
    ...(partnerIds.length ? { partner_ids: partnerIds } : {}),
    context: { mail_post_autofollow: false, mail_post_autofollow_author_skip: true },
  };
  const result = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<number | number[]>(cfg, 'sale.order', 'message_post', [[order.id]], values)
    : await callOdooJson2<number | number[]>(cfg, 'sale.order', 'message_post', { ids: [order.id], ...values });
  const id = Array.isArray(result) ? result[0] : result;
  if (!Number.isInteger(id) || id <= 0) throw new Error('Odoo did not confirm the note. Check the order chatter before sending again.');
  return {
    ...order,
    summaryMessageId: id,
    summaryAttachmentIds: attachmentIds,
    summaryUpdated: false,
  };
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

export async function fetchDefaultOdooQuotationTemplate(cfg: OdooAddonSettings): Promise<OdooQuotationTemplate | null> {
  const templates = await fetchOdooQuotationTemplates(cfg);
  if (cfg.defaultQuotationTemplateId) return templates.find(t => t.id === cfg.defaultQuotationTemplateId) ?? null;
  if (!templates.length) return null;
  const fields = ['company_id', 'sale_order_template_id'];
  const defaults = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<{ company_id?: number; sale_order_template_id?: number }>(cfg, 'sale.order', 'default_get', [fields])
    : await callOdooJson2<{ company_id?: number; sale_order_template_id?: number }>(cfg, 'sale.order', 'default_get', { fields_list: fields });
  let id = defaults.sale_order_template_id;
  if (!id && defaults.company_id && (await odooAvailableFields(cfg, 'res.company', ['sale_order_template_id'])).has('sale_order_template_id')) {
    const [company] = await odooSearchRead<{ sale_order_template_id: [number, string] | false }>(
      cfg, 'res.company', [['id', '=', defaults.company_id]], ['sale_order_template_id'], 1
    );
    if (company?.sale_order_template_id) id = company.sale_order_template_id[0];
  }
  return templates.find(template => template.id === id) ?? null;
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
  params: { partnerId: number; template?: OdooQuotationTemplate; clientOrderRef?: string; lines?: readonly OdooOrderLinePayload[] }
): Promise<OdooSaleOrderRecord> {
  if (!Number.isInteger(params.partnerId) || params.partnerId <= 0) throw new Error('Select an Odoo customer.');
  for (const line of params.lines || []) {
    if (line.display_type === 'line_section' || line.display_type === 'line_note') {
      if (!line.name?.trim()) {
        throw new Error('Section and note lines must have a name.');
      }
      continue;
    }
    if (!Number.isInteger(line.product_id) || Number(line.product_id) < 1 ||
        !Number.isFinite(line.product_uom_qty) || Number(line.product_uom_qty.toFixed(3)) <= 0 ||
        (line.price_unit !== undefined && !Number.isFinite(line.price_unit))) {
      throw new Error('Select matched Odoo products with positive quantities and valid prices.');
    }
  }

  const specification = { name: {}, state: {}, partner_id: { fields: { display_name: {} } } };
  type SavedDraft = { id: number; name: string; state: string; partner_id: { id: number; display_name: string } };

  // When no explicit template is specified, let Odoo apply its own default quotation template automatically.
  if (!params.template) {
    const orderLines: unknown[][] = [];
    if (params.lines?.length) {
      let sequence = 0;
      const hasExplicitSections = params.lines.some((line) => line.display_type === 'line_section');
      if (!hasExplicitSections) {
        orderLines.push([0, 0, { display_type: 'line_section', name: 'MaxCut Job Summary', sequence: (sequence += 10) }]);
      }
      for (const line of params.lines) {
        if (line.display_type === 'line_section' || line.display_type === 'line_note') {
          orderLines.push([0, 0, {
            display_type: line.display_type,
            name: line.name,
            sequence: (sequence += 10),
          }]);
        } else {
          orderLines.push([0, 0, {
            product_id: line.product_id,
            name: line.name,
            sequence: (sequence += 10),
            product_uom_qty: Number(line.product_uom_qty.toFixed(3)),
            ...(line.price_unit === undefined ? {} : { price_unit: Number(line.price_unit.toFixed(2)) }),
          }]);
        }
      }
    }
    const saveValues: Record<string, unknown> = {
      partner_id: params.partnerId,
      ...(params.clientOrderRef ? { client_order_ref: params.clientOrderRef } : {}),
      ...(orderLines.length ? { order_line: orderLines } : {}),
    };
    const rows = cfg.apiMode === 'jsonrpc'
      ? await callOdooJsonRpc<SavedDraft[]>(cfg, 'sale.order', 'web_save', [[], saveValues, specification])
      : await callOdooJson2<SavedDraft[]>(cfg, 'sale.order', 'web_save', { ids: [], vals: saveValues, specification });
    const draft = rows?.[0];
    if (!draft?.id || !draft.name || !draft.partner_id || draft.state !== 'draft') {
      throw new Error('Odoo did not return the saved quotation. Search for it before trying to create it again.');
    }
    return { ...draft, partner_id: [draft.partner_id.id, draft.partner_id.display_name] };
  }

  if (!Number.isInteger(params.template.id) || params.template.id <= 0) throw new Error('Select an Odoo quotation template.');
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
  if (params.lines?.length) {
    const templateValues = lines.map(command => command[2] as { product_id?: number; sequence?: number });
    const templateProducts = new Set(templateValues.map(line => line.product_id));
    const overlaps = params.lines.filter(line => !line.display_type && templateProducts.has(line.product_id));
    if (overlaps.length) throw new Error(`The default template already includes ${[...new Set(overlaps.map(line => line.name))].join(', ')}. Deselect those MaxCut lines before creating the quotation.`);
    let sequence = Math.max(0, ...templateValues.map(line => line.sequence || 0));
    const hasExplicitSections = params.lines.some((line) => line.display_type === 'line_section');
    if (!hasExplicitSections) {
      lines.push([0, 0, { display_type: 'line_section', name: 'MaxCut Job Summary', sequence: (sequence += 10) }]);
    }
    for (const line of params.lines) {
      if (line.display_type === 'line_section' || line.display_type === 'line_note') {
        lines.push([0, 0, { display_type: line.display_type, name: line.name, sequence: (sequence += 10) }]);
      } else {
        lines.push([0, 0, { product_id: line.product_id, name: line.name, sequence: (sequence += 10),
          product_uom_qty: Number(line.product_uom_qty.toFixed(3)),
          ...(line.price_unit === undefined ? {} : { price_unit: Number(line.price_unit.toFixed(2)) }) }]);
      }
    }
  }
  const options = prepareTemplateCommands(prepared.value.sale_order_option_ids);
  const saveValues = { ...vals, order_line: lines, ...(options.length ? { sale_order_option_ids: options } : {}) };
  const rows = cfg.apiMode === 'jsonrpc'
    ? await callOdooJsonRpc<SavedDraft[]>(cfg, 'sale.order', 'web_save', [[], saveValues, specification])
    : await callOdooJson2<SavedDraft[]>(cfg, 'sale.order', 'web_save', { ids: [], vals: saveValues, specification });
  const draft = rows?.[0];
  if (!draft?.id || !draft.name || !draft.partner_id || draft.state !== 'draft') {
    throw new Error('Odoo did not return the saved quotation. Search for it before trying to create it again.');
  }
  return { ...draft, partner_id: [draft.partner_id.id, draft.partner_id.display_name], templateName: params.template.name };
}
