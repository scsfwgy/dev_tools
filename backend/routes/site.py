"""Site and SEO routes."""
import hashlib
import html
import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from flask import Blueprint, Response, abort, jsonify, redirect, send_from_directory

import app_settings
from http_utils import _client_ip
from tool_data import HOME_META, TOOLS, TOOL_REGISTRY, TOOL_SUBPAGES

site_bp = Blueprint("site", __name__)
HOME_TABS = frozenset({"favorites", "categories", "recommended"})


def content_last_modified():
    override = os.getenv("SEO_LAST_MODIFIED")
    if override:
        return override
    try:
        result = subprocess.run(
            [
                "git", "log", "-1", "--format=%cs", "--",
                "backend/app.py", "backend/tool_data.py", "backend/routes/site.py",
                "frontend/index.html", "frontend/css", "frontend/js", "frontend/locales",
                "frontend/data",
            ],
            cwd=app_settings.FRONTEND_DIR.parent,
            check=True,
            capture_output=True,
            text=True,
            timeout=2,
        )
        if result.stdout.strip():
            return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    content_paths = [
        Path(__file__),
        app_settings.FRONTEND_DIR / "js" / "app.js",
        app_settings.FRONTEND_DIR / "locales" / "zh-CN.json",
        app_settings.FRONTEND_DIR / "locales" / "en.json",
    ]
    latest_mtime = max(path.stat().st_mtime for path in content_paths)
    return datetime.fromtimestamp(latest_mtime, tz=timezone.utc).date().isoformat()


def asset_version():
    """Return a cache-busting version suited to deployment or local editing.

    Deployed assets use an explicit build version or Vercel's commit SHA and
    can therefore be cached immutably. Local files use a stat fingerprint so
    an uncommitted edit changes the URL without requiring a Git commit.
    """
    explicit_version = os.getenv("ASSET_VERSION")
    if explicit_version:
        return explicit_version.strip()[:16]
    vercel_sha = os.getenv("VERCEL_GIT_COMMIT_SHA")
    if vercel_sha:
        return vercel_sha.strip()[:8]
    digest = hashlib.sha256()
    asset_paths = [app_settings.FRONTEND_DIR / "index.html"]
    for directory in ("css", "js", "locales", "data"):
        root = app_settings.FRONTEND_DIR / directory
        if root.exists():
            asset_paths.extend(path for path in root.rglob("*") if path.is_file())
    for path in sorted(asset_paths):
        try:
            stat = path.stat()
        except OSError:
            continue
        digest.update(str(path.relative_to(app_settings.FRONTEND_DIR)).encode("utf-8"))
        digest.update(f":{stat.st_mtime_ns}:{stat.st_size}".encode("ascii"))
    return "dev-" + digest.hexdigest()[:12]


def immutable_asset_cache_enabled():
    """Whether asset URLs are tied to an explicit immutable build version."""
    return bool(os.getenv("ASSET_VERSION") or os.getenv("VERCEL_GIT_COMMIT_SHA"))


def public_tool_ids():
    return [tool_id for tool_id, config in sorted(TOOL_REGISTRY.items(), key=lambda item: item[1]["order"]) if config["indexable"]]


