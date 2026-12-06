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


@pytest.mark.parametrize("tool", ["fileinfo", "uuid", "subnet", "certificate", "totp"])
def test_public_utility_routes_are_isolated(client, tool):
    manifest = client.get("/api/tool-manifest").get_json()
    entry = next(item for item in manifest["tools"] if item["id"] == tool)
    assert entry["isolated"] and entry["indexable"] and entry["processing"] == "local"
    script_file = entry["script"].split("?", 1)[0]
    assert client.get(script_file).status_code == 200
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
  const context = { crypto: webcrypto, TextEncoder, Uint8Array, Uint32Array, BigInt, window: { __t: key => key } };
  const body = internals ? source.replace('return { init };', `return { init, ${internals} };`) : source;
  vm.runInNewContext(body, context);
  return context[global];
}

(async () => {
  const { digest } = utility('file-info', 'FileInfoTool');
  assert.equal(Buffer.from(await digest('abc', 'SHA-256', null)).toString('hex'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(Buffer.from(await digest('what do ya want for nothing?', 'SHA-256', 'Jefe')).toString('hex'),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  assert.notDeepEqual(await digest('abc', 'SHA-256', null), await digest('abc\n', 'SHA-256', null));

  const { generatePassword: generate, passwordGroups: groups } = utility('uuid', 'UuidTool');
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


@pytest.mark.parametrize("tool", ["linux", "image", "unitconvert", "totp"])
def test_new_local_tools_routes_sitemap_and_lazy_load(client, tool):
    frontend_dir = ROOT / "frontend"
    index_html = (frontend_dir / "index.html").read_text()
    manifest = client.get("/api/tool-manifest").get_json()
    entry = next(item for item in manifest["tools"] if item["id"] == tool)
    assert entry["indexable"] is True
    assert entry["processing"] == "local"
    script_file = entry["script"].split("?", 1)[0]
    assert script_file.lstrip("/") not in index_html
    script_res = client.get(script_file)
    assert script_res.status_code == 200
    assert "fetch(" not in script_res.get_data(as_text=True)
    if tool == "linux":
        linux_src = script_res.get_data(as_text=True)
        assert 'rel="noopener noreferrer"' in linux_src
        assert "systemctl status" in linux_src
        assert "fromOctal" in linux_src

    sitemap = client.get("/sitemap.xml").get_data(as_text=True)
    for lang in ("zh", "en"):
        path = f"/{lang}/tool/{tool}"
        page = client.get(path)
        assert page.status_code == 200
        assert f'<link rel="canonical" href="https://dev.tools24.uk{path}">' in page.get_data(as_text=True)
        assert f"https://dev.tools24.uk{path}" in sitemap


@pytest.mark.parametrize("legacy,target", [
    ("terminal", "/tool/linux?action=filetext"),
    ("chmod", "/tool/linux?action=chmod"),
    ("radix", "/tool/unitconvert?action=radix"),
    ("base64", "/tool/encoder?action=base64"),
    ("svg", "/tool/image?action=svg"),
    ("text-hash", "/tool/fileinfo?action=text-hash"),
    ("password", "/tool/uuid?action=password"),
    ("solid-color", "/tool/color?action=solid-color"),
    ("json-schema", "/tool/json?action=code"),
    ("md-table", "/tool/markdown?action=table"),
])
def test_merged_tool_routes_redirect_permanently(client, legacy, target):
    for lang in ("zh", "en"):
        res = client.get(f"/{lang}/tool/{legacy}")
        assert res.status_code == 308
        assert res.headers["Location"].endswith(f"/{lang}{target}")


def test_new_tools_core_logic_and_upgraded_tool_behaviors():
    run_node(r"""
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');

function loadTool(file, globalName) {
  const source = fs.readFileSync(`frontend/js/${file}`, 'utf8');
  const context = {
    crypto: webcrypto,
    TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, URL, URLSearchParams,
    btoa: str => Buffer.from(str, 'binary').toString('base64'),
    atob: b64 => Buffer.from(b64, 'base64').toString('binary'),
    window: { __t: key => key, __locale: { menu: { home: '首页' } } },
    document: { documentElement: { lang: 'zh-CN' } },
    Intl, Math, Number, String, Boolean, Object, Array, JSON, RegExp, Error, Date, Set, Map, BigInt, isFinite
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context[globalName];
}

(async () => {
  // 1. json-to-code (inside JsonTool)
  const j2c = loadTool('json-tool.js', 'JsonTool');
  const sample = JSON.stringify({ id: 1, items: [{ a: 1 }, { a: 2, b: 'hi' }] });
  for (const lang of ['typescript', 'kotlin', 'swift', 'dart', 'go', 'python']) {
    const code = j2c.generateModels(sample, { language: lang, rootName: 'Order' });
    assert(code.includes('Order'), `missing Order for ${lang}`);
    assert(code.includes('Item'), `missing Item for ${lang}`);
  }
  assert.match(j2c.generateModels(sample, { language: 'typescript' }), /b\?: string \| null;/);

  // 2. svg (inside ImageTool)
  const svgTool = loadTool('image-tool.js', 'ImageTool');
  const clean = svgTool.sanitizeSvg('<svg onload="alert(1)"><script>evil()</script><a href="javascript:alert(1)"><circle cx="5" cy="5" r="4"/></a></svg>');
  assert(!clean.includes('<script'));
  assert(!clean.includes('onload'));
  assert(!clean.includes('javascript:'));
  const opt = svgTool.optimizeSvg('<!-- comment --><svg><metadata>meta</metadata><path d="M1.23456 2.0000"/></svg>', { precision: 2 });
  assert(!opt.includes('comment'));
  assert(!opt.includes('metadata'));
  assert(opt.includes('1.23'));

  // 3. radix (inside UnitConvertTool)
  const radix = loadTool('unitconvert-tool.js', 'UnitConvertTool');
  const signed64 = radix.convertValue(-1n, 64, true);
  assert.equal(signed64.dec, '-1');
  assert.equal(signed64.hex, 'FFFFFFFFFFFFFFFF');
  const bw = radix.bitwiseOps(0xFFn, 0x0Fn, 2, 32, false);
  assert.equal(bw.and.hex, '0xF');
  assert.equal(bw.xor.hex, '0xF0');
  assert.equal(bw.shl.hex, '0x3FC');

  // 4. totp RFC 6238 test vector (secret ASCII "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ)
  const totp = loadTool('totp-tool.js', 'TotpTool');
  assert.equal(typeof totp.deactivate, 'function');
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const tv1 = await totp.generateTotp(rfcSecret, { algorithm: 'SHA-1', digits: 8, period: 30, timestampSec: 59 });
  assert.equal(tv1.code, '94287082');
  const uri = totp.parseOtpAuthUri('otpauth://totp/Acme:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme&algorithm=SHA256&digits=8&period=60');
  assert.equal(uri.algorithm, 'SHA-256');
  assert.equal(uri.digits, 8);
  assert.equal(uri.period, 60);

  // 5. chmod & linux groups (inside LinuxTool)
  const chmod = loadTool('linux-tool.js', 'LinuxTool');
  assert.equal(chmod.fromOctal('755').fileSymbolic, '-rwxr-xr-x');
  assert.equal(chmod.fromOctal('4755').fileSymbolic, '-rwsr-xr-x');
  assert.equal(chmod.fromSymbolic('-rwxr-xr-x').octal, '755');
  assert.equal(chmod.fromSymbolic('drwxrwxrwt').octal4, '1777');
  assert.equal(chmod._groups.length, 8);

  // 6. md-table (inside MdTool)
  const mdTable = loadTool('md-tool.js', 'MdTool');
  const parsed = mdTable.parseTabularInput('Name\tRole\nAlice\tAdmin');
  assert.equal(parsed.rows.length, 2);
  const md = mdTable.renderMarkdownTable({ rows: [['A|B', 'C'], ['1', '2']], alignments: ['left', 'right'] });
  assert(md.includes('A\\|B'));
  assert(md.includes(':---') && md.includes('---:'));
  assert.equal(mdTable.parseMarkdownTable(md).rows[0][0], 'A|B');

  // 7. jwt ref table fix + RS256 / ES256 Web Crypto verify
  const jwt = loadTool('jwt-tool.js', 'JwtTool');
  const refHtml = jwt.buildRefTable();
  assert(!refHtml.includes('<td>"https://auth.example.com"</td><td><code>"https://auth.example.com"</code></td>'));
  assert(refHtml.includes('签发 JWT 的主体标识'));

  const b64u = buf => Buffer.from(buf).toString('base64url');
  const rsaPair = await webcrypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']
  );
  const rsaSigningInput = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ sub: '42' }))}`;
  const rsaSig = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', rsaPair.privateKey, new TextEncoder().encode(rsaSigningInput));
  const rsaJwt = `${rsaSigningInput}.${b64u(rsaSig)}`;
  const rsaJwk = JSON.stringify(await webcrypto.subtle.exportKey('jwk', rsaPair.publicKey));
  assert.equal(await jwt.verifySignature(rsaJwt, rsaJwk), true);

  const ecPair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const ecSigningInput = `${b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT' }))}.${b64u(JSON.stringify({ sub: '42' }))}`;
  const ecSig = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, ecPair.privateKey, new TextEncoder().encode(ecSigningInput));
  const ecJwt = `${ecSigningInput}.${b64u(ecSig)}`;
  const ecSpki = Buffer.from(await webcrypto.subtle.exportKey('spki', ecPair.publicKey)).toString('base64');
  const ecPem = `-----BEGIN PUBLIC KEY-----\n${ecSpki}\n-----END PUBLIC KEY-----`;
  assert.equal(await jwt.verifySignature(ecJwt, ecPem), true);

  // 8. color contrast & scale
  const color = loadTool('color-tool.js', 'ColorTool');
  assert.equal(Math.round(color.contrastRatio('#000000', '#FFFFFF')), 21);
  assert.equal(color.generateScale('#58A6FF').length, 11);

  // 9. cron 6-field + description
  const cron = loadTool('cron-tool.js', 'CronTool');
  const runs = cron.nextRuns('*/15 * * * * *', 'UTC', 3, new Date('2026-01-01T00:00:00Z'));
  assert.equal(runs[0].toISOString(), '2026-01-01T00:00:15.000Z');
  assert.equal(runs[1].toISOString(), '2026-01-01T00:00:30.000Z');
  assert(cron.describeCron('0 9 * * 1-5', 'en').includes('09:00'));

  // 10. encoder HTML / JSON escape / Punycode
  const encoder = loadTool('encoder-tool.js', 'EncoderTool');
  assert.equal(encoder.encodeHtml('<div a="1">'), '&lt;div a=&quot;1&quot;&gt;');
  assert.equal(encoder.decodeHtml('&lt;div a=&quot;1&quot;&gt;'), '<div a="1">');
  assert.equal(encoder.unescapeJsonString(encoder.escapeJsonString('a\nb"c')), 'a\nb"c');
  assert.equal(encoder.punycodeEncode('中文.example'), 'xn--fiq228c.example');
  assert.equal(encoder.punycodeDecode('xn--fiq228c.example'), '中文.example');

  // 11. lifecycle cleanup exports
  const ts = loadTool('timestamp-tool.js', 'TimestampTool');
  const qr = loadTool('qrcode-tool.js', 'QrcodeTool');
  const img = loadTool('image-tool.js', 'ImageTool');
  assert.equal(typeof ts.deactivate, 'function');
  assert.equal(typeof qr.deactivate, 'function');
  assert.equal(typeof img.deactivate, 'function');
})().catch(error => { console.error(error); process.exitCode = 1; });
""")
