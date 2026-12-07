'use strict';

const nock = require('nock');
const zapier = require('zapier-platform-core');

const App = require('../index');
const { schemaToFields, parseRpcBody } = require('../lib/api');

const appTester = zapier.createAppTester(App);
const API = 'https://ai.opendata.best';
const KEY = 'odk_testkey1234';
const authData = { api_key: KEY };

const rpc = (structuredContent) => ({ jsonrpc: '2.0', id: 1, result: { structuredContent, isError: false } });

const PACKS = {
  packs: [
    { vertical: 'jobs', sites: ['jobs-one', 'jobs-two'], siteCount: 2, endpointCount: 2, mcpUrl: `${API}/pack/jobs/mcp` },
    { vertical: 'travel', sites: ['travel-one'], siteCount: 1, endpointCount: 1, mcpUrl: `${API}/pack/travel/mcp` },
  ],
  count: 2,
};

const SCHEMA = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Search words.' },
    searchType: { type: 'string', enum: ['models', 'datasets'], default: 'models' },
    detailUrls: { type: 'array', items: { type: 'string' } },
    page: { type: 'integer', default: 1 },
    remote: { type: 'boolean' },
    filters: { type: 'object', properties: {} },
    maxResults: { type: 'integer', default: 10 },
  },
  required: ['query'],
};

beforeAll(() => nock.disableNetConnect());
afterEach(() => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  expect(pending).toEqual([]);
});
afterAll(() => nock.enableNetConnect());

describe('authentication', () => {
  it('checks the key with the free account usage tool and sends it as a bearer token', async () => {
    let sent;
    nock(API)
      .matchHeader('authorization', `Bearer ${KEY}`)
      .post('/mcp', (body) => {
        sent = body;
        return true;
      })
      .reply(200, rpc({ balanceMicrousd: 135000, heldMicrousd: 0, tier: 'AI_WALLET' }));
    const result = await appTester(App.authentication.test, { authData });
    expect(sent.method).toBe('tools/call');
    expect(sent.params).toEqual({ name: 'get_account_usage', arguments: {} });
    expect(result.balanceMicrousd).toBe(135000);
  });

  it('reads an event-stream reply', async () => {
    const event = `event: message\ndata: ${JSON.stringify(rpc({ tier: 'AI_WALLET' }))}\n\n`;
    nock(API).post('/mcp').reply(200, event, { 'Content-Type': 'text/event-stream' });
    const result = await appTester(App.authentication.test, { authData });
    expect(result.tier).toBe('AI_WALLET');
  });

  it('explains a rejected key', async () => {
    nock(API).post('/mcp').reply(401, { error: { code: 'authentication_required', message: 'no' } });
    await expect(appTester(App.authentication.test, { authData })).rejects.toThrow(/rejected the API key/);
  });

  it('refuses a value that is not an API key without calling the service', async () => {
    await expect(appTester(App.authentication.test, { authData: { api_key: 'sk-other' } })).rejects.toThrow(/start with odk_/);
  });

  it('labels the connection with the last four characters of the key', () => {
    expect(App.authentication.connectionLabel({}, { authData })).toBe('API key ending in 1234');
  });
});

describe('new data source trigger', () => {
  it('lists every source with a stable id', async () => {
    nock(API).get('/packs').reply(200, PACKS);
    const rows = await appTester(App.triggers.new_source.operation.perform, { authData, inputData: {} });
    expect(rows.map((r) => r.id)).toEqual(['jobs-one', 'jobs-two', 'travel-one']);
    expect(rows[0]).toEqual({ id: 'jobs-one', site: 'jobs-one', vertical: 'jobs', packMcpUrl: `${API}/pack/jobs/mcp` });
  });

  it('filters by vertical', async () => {
    nock(API).get('/packs').reply(200, PACKS);
    const rows = await appTester(App.triggers.new_source.operation.perform, { authData, inputData: { vertical: 'travel' } });
    expect(rows.map((r) => r.id)).toEqual(['travel-one']);
  });
});

describe('find data source', () => {
  it('maps catalog matches', async () => {
    let sent;
    nock(API)
      .post('/mcp', (body) => {
        sent = body.params;
        return true;
      })
      .reply(200, rpc({
        count: 1,
        matches: [{ site: 'jobs-one', title: 'Job Listings', category: 'Jobs', vertical: 'jobs', shortDescription: 'Postings.', unitPriceMicrousd: 5000, maxRows: 20, endpoints: ['detail', 'search'] }],
      }));
    const rows = await appTester(App.searches.find_source.operation.perform, { authData, inputData: { query: ' jobs ' } });
    expect(sent).toEqual({ name: 'search_sources', arguments: { query: 'jobs', limit: 10 } });
    expect(rows).toEqual([{
      id: 'jobs-one', site: 'jobs-one', title: 'Job Listings', category: 'Jobs', vertical: 'jobs',
      description: 'Postings.', endpoints: 'detail, search', unitPriceUsd: 0.005, maxRowsPerCall: 20,
    }]);
  });
});