def render_spa(lang, tool_id, indexable=True, subpage=None):
    template = (app_settings.FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    seo_tool_id = tool_id if tool_id and indexable else None
    meta = TOOLS[seo_tool_id][lang] if seo_tool_id else HOME_META[lang]
    if subpage:
        meta = {**meta, **TOOL_SUBPAGES[tool_id][subpage][lang]}
    path = f"/{lang}/{tool_id}/{subpage}" if subpage else (f"/{lang}/tool/{tool_id}" if tool_id else f"/{lang}/")
    canonical = f"{app_settings.SITE_URL}{path}"
    paired_path = f"/{tool_id}/{subpage}" if subpage else (f"/tool/{tool_id}" if tool_id else "/")
    replacements = {
        "<!--SEO_HTML_LANG-->": "zh-CN" if lang == "zh" else "en",
        "<!--SEO_ROBOTS-->": "index,follow" if indexable else "noindex,nofollow",
        "<!--SEO_TITLE-->": html.escape(meta["title"], quote=True),
        "<!--SEO_DESCRIPTION-->": html.escape(meta["description"], quote=True),
        "<!--SEO_KEYWORDS-->": html.escape(meta["keywords"], quote=True),
        "<!--SEO_CANONICAL-->": canonical,
        "<!--SEO_HREFLANG_ZH-->": f"{app_settings.SITE_URL}/zh{paired_path}",
        "<!--SEO_HREFLANG_EN-->": f"{app_settings.SITE_URL}/en{paired_path}",
        "<!--SEO_HREFLANG_DEFAULT-->": f"{app_settings.SITE_URL}/zh{paired_path}",
        "<!--SEO_OG_LOCALE-->": "zh_CN" if lang == "zh" else "en_US",
        "<!--SEO_OG_LOCALE_ALTERNATE-->": "en_US" if lang == "zh" else "zh_CN",
        "<!--SEO_SCHEMA-->": html.escape(json.dumps(build_schema(lang, seo_tool_id, canonical, meta, subpage=subpage), ensure_ascii=False), quote=False),
        "<!--SEO_CONTENT-->": build_seo_content(lang, seo_tool_id, meta, subpage=subpage) if indexable else "",
        "<!--SEO_ASSET_VERSION-->": asset_version(),
        "<!--ISOLATED_TOOLS-->": " ".join(tool for tool, config in TOOL_REGISTRY.items() if config.get("isolated")),
    }
    for marker, value in replacements.items():
        template = template.replace(marker, value)
    response = Response(template, mimetype="text/html")
    response.headers["Content-Language"] = "zh-CN" if lang == "zh" else "en"
    if TOOL_REGISTRY.get(tool_id, {}).get("isolated"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; "
            "font-src 'self' data:; "
            "media-src 'self' blob:; "
            "connect-src 'self'; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        )
    return response


TOOL_SCHEMA_CATEGORIES = {
    "tax": "FinanceApplication",
    "mortgage": "FinanceApplication",
    "exchange": "FinanceApplication",
    "focus": "GameApplication",
    "ball-game": "GameApplication",
    "predator-game": "GameApplication",
    "cycle-game": "GameApplication",
    "war-game": "GameApplication",
    "fish-game": "GameApplication",
    "life-sim": "GameApplication",
    "pelican-bike": "GameApplication",
    "super-mario": "GameApplication",
    "literacy": "EducationalApplication",
    "history-events": "EducationalApplication",
    "math-curiosities": "EducationalApplication",
    "translate": "UtilitiesApplication",
    "area-search": "UtilitiesApplication",
    "content": "UtilitiesApplication",
    "mindmap": "UtilitiesApplication",
    "image": "UtilitiesApplication",
    "unitconvert": "UtilitiesApplication",
    "color": "UtilitiesApplication",
}


def build_schema(lang, tool_id, canonical, meta, subpage=None):
    modified = content_last_modified()
    repo_url = "https://github.com/scsfwgy/dev_tools"
    org = {
        "@type": "Organization",
        "@id": f"{app_settings.SITE_URL}/#organization",
        "name": "Tools24",
        "url": app_settings.SITE_URL,
        "sameAs": [repo_url],
    }
    application = {
        "@type": "WebApplication",
        "@id": f"{canonical}#application",
        "name": meta["name"],
        "url": canonical,
        "description": meta["description"],
        "applicationCategory": TOOL_SCHEMA_CATEGORIES.get(tool_id, "DeveloperApplication") if tool_id else "DeveloperApplication",
        "operatingSystem": "Any",
        "inLanguage": "zh-CN" if lang == "zh" else "en",
        "dateModified": modified,
        "publisher": {"@id": org["@id"]},
        "codeRepository": repo_url,
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
        "isAccessibleForFree": True,
        "browserRequirements": "Requires JavaScript and a modern web browser",
        "featureList": meta.get("features", []),
    }
    if tool_id:
        faq_entries = meta.get("faq", TOOLS[tool_id][lang]["faq"])
        faq = {
            "@type": "FAQPage",
            "@id": f"{canonical}#faq",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": question,
                    "acceptedAnswer": {"@type": "Answer", "text": answer},
                }
                for question, answer in faq_entries
            ],
        }
        application["mainEntity"] = {"@id": faq["@id"]}
        crumbs = [
            {"@type": "ListItem", "position": 1, "name": HOME_META[lang]["name"], "item": f"{app_settings.SITE_URL}/{lang}/"},
        ]
        if subpage:
            crumbs.append({"@type": "ListItem", "position": 2, "name": TOOLS[tool_id][lang]["name"], "item": f"{app_settings.SITE_URL}/{lang}/tool/{tool_id}"})
            crumbs.append({"@type": "ListItem", "position": 3, "name": meta["name"], "item": canonical})
        else:
            crumbs.append({"@type": "ListItem", "position": 2, "name": meta["name"], "item": canonical})
        breadcrumb = {
            "@type": "BreadcrumbList",
            "@id": f"{canonical}#breadcrumb",
            "itemListElement": crumbs,
        }
        return {"@context": "https://schema.org", "@graph": [org, application, faq, breadcrumb]}
    website = {
        "@type": "WebSite",
        "@id": f"{canonical}#website",
        "name": meta["name"],
        "url": canonical,
        "description": meta["description"],
        "inLanguage": "zh-CN" if lang == "zh" else "en",
        "publisher": {"@id": org["@id"]},
        "potentialAction": {
            "@type": "SearchAction",
            "target": f"{app_settings.SITE_URL}/{lang}/?q={{search_term_string}}",
            "query-input": "required name=search_term_string",
        },
    }
    return {"@context": "https://schema.org", "@graph": [org, website, application]}


