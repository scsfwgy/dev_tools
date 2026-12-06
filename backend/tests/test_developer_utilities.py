import shutil
import subprocess
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[2]


def run_node(program):
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js is required for browser script checks")
    result = subprocess.run([node, "-e", program], cwd=ROOT, capture_output=True, text=True, timeout=15)
    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize("tool", ["text-hash", "password", "subnet", "certificate"])
def test_public_utility_routes_are_isolated(client, tool):
    manifest = client.get("/api/tool-manifest").get_json()
    entry = next(item for item in manifest["tools"] if item["id"] == tool)
    assert entry["isolated"] and entry["indexable"] and entry["processing"] == "local"
    assert client.get(entry["script"]).status_code == 200
    sitemap = client.get("/sitemap.xml").get_data(as_text=True)
    for lang in ("zh", "en"):
        path = f"/{lang}/tool/{tool}"
        page = client.get(path)
        assert page.status_code == 200
        assert "connect-src 'self'" in page.headers["Content-Security-Policy"]
        assert f'<link rel="canonical" href="https://dev.tools24.uk{path}">' in page.get_data(as_text=True)
        assert f"https://dev.tools24.uk{path}" in sitemap


def test_web_crypto_and_cidr_calculations():
    run_node(r"""
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');

function utility(file, global, internals) {
  const source = fs.readFileSync(`frontend/js/${file}-tool.js`, 'utf8');
  const context = { crypto: webcrypto, TextEncoder, Uint8Array, window: { __t: key => key } };
  vm.runInNewContext(source.replace('return { init };', `return { init, ${internals} };`), context);
  return context[global];
}

(async () => {
  const { digest } = utility('text-hash', 'TextHashTool', 'digest');
  assert.equal(Buffer.from(await digest('abc', 'SHA-256', null)).toString('hex'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(Buffer.from(await digest('what do ya want for nothing?', 'SHA-256', 'Jefe')).toString('hex'),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  assert.notDeepEqual(await digest('abc', 'SHA-256', null), await digest('abc\n', 'SHA-256', null));

  const { generate, groups } = utility('password', 'PasswordTool', 'generate, groups');
  for (const length of [4, 20, 128]) {
    const value = generate(length, Object.values(groups));
    assert.equal(value.length, length);
    for (const group of Object.values(groups)) assert([...value].some(char => group.includes(char)));
  }
  assert.match(generate(24, [groups.digits]), /^\d{24}$/);

  const { calculate } = utility('subnet', 'SubnetTool', 'calculate');
  const { ipaddr } = await import('./frontend/js/vendor/developer-tools/ipaddr.mjs');
  const range = calculate(ipaddr, '192.168.1.42/24');
  const facts = Object.fromEntries(range.rows);
  assert.equal(facts['subnetTool.network'], '192.168.1.0/24');
  assert.equal(facts['subnetTool.broadcast'], '192.168.1.255');
  assert.equal(facts['subnetTool.usable'], '192.168.1.1 – 192.168.1.254');
  assert.equal(range.contains('192.168.1.255'), true);
  assert.equal(range.contains('192.168.2.1'), false);
  assert.throws(() => range.contains('127.1'));
  assert.equal(Object.fromEntries(calculate(ipaddr, '10.0.0.0/31').rows)['subnetTool.usable'], '10.0.0.0 – 10.0.0.1');
  assert.equal(Object.fromEntries(calculate(ipaddr, '10.0.0.1/32').rows)['subnetTool.count'], '1');
  assert.equal(Object.fromEntries(calculate(ipaddr, '10.0.0.1/0').rows)['subnetTool.count'], '4294967296');
  const ipv6 = calculate(ipaddr, '2001:db8::1/64');
  assert.equal(Object.fromEntries(ipv6.rows)['subnetTool.count'], '18446744073709551616');
  assert.equal(ipv6.contains('2001:db8::ffff'), true);
  assert.equal(ipv6.contains('192.168.1.42'), false);
  assert.throws(() => calculate(ipaddr, '::1/129'));
  assert.throws(() => calculate(ipaddr, '192.168.001.0/24'));
})().catch(error => { console.error(error); process.exitCode = 1; });
""")


def test_sql_formatter_and_schema_worker_use_local_dependencies():
    run_node(r"""
const assert = require('node:assert/strict');

(async () => {
  const { formatSql } = await import('./frontend/js/vendor/developer-tools/sql.mjs');
  for (const dialect of ['sql', 'mysql', 'postgresql', 'sqlite']) {
    assert.match(formatSql('select id from records where id=42', dialect), /^SELECT\s+id\s+FROM\s+records\s+WHERE\s+id = 42$/);
  }
  assert.match(formatSql('select `id` from `records`', 'mysql'), /`records`/);
  assert.match(formatSql("select 'value'::text", 'postgresql'), /'value'::text/);

  let reply;
  global.self = { location: { search: '' }, postMessage: result => { reply = result; } };
  require('./frontend/js/schema-worker.js');
  const check = async (schema, data) => {
    await self.onmessage({ data: { schema: JSON.stringify(schema), data: JSON.stringify(data) } });
    return reply;
  };
  const schema = { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } };
  assert.equal((await check(schema, { id: 42 })).status, 'valid');
  assert.deepEqual((await check(schema, { id: '42' })).errors[0], { path: '/id', rule: 'type', params: { type: 'integer' } });
  assert.equal((await check({ type: 'string', format: 'email' }, 'invalid')).status, 'invalidData');
  assert.equal((await check({ $schema: 'https://json-schema.org/draft/2020-12/schema', prefixItems: [{ type: 'integer' }] }, ['42'])).status, 'invalidData');
  assert.equal((await check({ definitions: { str: { type: 'string' } }, $ref: '#/definitions/str' }, 'hello')).status, 'valid');
  assert.equal((await check({ $ref: 'https://example.invalid/remote' }, {})).status, 'invalidSchema');
  assert.equal((await check({ $async: true, type: 'integer' }, '42')).status, 'invalidSchema');
  assert.equal((await check({ $schema: 'https://json-schema.org/draft-04/schema#' }, {})).status, 'unsupportedDraft');
})().catch(error => { console.error(error); process.exitCode = 1; });
""")