describe('collect rows', () => {
  const done = {
    jobId: 'job_abc', status: 'succeeded', done: true, rowCount: 1, rowsBilled: 1, hasMore: false, nextOffset: 1,
    resultsUrl: `${API}/s/jobs-one/v1/jobs/job_abc/results?offset=1`,
    rows: [{ title: 'Data Engineer' }],
    meta: { billing: { mode: 'wallet', chargedMicrousd: 5000 } },
  };

  it('posts the endpoint inputs with a 20 row cap, a wait under the Zapier timeout and a fresh request id', async () => {
    let sent;
    nock(API)
      .matchHeader('authorization', `Bearer ${KEY}`)
      .post('/s/jobs-one/v1/search', (body) => {
        sent = body;
        return true;
      })
      .query({ wait: '20' })
      .reply(200, done);
    const out = await appTester(App.creates.collect_rows.operation.perform, {
      authData,
      inputData: {
        site: 'jobs-one', endpoint: 'search', arg__query: 'data engineer', arg__page: 2, arg__remote: '',
        arg__detailUrls: [], arguments_json: '{"filters": {"remote": true}, "maxResults": 99}', max_rows: 500,
      },
    });
    expect(sent.requestId).toMatch(/^zapier-[0-9a-f-]{36}$/);
    delete sent.requestId;
    expect(sent).toEqual({ query: 'data engineer', page: 2, filters: { remote: true }, maxResults: 20 });
    expect(out).toMatchObject({ jobId: 'job_abc', done: true, rowCount: 1, rowsBilled: 1, chargedUsd: 0.005, nextOffset: 1 });
    expect(out.rows).toEqual([{ title: 'Data Engineer' }]);
    expect(JSON.parse(out.rowsJson)).toEqual([{ title: 'Data Engineer' }]);
  });

  it('defaults to 5 rows', async () => {
    let sent;
    nock(API).post('/s/jobs-one/v1/search', (body) => { sent = body; return true; }).query(true).reply(200, done);
    await appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } });
    expect(sent.maxResults).toBe(5);
  });

  it('returns the job id when the job is still running', async () => {
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(202, {
      jobId: 'job_run', status: 'running', done: false, rowsDelivered: 0, resultsUrl: `${API}/s/jobs-one/v1/jobs/job_run/results?offset=0`,
    });
    const out = await appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } });
    expect(out).toMatchObject({ jobId: 'job_run', status: 'running', done: false, rowCount: 0, rowsBilled: 0, nextOffset: 0, rows: [] });
  });

  it('treats zero rows as success', async () => {
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(200, { jobId: 'job_0', status: 'succeeded', done: true, rows: [], rowCount: 0, rowsBilled: 0, meta: { billing: { chargedMicrousd: 0 } } });
    const out = await appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } });
    expect(out).toMatchObject({ rowCount: 0, rowsBilled: 0, chargedUsd: 0, rows: [] });
  });

  it('points to the Balance page when the balance is too low', async () => {
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(402, {
      error: { code: 'insufficient_balance', message: 'Balance too low.', topUpUrl: 'https://shop.opendata.best/pages/account/balance', charged: false },
    });
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } })
    ).rejects.toThrow(/Balance too low\. Top up your OpenData balance at https:\/\/shop\.opendata\.best\/pages\/account\/balance\. Nothing was charged\./);
  });

  it('keeps the service 402 message when it already has the link and the no-charge note', async () => {
    const live = 'Not enough OpenData balance for this job. Nothing was charged. Top up at https://shop.opendata.best/pages/account/balance or ask for fewer rows (a smaller maxResults).';
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(402, {
      error: { code: 'insufficient_balance', message: live, topUpUrl: 'https://shop.opendata.best/pages/account/balance', charged: false },
    });
    const err = await appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } }).catch((e) => e);
    expect(JSON.parse(err.message).message).toBe(live);
  });
  it('explains source failures without a body', async () => {
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(502, 'Bad Gateway');
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arg__query: 'x' } })
    ).rejects.toThrow(/could not complete this request \(HTTP 502\)\. Source errors and timeouts are never charged/);
  });

  it('passes input errors through', async () => {
    nock(API).post('/s/jobs-one/v1/search').query(true).reply(422, { error: { code: 'missing_target', message: 'Set query.', charged: false } });
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search' } })
    ).rejects.toThrow(/Set query\./);
  });

  it('rejects a malformed source or endpoint without calling the service', async () => {
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: '../mcp', endpoint: 'search' } })
    ).rejects.toThrow(/Choose a data source/);
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'a/b' } })
    ).rejects.toThrow(/Choose an endpoint/);
  });

  it('rejects Additional Inputs that are not a JSON object', async () => {
    await expect(
      appTester(App.creates.collect_rows.operation.perform, { authData, inputData: { site: 'jobs-one', endpoint: 'search', arguments_json: '[1]' } })
    ).rejects.toThrow(/must be a JSON object/);
  });

  it('builds input fields from the endpoint schema', async () => {
    nock(API).post('/mcp').reply(200, rpc({ site: 'jobs-one', endpoints: { search: { summary: 'Search', inputSchema: SCHEMA } } }));
    const dynamic = App.creates.collect_rows.operation.inputFields.find((f) => typeof f === 'function');
    const fields = await appTester(dynamic, { authData, inputData: { site: 'jobs-one', endpoint: 'search' } });
    expect(fields.map((f) => f.key)).toEqual(['arg__query', 'arg__searchType', 'arg__detailUrls', 'arg__page', 'arg__remote']);
    expect(fields[0]).toMatchObject({ label: 'Query', required: true, type: 'string', helpText: 'Search words.' });
    expect(fields[1]).toMatchObject({ label: 'Search Type', choices: ['models', 'datasets'], default: 'models' });
    expect(fields[2]).toMatchObject({ type: 'string', list: true });
    expect(fields[3]).toMatchObject({ type: 'integer', default: '1' });
    expect(fields[4]).toMatchObject({ type: 'boolean' });
  });

  it('shows no endpoint fields until a source and endpoint are chosen', async () => {
    const dynamic = App.creates.collect_rows.operation.inputFields.find((f) => typeof f === 'function');
    expect(await appTester(dynamic, { authData, inputData: { site: 'jobs-one' } })).toEqual([]);
  });

  it('lists endpoints of the chosen source for the dropdown', async () => {
    nock(API).post('/mcp').reply(200, rpc({ site: 'jobs-one', endpoints: { search: { summary: 'Search postings' }, detail: {} } }));
    const rows = await appTester(App.triggers.list_endpoints.operation.perform, { authData, inputData: { site: 'jobs-one' } });
    expect(rows).toEqual([{ id: 'search', name: 'search: Search postings' }, { id: 'detail', name: 'detail' }]);
  });
});