RELATED_TOOLS = {
    "device": ("subnet", "fileinfo", "color", "url"),
    "json": ("format", "converter", "diff", "encoder", "jwt"),
    "visualization": ("function", "json", "converter", "mindmap"),
    "function": ("visualization", "math-curiosities", "unitconvert", "color"),
    "format": ("json", "diff", "markdown", "converter"),
    "timestamp": ("cron", "url", "jwt", "uuid"),
    "cron": ("timestamp", "linux", "regex", "url"),
    "unitconvert": ("color", "timestamp", "exchange", "function"),
    "color": ("image", "unitconvert", "visualization", "qrcode"),
    "regex": ("diff", "text", "format", "url"),
    "url": ("http", "curl", "encoder", "timestamp"),
    "http": ("curl", "url", "jwt", "linux"),
    "subnet": ("http", "linux", "device", "certificate"),
    "encoder": ("jwt", "crypto", "url", "fileinfo"),
    "uuid": ("crypto", "totp", "jwt", "timestamp"),
    "crypto": ("certificate", "jwt", "totp", "encoder", "fileinfo"),
    "totp": ("jwt", "crypto", "uuid", "certificate"),
    "certificate": ("crypto", "jwt", "subnet", "http"),
    "android": ("flutter", "ios", "json", "color"),
    "flutter": ("android", "ios", "json", "ai"),
    "ios": ("android", "flutter", "json", "ai"),
    "translate": ("text", "markdown", "content", "area-search"),
    "git": ("linux", "docker", "kubernetes", "diff"),
    "linux": ("docker", "kubernetes", "git", "subnet"),
    "docker": ("kubernetes", "linux", "git", "curl"),
    "kubernetes": ("docker", "linux", "http", "curl"),
    "ai": ("linux", "git", "json", "markdown"),
    "qrcode": ("url", "image", "encoder", "color"),
    "curl": ("http", "url", "jwt", "content"),
    "diff": ("format", "json", "text", "regex"),
    "text": ("diff", "regex", "markdown", "encoder"),
    "tax": ("mortgage", "exchange", "unitconvert"),
    "mortgage": ("tax", "exchange", "unitconvert"),
    "exchange": ("tax", "mortgage", "unitconvert"),
    "focus": ("math-curiosities", "literacy", "history-events"),
    "ball-game": ("predator-game", "cycle-game", "war-game", "fish-game"),
    "predator-game": ("ball-game", "cycle-game", "war-game", "life-sim"),
    "cycle-game": ("predator-game", "war-game", "ball-game", "fish-game"),
    "war-game": ("cycle-game", "predator-game", "fish-game", "ball-game"),
    "fish-game": ("ball-game", "predator-game", "war-game", "cycle-game"),
    "life-sim": ("history-events", "area-search", "pelican-bike"),
    "pelican-bike": ("super-mario", "fish-game", "focus"),
    "super-mario": ("pelican-bike", "focus", "ball-game"),
    "math-curiosities": ("function", "visualization", "unitconvert", "focus"),
    "image": ("converter", "color", "qrcode", "fileinfo"),
    "converter": ("json", "markdown", "image", "text"),
    "fileinfo": ("encoder", "crypto", "image", "converter"),
    "mindmap": ("markdown", "visualization", "text", "converter"),
    "literacy": ("translate", "history-events", "focus"),
    "markdown": ("converter", "format", "mindmap", "text"),
    "content": ("curl", "linux", "url", "markdown"),
    "jwt": ("totp", "crypto", "encoder", "certificate", "json"),
    "history-events": ("area-search", "life-sim", "literacy"),
    "area-search": ("history-events", "translate", "unitconvert"),
}


