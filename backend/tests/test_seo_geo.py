import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

import pytest

from routes.site import _related_links, public_tool_ids
from tool_data import TOOL_REGISTRY, TOOL_SUBPAGES


ROOT = Path(__file__).resolve().parents[2]


def test_llms_txt_and_robots_expose_geo_directory(client):
    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    robots_text = robots.get_data(as_text=True)
    assert "Sitemap: https://dev.tools24.uk/sitemap.xml" in robots_text
    assert "/llms.txt" in robots_text

    llms = client.get("/llms.txt")
    assert llms.status_code == 200
    assert "text/plain" in llms.content_type
    llms_text = llms.get_data(as_text=True)
    assert "https://github.com/scsfwgy/dev_tools" in llms_text
    assert "connect-src 'self'" in llms_text
    assert "/llms-full.txt" in llms_text
    for tool_id in public_tool_ids():
        assert f"/en/tool/{tool_id}" in llms_text
        assert f"/zh/tool/{tool_id}" in llms_text
    assert "/en/linux/chmod" in llms_text
    assert "/zh/image/svg-optimizer" in llms_text

    llms_full = client.get("/llms-full.txt")
    assert llms_full.status_code == 200
    full_text = llms_full.get_data(as_text=True)
    assert "- Features:" in full_text
    assert "- Q:" in full_text


def test_og_card_and_social_meta_tags(client):
    og = client.get("/og-card.png")
    assert og.status_code == 200
    assert "image/png" in og.content_type
    data = og.get_data()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    width, height = struct.unpack(">II", data[16:24])
    assert (width, height) == (1200, 630)

    home_html = client.get("/en/").get_data(as_text=True)
    assert '<meta property="og:image" content="https://dev.tools24.uk/og-card.png">' in home_html
    assert '<meta name="twitter:card" content="summary_large_image">' in home_html
    assert '<meta name="twitter:image" content="https://dev.tools24.uk/og-card.png">' in home_html


def test_schema_org_categories_organization_and_search_action(client):
    def extract_schema(path):
        html = client.get(path).get_data(as_text=True)
        match = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
        assert match, f"missing JSON-LD on {path}"
        return json.loads(match.group(1))["@graph"]

    home_graph = extract_schema("/en/")
    org = next(item for item in home_graph if item["@type"] == "Organization")
    assert org["name"] == "Tools24"
    assert "https://github.com/scsfwgy/dev_tools" in org["sameAs"]
    website = next(item for item in home_graph if item["@type"] == "WebSite")
    assert website["potentialAction"]["@type"] == "SearchAction"
    assert "/en/?q={search_term_string}" in website["potentialAction"]["target"]

    expected_categories = {
        "jwt": "DeveloperApplication",
        "tax": "FinanceApplication",
        "super-mario": "GameApplication",
        "history-events": "EducationalApplication",
        "image": "UtilitiesApplication",
    }
    for tool_id, expected_category in expected_categories.items():
        graph = extract_schema(f"/zh/tool/{tool_id}")
        app = next(item for item in graph if item["@type"] == "WebApplication")
        assert app["applicationCategory"] == expected_category
        assert app["codeRepository"] == "https://github.com/scsfwgy/dev_tools"
        assert app["dateModified"]


@pytest.mark.parametrize("tool_id,subpage", [
    ("linux", "chmod"),
    ("image", "svg-optimizer"),
    ("uuid", "password-generator"),
    ("fileinfo", "text-hash"),
    ("json", "to-code"),
    ("markdown", "table-editor"),
    ("color", "wcag-contrast"),
    ("unitconvert", "radix"),
    ("encoder", "base64-file"),
])
def test_new_long_tail_subpages_routes_sitemap_schema_and_isolation(client, tool_id, subpage):
    sitemap = client.get("/sitemap.xml").get_data(as_text=True)
    for lang in ("zh", "en"):
        path = f"/{lang}/{tool_id}/{subpage}"
        res = client.get(path)
        assert res.status_code == 200
        body = res.get_data(as_text=True)
        assert f'<link rel="canonical" href="https://dev.tools24.uk{path}">' in body
        assert f"https://dev.tools24.uk{path}" in sitemap
        assert '"@type": "FAQPage"' in body
        assert '"@type": "BreadcrumbList"' in body
        if TOOL_REGISTRY[tool_id].get("isolated"):
            assert "connect-src 'self'" in res.headers.get("Content-Security-Policy", "")
        else:
            assert "Content-Security-Policy" not in res.headers

    node = shutil.which("node")
    if node and TOOL_REGISTRY[tool_id].get("isolated"):
        appended = []
        index_html = (ROOT / "frontend" / "index.html").read_text(encoding="utf-8")
        inline_match = re.search(r"function isStrictLocalToolRoute.*?</script>", index_html, re.S)
        assert inline_match
        snippet = inline_match.group(0).replace("</script>", "").replace(
            "<!--ISOLATED_TOOLS-->",
            " ".join(k for k, v in TOOL_REGISTRY.items() if v.get("isolated")),
        )
        completed = subprocess.run(
            [
                node, "-e",
                f"""
const assert = require('node:assert/strict');
const vm = require('node:vm');
const appended = [];
const ctx = {{
  gtag: () => {{}}, clarity: () => {{}}, va: () => {{}},
  dataLayer: [],
  document: {{ createElement: t => ({{ setAttribute(){{}} }}), head: {{ appendChild: n => appended.push(n) }} }},
  location: {{ pathname: '/zh/{tool_id}/{subpage}' }},
  addEventListener: () => {{}}
}};
ctx.window = ctx;
vm.runInNewContext({json.dumps(snippet)} + '; loadAnalytics();', ctx);
assert.equal(appended.length, 0);
""",
            ],
            cwd=ROOT, capture_output=True, text=True, check=True,
        )
        assert completed.returncode == 0


def test_topical_related_links_ssr_reference_snippets_and_manifest_guides(client):
    for lang in ("zh", "en"):
        for tool_id in public_tool_ids():
            links = _related_links(lang, tool_id)
            assert 2 <= len(links) <= 10, f"unexpected related count for {tool_id}: {len(links)}"

    for ref_tool in ("linux", "http", "git", "docker", "kubernetes"):
        body = client.get(f"/en/tool/{ref_tool}").get_data(as_text=True)
        assert "<table><thead><tr>" in body

    manifest = client.get("/api/tool-manifest").get_json()
    jwt_entry = next(t for t in manifest["tools"] if t["id"] == "jwt")
    assert "guide" in jwt_entry
    assert jwt_entry["guide"]["zh-CN"]["faq"]
    assert jwt_entry["guide"]["en"]["related"]
    linux_entry = next(t for t in manifest["tools"] if t["id"] == "linux")
    assert "chmod" in linux_entry["subpageGuides"]
