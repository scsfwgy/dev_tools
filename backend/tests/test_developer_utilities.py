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


def test_formatting_preserves_json_tokens_and_indexes_paths():
    run_node(r"""
const assert = require('node:assert/strict');
(async () => {
  const { formatJsonText, indexJsonFields } = await import('./frontend/js/json-editor.mjs');
  const raw = String.raw`{"20":"b", "1":"a", "items":[{"a.b":9007199254740993}], "rate":1.2300e+400, "same":-0, "same":"\u0061  b"}`;
  const pretty = formatJsonText(raw, true);
  assert.match(pretty, /9007199254740993/);
  assert.match(pretty, /1\.2300e\+400/);
  assert.match(pretty, /"same": -0,\n\s*"same": "\\u0061  b"/);
  assert(pretty.indexOf('"20"') < pretty.indexOf('"1"'));
  assert.equal(formatJsonText(pretty, false), formatJsonText(raw, false));
  assert.equal(formatJsonText(' null ', true), 'null');
  assert.throws(() => formatJsonText('{"broken":1,}', false), SyntaxError);
  const field = indexJsonFields(pretty).find(item => item.name === 'a.b');
  assert.equal(field.path, '$.items[0]["a.b"]');
  assert.match(pretty.split('\n')[field.line], /"a\.b"/);
})().catch(error => { console.error(error); process.exitCode = 1; });
""")


def test_curl_conversion_keeps_method_headers_url_and_literal_body():
    run_node(r"""
const assert = require('node:assert/strict');
(async () => {
  const { parseCurlCommand, renderCurlCode } = await import('./frontend/js/curl-command.mjs');
  const body = '{"name":"a  b","price":"$42","escaped":"a\\\\b"}\n';
  const spec = parseCurlCommand("curl 'https://example.test/items?q=1' \\\n  -H 'Accept: application/json' \\\n  --data-raw '" + body + "' --compressed");
  assert.deepEqual(spec, {
    url: 'https://example.test/items?q=1', method: 'POST',
    headers: [['Accept', 'application/json'], ['Content-Type', 'application/x-www-form-urlencoded']],
    body, follow: false
  });
  for (const language of ['python', 'js', 'go', 'java', 'kotlin']) {
    const code = renderCurlCode(spec, language);
    assert.match(code, /https:\/\/example\.test\/items\?q=1/);
    assert.match(code, /a {2}b/);
    assert.match(code, /POST/);
    assert.match(code, /Accept/);
  }
  assert.match(renderCurlCode(spec, 'kotlin'), /\\\$42/);
  assert.match(renderCurlCode(spec, 'python'), /allow_redirects=False/);
  assert.equal(parseCurlCommand("curl --data-raw $'one\\ntwo' https://example.test").body, 'one\ntwo');
  assert.equal(parseCurlCommand("curl -d 'it'\\''s good' https://example.test").body, "it's good");
  const query = parseCurlCommand("curl -G https://example.test/?q=1 -d 'id=2' -d 'id=3' -L");
  assert.equal(query.url, 'https://example.test/?q=1&id=2&id=3');
  assert.equal(query.method, 'GET');
  assert.equal(query.body, null);
  assert.equal(query.follow, true);
  assert.equal(parseCurlCommand("curl --request='PATCH' --url=https://example.test --json='{}'").method, 'PATCH');
  assert.throws(() => parseCurlCommand('curl https://example.test -d @input.json'), /file/);
  assert.throws(() => parseCurlCommand('curl https://example.test && echo done'), /syntax/);
  assert.throws(() => parseCurlCommand("curl https://example.test -H 'Client: one' -H 'client: two'"), /header/);
  assert.throws(() => parseCurlCommand('curl https://example.test --unknown'), /option/);
  assert.throws(() => renderCurlCode({ ...spec, method: 'GET' }, 'js'), /bodyMethod/);
})().catch(error => { console.error(error); process.exitCode = 1; });
""")


def test_menu_search_and_favorites_leave_active_tool_content_in_place():
    run_node(r"""
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('frontend/js/app.js', 'utf8');
const list = { querySelectorAll: () => [] };
let toolRefreshes = 0;
let homeRefreshes = 0;
const context = {
  activeMenuId: 'json', currentHomeTab: 'categories', menuItems: [],
  loadFavorites: () => [], localStorage: { setItem() {} }, STORAGE_FAVORITES: 'favorites',
  document: { getElementById: id => id === 'menu-list' ? list : { value: 'json' }, querySelector: () => null },
  renderContent: () => toolRefreshes++, renderHomePanel: () => homeRefreshes++,
  t: key => key, showCopyToast() {}
};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('  function normalizeHomeSearch('), source.indexOf('  function searchHomeTools(')), context);
vm.runInContext(source.slice(source.indexOf('  function renderMenu()'), source.indexOf('  function selectMenu(')), context);
vm.runInContext(source.slice(source.indexOf('  function toggleFavorite('), source.indexOf('  function postGlobalClick(')), context);
context.renderMenu();
context.toggleFavorite('json');
assert.equal(toolRefreshes, 0);
context.activeMenuId = 'home';
context.currentHomeTab = 'favorites';
context.toggleFavorite('json');
assert.equal(toolRefreshes, 0);
assert.equal(homeRefreshes, 1);
""")