SSR_REFERENCE_SNIPPETS = {
    "linux": {
        "zh": ("高频 Linux / 终端命令速览", ["命令", "用途", "示例"], [
            ("grep -rn 'err' .", "递归正则检索文本", "grep -rn 'error' /var/log/"),
            ("find . -name '*.log'", "按名称与时间查找文件", "find . -name '*.log' -mtime -7"),
            ("chmod 755 / 644", "修改文件与目录权限位", "chmod 755 script.sh && chmod 600 ~/.ssh/id_ed25519"),
            ("systemctl status", "检查 systemd 服务运行状态", "systemctl status nginx --no-pager"),
            ("journalctl -u -f", "实时追踪服务错误日志", "journalctl -u nginx -f --since '1 hour ago'"),
            ("ss -tulpn", "查看监听端口与所属进程", "sudo ss -tulpn"),
            ("df -hT & du -sh", "检查磁盘分区容量与目录占用", "df -hT && du -sh /* 2>/dev/null | sort -h"),
            ("tar -czvf / -xzvf", "打包与解压 .tar.gz 归档", "tar -czvf backup.tar.gz ./dir"),
            ("rsync -avz", "增量同步远程目录", "rsync -avz src/ user@host:/dst/"),
        ]),
        "en": ("Essential Linux & Terminal Commands", ["Command", "Purpose", "Example"], [
            ("grep -rn 'err' .", "Recursive regex text search", "grep -rn 'error' /var/log/"),
            ("find . -name '*.log'", "Find files by name and mtime", "find . -name '*.log' -mtime -7"),
            ("chmod 755 / 644", "Change POSIX file mode bits", "chmod 755 script.sh && chmod 600 ~/.ssh/id_ed25519"),
            ("systemctl status", "Inspect systemd unit health", "systemctl status nginx --no-pager"),
            ("journalctl -u -f", "Follow systemd service logs", "journalctl -u nginx -f --since '1 hour ago'"),
            ("ss -tulpn", "List listening TCP/UDP sockets", "sudo ss -tulpn"),
            ("df -hT & du -sh", "Inspect disk usage and mounts", "df -hT && du -sh /* 2>/dev/null | sort -h"),
            ("tar -czvf / -xzvf", "Create or extract tar.gz archives", "tar -czvf backup.tar.gz ./dir"),
            ("rsync -avz", "Efficient delta file sync", "rsync -avz src/ user@host:/dst/"),
        ]),
    },
    "http": {
        "zh": ("常见 HTTP 状态码与缓存头速览", ["状态码 / Header", "含义", "常见场景"], [
            ("200 OK / 204", "请求成功 / 无响应体成功", "REST GET/DELETE 接口标准返回"),
            ("301 / 308", "永久重定向（308 严格保留请求方法）", "域名规范化、旧路由永久迁移"),
            ("304 Not Modified", "协商缓存命中，沿用本地缓存", "ETag / If-None-Match 命中"),
            ("400 / 422", "语法错误 / 参数校验失败", "JSON 字段类型或必填项校验未通过"),
            ("401 / 403", "未认证凭据无效 / 已认证但无权限", "Bearer Token 过期 (401) 与角色权限不足 (403)"),
            ("404 / 429", "资源不存在 / 触发限流", "检查路由或遵守 Retry-After 退避"),
            ("502 / 504", "上游网关错误 / 网关超时", "Nginx 反代后端崩溃或响应超时"),
            ("Cache-Control", "no-store 禁存；no-cache 需先重验证", "Content-Security-Policy 限制可执行脚本与外连域"),
        ]),
        "en": ("Common HTTP Status Codes & Headers", ["Code / Header", "Meaning", "Typical Usage"], [
            ("200 OK / 204", "Success / Success without body", "Standard REST GET/DELETE responses"),
            ("301 / 308", "Permanent redirect (308 preserves method)", "Canonical URL and legacy route migrations"),
            ("304 Not Modified", "Conditional cache hit", "ETag / If-None-Match validation"),
            ("400 / 422", "Malformed syntax / Validation error", "Invalid JSON payload or schema failure"),
            ("401 / 403", "Unauthenticated / Forbidden", "Expired token (401) vs insufficient role permission (403)"),
            ("404 / 429", "Not Found / Too Many Requests", "Missing route or rate limit with Retry-After"),
            ("502 / 504", "Bad Gateway / Gateway Timeout", "Upstream crash or reverse proxy timeout"),
            ("Cache-Control", "no-store disables caching; no-cache revalidates", "Use CSP headers to restrict script and connect origins"),
        ]),
    },
    "git": {
        "zh": ("高频 Git 工作流命令速览", ["命令", "作用", "示例"], [
            ("git status -sb", "精简查看当前分支与改动状态", "git status -sb"),
            ("git switch -c", "基于当前提交创建并切换分支", "git switch -c feat/seo-geo"),
            ("git diff --staged", "查看已暂存区代码差异", "git diff --staged"),
            ("git commit --amend", "修改最近一次提交或补充遗漏改动", "git commit --amend --no-edit"),
            ("git rebase -i", "交互式整理/合并本地提交历史", "git rebase -i HEAD~3"),
            ("git cherry-pick", "将特定提交复制到当前分支", "git cherry-pick <commit-hash>"),
            ("git stash push -u", "暂存工作区与未跟踪文件", "git stash push -u -m 'wip'"),
            ("git reflog", "找回误 reset 或丢失分支的提交引用", "git reflog -n 20"),
        ]),
        "en": ("Essential Git Workflow Commands", ["Command", "Purpose", "Example"], [
            ("git status -sb", "Compact branch and working tree status", "git status -sb"),
            ("git switch -c", "Create and switch to a new branch", "git switch -c feat/seo-geo"),
            ("git diff --staged", "Inspect staged changes before commit", "git diff --staged"),
            ("git commit --amend", "Amend the most recent commit", "git commit --amend --no-edit"),
            ("git rebase -i", "Squash or reorder local commit history", "git rebase -i HEAD~3"),
            ("git cherry-pick", "Apply a specific commit onto current branch", "git cherry-pick <commit-hash>"),
            ("git stash push -u", "Stash tracked and untracked edits", "git stash push -u -m 'wip'"),
            ("git reflog", "Recover commits after accidental reset", "git reflog -n 20"),
        ]),
    },
    "docker": {
        "zh": ("高频 Docker 与 Compose 命令速览", ["命令", "说明", "示例"], [
            ("docker ps -a", "查看运行中与已退出的容器", "docker ps -a"),
            ("docker build -t", "按 Dockerfile 构建本地镜像", "docker build -t app:1.0 ."),
            ("docker logs -f", "实时追踪容器标准输出日志", "docker logs -f --tail 100 web"),
            ("docker exec -it", "在运行中容器内启动交互 Shell", "docker exec -it web sh"),
            ("docker compose up -d", "后台拉起多容器服务栈", "docker compose up -d --build"),
            ("docker system df", "检查镜像、容器与卷占用并清理", "docker system df && docker image prune"),
        ]),
        "en": ("Essential Docker & Compose Commands", ["Command", "Purpose", "Example"], [
            ("docker ps -a", "List running and stopped containers", "docker ps -a"),
            ("docker build -t", "Build an image from Dockerfile", "docker build -t app:1.0 ."),
            ("docker logs -f", "Follow container stdout/stderr logs", "docker logs -f --tail 100 web"),
            ("docker exec -it", "Open interactive shell in container", "docker exec -it web sh"),
            ("docker compose up -d", "Start Compose stack in background", "docker compose up -d --build"),
            ("docker system df", "Inspect disk usage and prune images", "docker system df && docker image prune"),
        ]),
    },
    "kubernetes": {
        "zh": ("高频 kubectl 运维命令速览", ["命令", "说明", "示例"], [
            ("kubectl get pods", "查看 Pod 状态与节点分布", "kubectl get pods -A -o wide"),
            ("kubectl describe", "排查 Pod 调度与事件详情", "kubectl describe pod web-0"),
            ("kubectl logs -f", "追踪容器实时日志或上次崩溃日志", "kubectl logs -f deploy/api -c app --previous"),
            ("kubectl exec -it", "进入 Pod 容器交互调试", "kubectl exec -it web-0 -- sh"),
            ("kubectl apply -f", "声明式应用或更新 YAML 资源", "kubectl apply -f k8s/deployment.yaml"),
            ("kubectl rollout", "检查与回滚 Deployment 发布", "kubectl rollout status deploy/api"),
        ]),
        "en": ("Essential kubectl Commands", ["Command", "Purpose", "Example"], [
            ("kubectl get pods", "List pods across namespaces", "kubectl get pods -A -o wide"),
            ("kubectl describe", "Inspect pod events and scheduling errors", "kubectl describe pod web-0"),
            ("kubectl logs -f", "Stream logs or previous crashed run", "kubectl logs -f deploy/api -c app --previous"),
            ("kubectl exec -it", "Open interactive shell in a pod", "kubectl exec -it web-0 -- sh"),
            ("kubectl apply -f", "Declaratively apply manifests", "kubectl apply -f k8s/deployment.yaml"),
            ("kubectl rollout", "Monitor or undo a Deployment rollout", "kubectl rollout status deploy/api"),
        ]),
    },
}


