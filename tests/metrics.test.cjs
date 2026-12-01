const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function handler(fetch, configured = true) {
  const exports = {};
  const alerts = [];
  const code = ts.transpileModule(fs.readFileSync('app/api/metrics/route.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, require: () => ({ sendAlert: async (...args) => alerts.push(args) }),
    fetch, process: { env: configured ? { SERVER_URL: 'https://analytics.example.com' } : {} },
    URL, Response, AbortSignal, console: { log() {}, error() {} },
  });
  return { GET: exports.GET, alerts };
}

test('successful reads bypass cache and forward the freshness timestamp', async () => {
  const { GET } = handler(async (url, options) => {
    assert.equal(options.cache, 'no-store');
    assert.equal(url.hostname, 'analytics.example.com');
    assert.equal(url.pathname, '/metricsdate');
    assert.equal(url.searchParams.get('startDate'), '2026-01-01');
    return Response.json({ status: 200, data: { flow: 2 }, updatedAt: '2026-01-01T12:00:00Z' });
  });
  const response = await GET(new Request('https://dashboard.example.com/api/metrics?startDate=2026-01-01&endDate=2026-01-02'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const result = await response.json();
  assert.equal(result.data.flow, 2);
  assert.equal(result.updatedAt, '2026-01-01T12:00:00Z');
});

test('storage outages, bad JSON, and transport failures return sanitized 503s', async () => {
  for (const fetch of [
    async () => Response.json({ error: 'private upstream detail' }, { status: 503 }),
    async () => new Response('invalid'),
    async () => { throw new Error('private transport detail'); },
  ]) {
    const { GET, alerts } = handler(fetch);
    const response = await GET(new Request('https://dashboard.example.com/api/metrics'));
    assert.equal(response.status, 503);
    assert.equal(alerts.length, 0);
    assert.doesNotMatch(await response.text(), /private/);
  }
});

test('missing server configuration does not call upstream', async () => {
  const { GET } = handler(async () => assert.fail('unexpected request'), false);
  assert.equal((await GET(new Request('https://dashboard.example.com/api/metrics'))).status, 503);
});
