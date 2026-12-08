'use strict';

const crypto = require('crypto');

const BASE_URL = 'https://ai.opendata.best';
const KEYS_URL = 'https://shop.opendata.best/pages/account/ai';
const BALANCE_URL = 'https://shop.opendata.best/pages/account/balance';
const MCP_PROTOCOL_VERSION = '2025-06-18';
// The service delivers at most 20 rows per source in one call.
const MAX_ROWS_PER_CALL = 20;
// Zapier stops an action after 30 seconds, so the service is asked to answer within 20.
const WAIT_SEC = 20;
const ARG_PREFIX = 'arg__';

const SLUG_RE = /^[a-z0-9][a-z0-9.-]{0,99}$/;
const ENDPOINT_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const JOB_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

const addApiKey = (request, z, bundle) => {
  const key = String((bundle.authData && bundle.authData.api_key) || '').trim();
  if (key && String(request.url).startsWith(BASE_URL)) {
    request.headers = request.headers || {};
    request.headers.Authorization = `Bearer ${key}`;
  }
  return request;
};

const errorBody = (response) => {
  try {
    const body = JSON.parse(response.content);
    if (body && typeof body.error === 'object' && body.error) return body.error;
  } catch (e) {
    // not JSON
  }
  return {};
};

const handleErrors = (response, z) => {
  if (response.status < 400) return response;
  const err = errorBody(response);
  const message = err.message || `OpenData Shop returned HTTP ${response.status}.`;
  if (response.status === 401) {
    throw new z.errors.Error(
      `OpenData Shop rejected the API key. Check it or create a new one at ${KEYS_URL}.`,
      'AuthenticationError',
      401
    );
  }
  if (response.status === 402) {
    const topUp = err.topUpUrl || BALANCE_URL;
    let text = err.message || 'Not enough OpenData balance for this job.';
    // The service's own message may already carry the top-up link and the no-charge note.
    if (!text.includes(topUp)) text += ` Top up your OpenData balance at ${topUp}.`;
    if (!/nothing was charged/i.test(text)) text += ' Nothing was charged.';
    throw new z.errors.Error(
      text,
      'InsufficientBalance',
      402
    );
  }
  if (response.status >= 500) {
    throw new z.errors.Error(
      `${err.message || `The data source could not complete this request (HTTP ${response.status}).`} Source errors and timeouts are never charged; if the job stopped partway, you pay only for the rows already delivered. Try again later.`,
      err.code || 'SourceError',
      response.status
    );
  }
  throw new z.errors.Error(message, err.code || 'ApiError', response.status);
};

const parseRpcBody = (text) => {
  let last;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    try {
      const msg = JSON.parse(line.slice(5).trim());
      if (msg && ('result' in msg || 'error' in msg)) last = msg;
    } catch (e) {
      // keep-alive or partial event
    }
  }
  if (last) return last;
  return JSON.parse(text);
};

const toolPayload = (result) => {
  if (result.structuredContent !== undefined) return result.structuredContent;
  for (const block of result.content || []) {
    if (block.type === 'text') {
      try {
        return JSON.parse(block.text);
      } catch (e) {
        return { text: block.text };
      }
    }
  }
  return {};
};

// The free catalog and account tools are served over MCP (JSON-RPC); paid collection uses REST.
const callTool = async (z, name, args) => {
  const response = await z.request({
    url: `${BASE_URL}/mcp`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
    },
    body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  let msg;
  try {
    msg = parseRpcBody(response.content);
  } catch (e) {
    throw new z.errors.Error('OpenData Shop returned a response that is not JSON.', 'BadResponse', response.status);
  }
  if (msg.error) {
    throw new z.errors.Error(msg.error.message || 'The request failed.', 'RpcError', response.status);
  }
  const result = msg.result || {};
  const data = toolPayload(result);
  if (result.isError) {
    const err = (data && data.error) || {};
    throw new z.errors.Error(err.message || 'The request failed.', err.code || 'ToolError', response.status);
  }
  return data;
};

const requireSlug = (z, value) => {
  const site = String(value || '').trim().toLowerCase();
  if (!SLUG_RE.test(site)) {
    throw new z.errors.Error('Choose a data source (the "site" value returned by Find Data Source).', 'InvalidInput', 400);
  }
  return site;
};

const requireEndpoint = (z, value) => {
  const endpoint = String(value || '').trim();
  if (!ENDPOINT_RE.test(endpoint)) {
    throw new z.errors.Error('Choose an endpoint of the data source, for example "search".', 'InvalidInput', 400);
  }
  return endpoint;
};

const requireJobId = (z, value) => {
  const jobId = String(value || '').trim();
  if (!JOB_ID_RE.test(jobId)) {
    throw new z.errors.Error('Enter the Job ID returned by Collect Rows.', 'InvalidInput', 400);
  }
  return jobId;
};

const clampRows = (value) => {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 1) return 5;
  return Math.min(n, MAX_ROWS_PER_CALL);
};