def _related_link_entries(lang, tool_id, subpage=None):
    entries = []
    seen_paths = set()

    def add(path, label, tid, sp=None):
        if path in seen_paths:
            return
        seen_paths.add(path)
        entries.append({"path": path, "label": label, "toolId": tid, "subpage": sp})

    if subpage:
        add(f"/{lang}/tool/{tool_id}", TOOLS[tool_id][lang]["name"], tool_id, None)
    for sub_slug, sub_langs in TOOL_SUBPAGES.get(tool_id, {}).items():
        if sub_slug == subpage:
            continue
        add(f"/{lang}/{tool_id}/{sub_slug}", sub_langs[lang]["name"], tool_id, sub_slug)
    for related_id in RELATED_TOOLS.get(tool_id, ()):
        if related_id in TOOLS:
            add(f"/{lang}/tool/{related_id}", TOOLS[related_id][lang]["name"], related_id, None)
    return entries


def _related_links(lang, tool_id, subpage=None):
    return [(item["path"], item["label"]) for item in _related_link_entries(lang, tool_id, subpage)]


def _render_ssr_snippet(lang, tool_id):
    snippet = SSR_REFERENCE_SNIPPETS.get(tool_id, {}).get(lang)
    if not snippet:
        return ""
    heading, cols, rows = snippet
    ths = "".join(f"<th>{html.escape(c)}</th>" for c in cols)
    trs = "".join(
        "<tr>" + "".join(f"<td>{'<code>' + html.escape(cell) + '</code>' if i != 1 else html.escape(cell)}</td>" for i, cell in enumerate(row)) + "</tr>"
        for row in rows
    )
    return f"<h2>{html.escape(heading)}</h2><table><thead><tr>{ths}</tr></thead><tbody>{trs}</tbody></table>"


