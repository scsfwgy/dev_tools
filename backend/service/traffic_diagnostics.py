"""Bounded traffic evidence. Addresses and browser identifiers are never stored raw."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import logging
import os
from pathlib import Path
import re
import threading
from urllib.parse import urlsplit
import uuid

from itsdangerous import BadData, SignatureExpired, URLSafeTimedSerializer

from service import cache_store, geoip

logger = logging.getLogger(__name__)
_PATH = Path('/tmp/devtools_traffic_diagnostics.json')
_LOCK = threading.Lock()
_LIMIT = 2000
_DAYS = 7
_TTL = _DAYS * 86400
_ID = re.compile(r'^[A-Za-z0-9._:-]{8,128}$')
_PATH_RE = re.compile(r'^/(?:zh|en)(?:/(?:tool|converter|flutter|android|ios)/[a-z0-9-]{1,64}|/(?:favorites|categories|recommended))?/?$')
_BOTS = re.compile(r'googlebot|bingbot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|perplexitybot|bytespider|yandexbot|baiduspider|ahrefsbot|semrushbot|headlesschrome|python-requests|curl/', re.I)
_PROOFS = {'verified': '验证通过', 'missing': '缺少验证（可能为旧版）', 'invalid': '验证无效或网络变化',
           'expired': '验证过期（可能页面久开）', 'unconfigured': '未配置验证密钥'}
_WRITE = """
redis.call('LPUSH', KEYS[1], ARGV[1])
redis.call('LTRIM', KEYS[1], 0, tonumber(ARGV[2]) - 1)
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1
"""
_READ = "local out = {}; for i, key in ipairs(KEYS) do out[i] = redis.call('LRANGE', key, 0, -1) end; return out"


def _now():
    return datetime.now(timezone.utc)


def _secret():
    return os.getenv('TELEMETRY_DIAGNOSTIC_SECRET') or os.getenv('STATS_READ_TOKEN', '')


def _digest(day, kind, value):
    return hmac.new(_secret().encode(), f'{day}:{kind}:{value}'.encode(), hashlib.sha256).hexdigest()[:20]


def _network(request, day):
    address = geoip._client_address(request.headers, request.remote_addr)
    return _digest(day, 'network', str(address))


def issue_token(request):
    if not _secret():
        return None
    day = _now().date().isoformat()
    try:
        network = _network(request, day)
    except (TypeError, ValueError):
        return None
    return URLSafeTimedSerializer(_secret(), salt='traffic-diagnostics-v1').dumps({
        'day': day, 'network': network, 'page': uuid.uuid4().hex,
    })


def _proof(request, data):
    if not _secret():
        return 'unconfigured', '', 0
    token = data.get('visit_token')
    if not token:
        return 'missing', '', 0
    if not isinstance(token, str) or len(token) > 1024:
        return 'invalid', '', 0
    try:
        payload, issued = URLSafeTimedSerializer(_secret(), salt='traffic-diagnostics-v1').loads(token, max_age=1800, return_timestamp=True)
        if (not isinstance(payload, dict) or not re.fullmatch(r'[0-9a-f]{32}', str(payload.get('page', '')))
                or not hmac.compare_digest(payload['network'], _network(request, payload['day']))):
            return 'invalid', '', 0
        return 'verified', payload['page'], (_now() - issued).total_seconds()
    except SignatureExpired:
        return 'expired', '', 0
    except (BadData, KeyError, TypeError, ValueError):
        return 'invalid', '', 0


def _browser(user_agent):
    bot = _BOTS.search(user_agent)
    if bot:
        return bot.group().lower(), True
    for text, name in (('Edg/', 'Edge'), ('Firefox/', 'Firefox'), ('Chrome/', 'Chrome'), ('Safari/', 'Safari')):
        if text in user_agent:
            return name, False
    return '其他或缺失', False


def _source(request):
    try:
        host = (urlsplit(request.headers.get('Referer', '')[:2048]).hostname or '').lower()
        if not host:
            return '直接或未知'
        if host == request.host.split(':')[0].lower():
            return '站内'
        if any(host == suffix or host.endswith('.' + suffix) for suffix in ('google.com', 'bing.com', 'baidu.com', 'duckduckgo.com')):
            return '搜索引擎'
        return '外站'
    except ValueError:
        return '直接或未知'


def _key(day):
    return cache_store._KEY_PREFIX + 'traffic_diagnostics:' + day


def record(request, event, data):
    """Fail independently of the public counters, preserving their existing behavior."""
    if not _secret():
        return
    try:
        now = _now()
        day = now.date().isoformat()
        anonymous_id = data.get('anonymous_id')
        visitor = _digest(day, 'visitor', anonymous_id) if isinstance(anonymous_id, str) and _ID.fullmatch(anonymous_id) else ''
        proof, page, age = _proof(request, data)
        if event == 'engaged' and (proof != 'verified' or age < 10 or data.get('interacted') is not True):
            return
        browser, bot = _browser(request.headers.get('User-Agent', '')[:1024])
        path = data.get('page', '')
        path = path if isinstance(path, str) and (path == '/' or _PATH_RE.fullmatch(path)) else '未知'
        row = {'time': now.isoformat(timespec='seconds'), 'event': event,
               'network': _network(request, day), 'visitor': visitor, 'page_id': page,
               'country': geoip.country_from_headers(request.headers, request.remote_addr) or '未知',
               'browser': browser, 'bot': bot, 'webdriver': data.get('webdriver') is True,
               'proof': proof, 'path': path, 'source': _source(request)}
        raw = json.dumps(row, ensure_ascii=False)
        if cache_store.is_enabled():
            if cache_store._command(['EVAL', _WRITE, '1', _key(day), raw, str(_LIMIT), str(_TTL)]) != 1:
                raise RuntimeError('Diagnostic write unavailable')
        else:
            with _LOCK:
                rows = json.loads(_PATH.read_text()) if _PATH.exists() else []
                keep = {(now.date() - timedelta(days=offset)).isoformat() for offset in range(_DAYS)}
                rows = [entry for entry in rows if entry['time'][:10] in keep]
                today = [entry for entry in rows if entry['time'].startswith(day)][-(_LIMIT - 1):]
                rows = [entry for entry in rows if not entry['time'].startswith(day)] + today + [row]
                _PATH.parent.mkdir(parents=True, exist_ok=True)
                temporary = _PATH.with_suffix('.next')
                with open(temporary, 'w', encoding='utf-8', opener=lambda p, flags: os.open(p, flags, 0o600)) as stream:
                    os.fchmod(stream.fileno(), 0o600)
                    json.dump(rows, stream, ensure_ascii=False)
                os.replace(temporary, _PATH)
    except Exception:
        logger.warning('event=traffic_diagnostics_write_failed')


def report():
    if not _secret():
        return {'status': 'unconfigured', 'rows': [], 'note': '访问诊断未配置。设置 STATS_READ_TOKEN 或 TELEMETRY_DIAGNOSTIC_SECRET 后开始采集。'}
    try:
        now = _now()
        days = [(now.date() - timedelta(days=offset)).isoformat() for offset in range(_DAYS)]
        if cache_store.is_enabled():
            buckets = cache_store._command(['EVAL', _READ, str(_DAYS), *[_key(day) for day in days]])
            if not isinstance(buckets, list) or len(buckets) != _DAYS or any(not isinstance(bucket, list) for bucket in buckets):
                raise RuntimeError('Diagnostic read unavailable')
            rows = [json.loads(raw) for bucket in buckets for raw in bucket]
        else:
            with _LOCK:
                rows = json.loads(_PATH.read_text()) if _PATH.exists() else []
        rows = [row for row in rows if row['time'][:10] in days]
        return {'status': 'ok', 'rows': rows,
                'note': '访问诊断自部署起采集，保留近 7 个 UTC 自然日，每日最多最近 2000 条事件；下列统计均基于该样本。'}
    except Exception:
        return {'status': 'unavailable', 'rows': [], 'note': '访问诊断读取失败，请检查 Redis 或本地文件，不能据此认定没有异常。'}


def admin_sections():
    data = report()
    rows = data['rows']
    groups = defaultdict(list)
    for row in rows:
        groups[(row['time'][:10], row['network'])].append(row)
    summaries = []
    suspect_visits = 0
    for (day, network), events in groups.items():
        visits = [row for row in events if row['event'] == 'visit']
        if not visits:
            continue
        ids = {row['visitor'] for row in visits if row['visitor']}
        windows = defaultdict(set)
        pages = defaultdict(set)
        for row in visits:
            if row['visitor']:
                windows[int(datetime.fromisoformat(row['time']).timestamp()) // 600].add(row['visitor'])
                if row['page_id']:
                    pages[row['page_id']].add(row['visitor'])
        signals = []
        if max((len(values) for values in windows.values()), default=0) >= 10:
            signals.append('10 分钟段内至少 10 个匿名 ID（也可能共用出口）')
        if any(len(values) > 1 for values in pages.values()):
            signals.append('同一页面凭据对应多个匿名 ID')
        if any(row['bot'] for row in visits):
            signals.append('UA 自报爬虫或自动化客户端')
        if any(row['webdriver'] for row in visits):
            signals.append('浏览器自报 WebDriver')
        if any(row['proof'] == 'invalid' for row in visits):
            signals.append('页面验证无效或网络变化')
        suspect_visits += len(visits) if signals else 0
        summaries.append([day, network, ', '.join(sorted({row['country'] for row in visits})),
                          len(visits), len(ids), sum(row['event'] == 'click' for row in events),
                          sum(row['event'] == 'engaged' for row in events),
                          sum(row['proof'] == 'verified' for row in visits),
                          ', '.join(sorted({row['browser'] for row in visits})), '；'.join(signals) or '未命中可疑规则'])
    summaries.sort(key=lambda row: (row[0], row[3]), reverse=True)
    visits = [row for row in rows if row['event'] == 'visit']
    proofs = Counter(_PROOFS[row['proof']] for row in visits)
    countries = defaultdict(Counter)
    for row in rows:
        bucket = countries[(row['time'][:10], row['country'])]
        bucket[row['event']] += 1
        if row['event'] == 'visit':
            bucket[row['proof']] += 1
            bucket['automation'] += row['bot'] or row['webdriver']
    country_rows = [[day, country, counts['visit'], counts['verified'], counts['missing'], counts['invalid'],
                     counts['automation'], counts['click'], counts['engaged']]
                    for (day, country), counts in countries.items()]
    country_rows.sort(key=lambda row: (row[0], row[2]), reverse=True)
    recent = sorted(rows, key=lambda row: row['time'], reverse=True)[:100]
    return {
        'metrics': [{'label': '诊断样本访问 · 近7日', 'value': len(visits)},
                    {'label': '可疑来源关联访问 · 样本', 'value': suspect_visits}],
        'breakdowns': [{'label': '页面验证 · 近7日访问样本', 'rows': [{'name': name, 'value': count} for name, count in proofs.items()]}],
        'records': [
            {'label': '访问诊断 · 按日与国家',
             'columns': ['UTC日期', '国家', '访问请求', '验证通过', '缺少验证', '验证无效', '自报自动化', '工具点击', '交互回报'],
             'rows': country_rows},
            {'label': '访问诊断 · 每日匿名来源（最多100组）',
             'columns': ['UTC日期', '每日网络代号', '国家', '访问请求', '匿名ID数', '工具点击', '交互回报', '验证通过', '浏览器类型', '可疑依据'], 'rows': summaries[:100]},
            {'label': '访问诊断 · 最近100条事件',
             'columns': ['UTC时间', '事件', '国家', '每日网络代号', '每日访客代号', '页面', '页面验证', '浏览器类型', '来源类型'],
             'rows': [[row['time'], {'visit': '访问', 'click': '工具点击', 'engaged': '交互回报'}[row['event']], row['country'],
                       row['network'], row['visitor'], row['path'], _PROOFS[row['proof']], row['browser'], row['source']] for row in recent]},
        ],
        'notes': [data['note'], '可疑依据用于排查，不等于恶意或真人判定；缺少验证也可能是旧版网页。验证通过仅表明取得过页面凭据。',
                  '交互回报表示页面可见、打开至少 10 秒且发生过可信输入事件；前端信号可以被自动化模拟。',
                  '每日网络代号由带密钥的 HMAC 生成，跨天变化；不保存完整 IP、完整 UA、来源网址、查询参数或用户输入。',
                  '原有访客、地区与累计统计继续包含全部访问。诊断样本无法回填上线前历史，也不能通过相减得到真人数。'],
    }