const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

const buildArguments = (z, inputData) => {
  const args = {};
  for (const [key, value] of Object.entries(inputData || {})) {
    if (!key.startsWith(ARG_PREFIX) || isBlank(value)) continue;
    args[key.slice(ARG_PREFIX.length)] = value;
  }
  const raw = String(inputData.arguments_json || '').trim();
  if (raw) {
    let extra;
    try {
      extra = JSON.parse(raw);
    } catch (e) {
      throw new z.errors.Error('Additional Inputs (JSON) must be a JSON object, for example {"query": "data engineer"}.', 'InvalidInput', 400);
    }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) {
      throw new z.errors.Error('Additional Inputs (JSON) must be a JSON object, not a list or a single value.', 'InvalidInput', 400);
    }
    Object.assign(args, extra);
  }
  delete args.maxResults;
  delete args.requestId;
  return args;
};

const humanize = (name) =>
  String(name)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

const scalarType = (t) => {
  if (t === 'integer') return 'integer';
  if (t === 'number') return 'number';
  if (t === 'boolean') return 'boolean';
  if (t === 'string' || t === undefined) return 'string';
  return null;
};

// Turns an endpoint's JSON input schema into Zapier input fields. Nested objects are left
// to the Additional Inputs (JSON) field.
const schemaToFields = (schema) => {
  const props = (schema && schema.properties) || {};
  const required = new Set((schema && schema.required) || []);
  const fields = [];
  for (const [name, prop] of Object.entries(props)) {
    if (name === 'maxResults' || name === 'requestId' || !prop || typeof prop !== 'object') continue;
    const declared = Array.isArray(prop.type) ? prop.type.find((t) => t !== 'null') : prop.type;
    const field = {
      key: `${ARG_PREFIX}${name}`,
      label: humanize(name),
      required: required.has(name),
    };
    if (prop.description) field.helpText = String(prop.description).slice(0, 1000);
    if (declared === 'array') {
      const items = prop.items || {};
      const itemType = scalarType(items.type);
      if (!itemType || itemType === 'boolean') continue;
      field.type = itemType;
      field.list = true;
      if (Array.isArray(items.enum)) field.choices = items.enum.map(String);
    } else {
      const type = scalarType(declared);
      if (!type) continue;
      field.type = type;
      if (Array.isArray(prop.enum)) field.choices = prop.enum.map(String);
      const d = prop.default;
      if (d !== undefined && d !== null && d !== '' && typeof d !== 'object') field.default = String(d);
    }
    fields.push(field);
  }
  return fields;
};

const jobOutput = (body, site) => {
  const data = body || {};
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const billing = (data.meta && data.meta.billing) || {};
  const done = Boolean(data.done);
  return {
    id: data.jobId || `${site}-${Date.now()}`,
    jobId: data.jobId || null,
    site,
    status: data.status || (done ? 'succeeded' : 'running'),
    done,
    rowCount: typeof data.rowCount === 'number' ? data.rowCount : rows.length,
    rowsBilled: typeof data.rowsBilled === 'number' ? data.rowsBilled : 0,
    chargedUsd: typeof billing.chargedMicrousd === 'number' ? billing.chargedMicrousd / 1e6 : null,
    hasMore: Boolean(data.hasMore),
    nextOffset: typeof data.nextOffset === 'number' ? data.nextOffset : data.rowsDelivered || 0,
    resultsUrl: data.resultsUrl || null,
    rows,
    rowsJson: JSON.stringify(rows),
  };
};

const newRequestId = () => `zapier-${crypto.randomUUID()}`;

module.exports = {
  BASE_URL,
  KEYS_URL,
  MAX_ROWS_PER_CALL,
  WAIT_SEC,
  ARG_PREFIX,
  addApiKey,
  handleErrors,
  parseRpcBody,
  callTool,
  requireSlug,
  requireEndpoint,
  requireJobId,
  clampRows,
  buildArguments,
  schemaToFields,
  jobOutput,
  newRequestId,
};