def build_seo_content(lang, tool_id, meta, subpage=None):
    nav = "".join(
        f'<li><a href="/{lang}/tool/{tool_id_item}">{html.escape(TOOLS[tool_id_item][lang]["name"])}</a></li>'
        for tool_id_item in public_tool_ids()
    )
    if not tool_id:
        heading = html.escape(meta["name"])
        intro = html.escape(meta["intro"])
        return (
            '<section class="seo-content">'
            f"<h1>{heading}</h1><p>{intro}</p>"
            f"<h2>{'常用在线工具' if lang == 'zh' else 'Online Developer Tools'}</h2><ul>{nav}</ul>"
            f"<p>{'绝大多数工具在浏览器本地处理，数据无需上传；少数需要服务端的工具会明确标记。' if lang == 'zh' else 'Most tools process data locally in your browser. Tools that require a server are clearly identified.'}</p>"
            "</section>"
        )

    features = "".join(f"<li>{html.escape(feature)}</li>" for feature in meta["features"])
    faq = "".join(
        f"<h3>{html.escape(question)}</h3><p>{html.escape(answer)}</p>"
        for question, answer in meta["faq"]
    )
    processing = TOOL_REGISTRY[tool_id]["processing"]
    processing_text = {
        "zh": {"local": "浏览器本地处理，数据不上传", "hybrid": "部分信息需要请求服务端", "server": "服务端处理，数据会发送到服务器"},
        "en": {"local": "Processed locally in your browser; data is not uploaded", "hybrid": "Some information requires a server request", "server": "Processed on the server; data is sent to the service"},
    }[lang][processing]
    related_links = _related_links(lang, tool_id, subpage)
    related_nav = "".join(
        f'<li><a href="{html.escape(path, quote=True)}">{html.escape(label)}</a></li>'
        for path, label in related_links
    ) or nav
    related_heading = "相关工具" if lang == "zh" else "Related tools"
    snippet_html = "" if subpage else _render_ssr_snippet(lang, tool_id)
    return (
        '<section class="seo-content">'
        f"<h1>{html.escape(meta['name'])}</h1><p>{html.escape(meta['intro'])}</p>"
        f'<p class="privacy-badge privacy-badge-{processing}">{html.escape(processing_text)}</p>'
        f"<h2>{'功能特点' if lang == 'zh' else 'Features'}</h2><ul>{features}</ul>"
        f"{snippet_html}"
        f"<h2>{'常见问题' if lang == 'zh' else 'FAQ'}</h2>{faq}"
        f"<h2>{related_heading}</h2><ul>{related_nav}</ul>"
        "</section>"
    )


@site_bp.route("/api/health")
def health():
    return jsonify({"status": "ok"})


def _guide_payload(lang, tool_id, meta):
    return {
        "name": meta["name"],
        "intro": meta["intro"],
        "features": meta.get("features", []),
        "faq": [{"q": q, "a": a} for q, a in meta.get("faq", TOOLS[tool_id][lang]["faq"])],
        "related": _related_link_entries(lang, tool_id),
    }


@site_bp.route("/api/tool-manifest")
def tool_manifest():
    tools = []
    for tool_id, config in sorted(TOOL_REGISTRY.items(), key=lambda item: item[1]["order"]):
        seo = None
        guide = None
        subpage_guides = None
        if config["indexable"]:
            seo = {
                "zh-CN": {"title": TOOLS[tool_id]["zh"]["title"], "description": TOOLS[tool_id]["zh"]["description"]},
                "en": {"title": TOOLS[tool_id]["en"]["title"], "description": TOOLS[tool_id]["en"]["description"]},
            }
            guide = {
                "zh-CN": _guide_payload("zh", tool_id, TOOLS[tool_id]["zh"]),
                "en": _guide_payload("en", tool_id, TOOLS[tool_id]["en"]),
            }
            if tool_id in TOOL_SUBPAGES:
                subpage_guides = {}
                for sub_slug, sub_langs in TOOL_SUBPAGES[tool_id].items():
                    subpage_guides[sub_slug] = {
                        "zh-CN": {
                            **_guide_payload("zh", tool_id, {**TOOLS[tool_id]["zh"], **sub_langs["zh"]}),
                            "related": _related_link_entries("zh", tool_id, sub_slug),
                        },
                        "en": {
                            **_guide_payload("en", tool_id, {**TOOLS[tool_id]["en"], **sub_langs["en"]}),
                            "related": _related_link_entries("en", tool_id, sub_slug),
                        },
                    }
        tool = {"id": tool_id, "i18n": f"menu.{tool_id}", "seo": seo, **config}
        if guide:
            tool["guide"] = guide
        if subpage_guides:
            tool["subpageGuides"] = subpage_guides
        if tool.get("script"):
            # 剥掉 TOOL_REGISTRY 中可能残留的旧 ?v=，统一由 asset_version 注入，避免出现双 ?v=
            base = tool["script"].split("?", 1)[0]
            tool["script"] = f"{base}?v={asset_version()}"
        tools.append(tool)
    return jsonify({
        "siteUrl": app_settings.SITE_URL,
        "lastModified": content_last_modified(),
        "homeSeo": {
            "zh-CN": {"title": HOME_META["zh"]["title"], "description": HOME_META["zh"]["description"]},
            "en": {"title": HOME_META["en"]["title"], "description": HOME_META["en"]["description"]},
        },
        "tools": tools,
    })