describe('get job results', () => {
  it('reads the next page with the row cap and wait', async () => {
    nock(API)
      .get('/s/jobs-one/v1/jobs/job_abc/results')
      .query({ offset: '3', limit: '20', wait: '20' })
      .reply(200, { jobId: 'job_abc', status: 'succeeded', done: true, rowCount: 2, rowsBilled: 2, hasMore: false, nextOffset: 5, rows: [{ a: 1 }, { a: 2 }] });
    const out = await appTester(App.creates.get_job_results.operation.perform, { authData, inputData: { site: 'jobs-one', job_id: 'job_abc', offset: 3 } });
    expect(out).toMatchObject({ jobId: 'job_abc', rowCount: 2, nextOffset: 5, hasMore: false });
  });

  it('leaves rate limits to Zapier, which retries after Retry-After', async () => {
    nock(API).get('/s/jobs-one/v1/jobs/job_abc/results').query(true).reply(429, { error: { code: 'busy', message: 'Busy.' } }, { 'Retry-After': '30' });
    await expect(
      appTester(App.creates.get_job_results.operation.perform, { authData, inputData: { site: 'jobs-one', job_id: 'job_abc' } })
    ).rejects.toThrow(/"delay":30/);
  });
});

describe('helpers', () => {
  it('skips nested objects and maxResults in schemas', () => {
    expect(schemaToFields(SCHEMA).map((f) => f.key)).not.toContain('arg__filters');
    expect(schemaToFields(SCHEMA).map((f) => f.key)).not.toContain('arg__maxResults');
  });

  it('takes the last JSON-RPC message of an event stream', () => {
    const text = 'data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\n';
    expect(parseRpcBody(text).result).toEqual({ ok: true });
  });
});