@site_bp.route("/robots.txt")
def robots():
    return Response(
        (
            "User-agent: *\nAllow: /\nDisallow: /api/\n"
            f"Sitemap: {app_settings.SITE_URL}/sitemap.xml\n"
            f"# LLMs / AI agents: {app_settings.SITE_URL}/llms.txt\n"
        ),
        mimetype="text/plain",
    )


def _build_llms_markdown(full=False):
    pub_ids = public_tool_ids()
    isolated_ids = [tid for tid in pub_ids if TOOL_REGISTRY[tid].get("isolated")]
    lines = [
        "# Tools24 / DevTools",
        "",
        f"> {HOME_META['en']['description']} Bilingual site (`/zh/` and `/en/`) hosted at {app_settings.SITE_URL}.",
        "",
        "## Key Facts",
        f"- Canonical site: {app_settings.SITE_URL}",
        "- Source code repository: https://github.com/scsfwgy/dev_tools (open source, inspectable client-side execution)",
        f"- Public tools: {len(pub_ids)} indexable tools + dedicated feature landing pages, free with no sign-in required",
        f"- Updated: {content_last_modified()}",
        "",
        "## Privacy & Execution Architecture",
        "- **local**: Executes 100% in the browser (Web Crypto API, Canvas, BigInt, native JS). User inputs never leave the device.",
        "- **isolated** (strict CSP `connect-src 'self'`, zero third-party analytics): " + ", ".join(f"`{tid}`" for tid in isolated_ids),
        "- **hybrid**: Core calculation runs locally; optional lookup endpoints query server/third-party snapshots without logging sensitive inputs.",
        "- **server**: Requires server transit (e.g., `/tool/translate`, `/tool/content`), clearly labeled in UI and SSR.",
        "",
        "## Tool Directory",
        "",
    ]
    for tid in pub_ids:
        cfg = TOOL_REGISTRY[tid]
        en_meta = TOOLS[tid]["en"]
        zh_meta = TOOLS[tid]["zh"]
        mode = cfg["processing"] + (", isolated-csp" if cfg.get("isolated") else "")
        en_url = f"{app_settings.SITE_URL}/en/tool/{tid}"
        zh_url = f"{app_settings.SITE_URL}/zh/tool/{tid}"
        lines.append(f"- [{en_meta['name']} / {zh_meta['name']}]({en_url}) ([中文]({zh_url})) [{mode}]: {en_meta['description']}")
        if full:
            lines.append(f"  - Features: {'; '.join(en_meta.get('features', []))}")
            for q, a in en_meta.get("faq", []):
                lines.append(f"  - Q: {q} A: {a}")
    lines.extend(["", "## Specialized Subpages", ""])
    for tid, subpages in TOOL_SUBPAGES.items():
        for slug, langs in subpages.items():
            en_sub = langs["en"]
            zh_sub = langs["zh"]
            lines.append(
                f"- [{en_sub['name']} / {zh_sub['name']}]({app_settings.SITE_URL}/en/{tid}/{slug}) "
                f"([中文]({app_settings.SITE_URL}/zh/{tid}/{slug})): {en_sub['description']}"
            )
    if not full:
        lines.extend(["", f"For expanded feature lists and FAQ pairs, see {app_settings.SITE_URL}/llms-full.txt."])
    lines.append("")
    return "\n".join(lines)


@site_bp.route("/llms.txt")
def llms_txt():
    return Response(_build_llms_markdown(full=False), mimetype="text/plain; charset=utf-8")


@site_bp.route("/llms-full.txt")
def llms_full_txt():
    return Response(_build_llms_markdown(full=True), mimetype="text/plain; charset=utf-8")


@site_bp.route("/og-card.png")
def og_card_png():
    return send_from_directory(str(app_settings.FRONTEND_DIR), "og-card.png")


@site_bp.route("/sitemap.xml")
def sitemap():
    last_modified = content_last_modified()
    urls = []
    for lang in ("zh", "en"):
        urls.append((f"{app_settings.SITE_URL}/{lang}/", lang, None))
        for tool_id in public_tool_ids():
            urls.append((f"{app_settings.SITE_URL}/{lang}/tool/{tool_id}", lang, tool_id))
        for tool_id, subpages in TOOL_SUBPAGES.items():
            for subpage in subpages:
                urls.append((f"{app_settings.SITE_URL}/{lang}/{tool_id}/{subpage}", lang, tool_id))
    body = "\n".join(
        (
            f"  <url><loc>{loc}</loc><lastmod>{last_modified}</lastmod><changefreq>weekly</changefreq>"
            f"<priority>{'1.0' if _tool_id is None else '0.8'}</priority>"
            f'<xhtml:link rel="alternate" hreflang="zh-CN" href="{app_settings.SITE_URL}/zh{loc.split(f"/{_lang}", 1)[1]}"/>'
            f'<xhtml:link rel="alternate" hreflang="en" href="{app_settings.SITE_URL}/en{loc.split(f"/{_lang}", 1)[1]}"/>'
            f'<xhtml:link rel="alternate" hreflang="x-default" href="{app_settings.SITE_URL}/zh{loc.split(f"/{_lang}", 1)[1]}"/>'
            "</url>"
        )
        for loc, _lang, _tool_id in urls
    )
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n{body}\n</urlset>\n'
    return Response(xml, mimetype="application/xml")


@site_bp.route("/")
def index():
    return redirect("/zh/", code=308)


@site_bp.route("/favicon.ico")
def favicon_ico():
    return redirect("/favicon.svg", code=308)


@site_bp.route("/favicon.svg")
def favicon_svg():
    return send_from_directory(str(app_settings.FRONTEND_DIR), "favicon.svg")


@site_bp.route("/<lang>")
def index_lang_redirect(lang):
    if lang not in app_settings.SUPPORTED_LANGS:
        abort(404)
    return redirect(f"/{lang}/", code=308)


@site_bp.route("/<lang>/")
def index_lang(lang):
    if lang not in app_settings.SUPPORTED_LANGS:
        abort(404)
    return render_spa(lang, None)


@site_bp.route("/<lang>/favorites", defaults={"home_tab": "favorites"})
@site_bp.route("/<lang>/categories", defaults={"home_tab": "categories"})
@site_bp.route("/<lang>/recommended", defaults={"home_tab": "recommended"})
def home_tab(lang, home_tab):
    if lang not in app_settings.SUPPORTED_LANGS or home_tab not in HOME_TABS:
        abort(404)
    return render_spa(lang, None)


MERGED_TOOL_REDIRECTS = {
    "terminal": ("linux", "filetext"),
    "chmod": ("linux", "chmod"),
    "radix": ("unitconvert", "radix"),
    "base64": ("encoder", "base64"),
    "svg": ("image", "svg"),
    "text-hash": ("fileinfo", "text-hash"),
    "password": ("uuid", "password"),
    "solid-color": ("color", "solid-color"),
    "json-schema": ("json", "code"),
    "md-table": ("markdown", "table"),
}


@site_bp.route("/<lang>/tool/<tool_id>")
def tool_lang(lang, tool_id):
    if lang not in app_settings.SUPPORTED_LANGS:
        abort(404)
    merged = MERGED_TOOL_REDIRECTS.get(tool_id)
    if merged:
        target_id, action = merged
        query = f"?action={action}" if action else ""
        return redirect(f"/{lang}/tool/{target_id}{query}", code=308)
    config = TOOL_REGISTRY.get(tool_id)
    if not config:
        abort(404)
    return render_spa(lang, tool_id, indexable=config["indexable"])


@site_bp.route("/<lang>/<tool_id>/<subpage>")
def tool_subpage(lang, tool_id, subpage):
    if lang not in app_settings.SUPPORTED_LANGS or subpage not in TOOL_SUBPAGES.get(tool_id, {}):
        abort(404)
    return render_spa(lang, tool_id, subpage=subpage)


@site_bp.route("/audio/<path:filename>")
def audio_files(filename):
    return send_from_directory(str(app_settings.FRONTEND_DIR / "audio"), filename)


@site_bp.route("/data/<path:filename>")
def data_files(filename):
    return send_from_directory(str(app_settings.FRONTEND_DIR / "data"), filename)


@site_bp.route("/js/<path:filename>")
def javascript_files(filename):
    return send_from_directory(str(app_settings.FRONTEND_DIR / "js"), filename)


@site_bp.route("/<path:filename>")
def frontend_files(filename):
    return send_from_directory(str(app_settings.FRONTEND_DIR), filename)


@site_bp.route("/api/ip")
def ip_info():
    return jsonify({"ip": _client_ip()})
