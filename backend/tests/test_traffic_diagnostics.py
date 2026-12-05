"""Traffic evidence remains separate from counters and contains no raw identifiers."""
from datetime import timedelta
import json
import time
from unittest.mock import patch

import pytest

from service import traffic_diagnostics as diagnostics


@pytest.fixture(autouse=True)
def diagnostic_secret(monkeypatch):
    monkeypatch.setenv('STATS_READ_TOKEN', 'diagnostic-test-secret')
    monkeypatch.delenv('TELEMETRY_DIAGNOSTIC_SECRET', raising=False)


def evidence(client, uid='11111111-1111-4111-8111-111111111111'):
    token = client.get('/api/visits?diagnostics=1').json['visit_token']
    return {'anonymous_id': uid, 'visit_token': token, 'page': '/en/tool/json'}


def export(client):
    return client.get('/api/admin/stats', headers={'Authorization': 'Bearer diagnostic-test-secret'}).json['data']


def test_verified_visit_and_click_are_correlated_without_raw_private_data(client):
    data = evidence(client)
    headers = {'User-Agent': 'Mozilla/5.0 Chrome/131.0 private-browser-detail',
               'Referer': 'https://secret.example/private?password=private-query'}
    assert client.post('/api/visits/increment', json=data, headers=headers).json['count'] == 1
    assert client.post('/api/tool-click', json={**data, 'tool_id': 'json'}, headers=headers).status_code == 200
    report = diagnostics.report()
    assert report['status'] == 'ok'
    visit, click = report['rows']
    assert visit['proof'] == 'verified'
    assert visit['network'] == click['network'] and visit['visitor'] == click['visitor']
    assert visit['page_id'] == click['page_id']
    assert visit['browser'] == 'Chrome' and visit['source'] == '外站'
    raw = diagnostics._PATH.read_text()
    for private in (data['anonymous_id'], data['visit_token'], '127.0.0.1', 'secret.example',
                    'private-query', 'private-browser-detail', 'password'):
        assert private not in raw
    assert diagnostics._PATH.stat().st_mode & 0o777 == 0o600
    rows = export(client)['records'][-2]['rows']
    assert rows[0][3:8] == [1, 1, 1, 0, 1]


def test_direct_posts_keep_original_counters_and_show_missing_proof(client):
    data = {'anonymous_id': 'old-browser-1111', 'page': '/en/tool/json?private=value'}
    result = client.post('/api/visits/increment', json=data).json
    assert result['count'] == 1 and result['is_new_daily_user'] is True
    row = diagnostics.report()['rows'][0]
    assert row['proof'] == 'missing' and row['path'] == '未知'
    summary = export(client)['records'][-2]['rows'][0]
    assert summary[-1] == '未命中可疑规则'


def test_replayed_page_across_ids_and_batch_ids_are_explained(client):
    data = evidence(client)
    for n in range(10):
        client.post('/api/visits/increment', json={**data, 'anonymous_id': f'rotating-visitor-{n}'})
    report = export(client)
    row = report['records'][-2]['rows'][0]
    assert row[3:5] == [10, 10]
    assert '10 分钟段内至少 10 个匿名 ID' in row[-1]
    assert '同一页面凭据对应多个匿名 ID' in row[-1]
    assert report['metrics'][-1]['value'] == 10


def test_bot_webdriver_and_tampered_token_are_separate_signals(client):
    data = evidence(client)
    client.post('/api/visits/increment', json={**data, 'visit_token': 'invalid', 'webdriver': True},
                headers={'User-Agent': 'Mozilla/5.0 GPTBot/1.0'})
    row = export(client)['records'][-2]['rows'][0]
    assert 'UA 自报爬虫或自动化客户端' in row[-1]
    assert 'WebDriver' in row[-1] and '页面验证无效' in row[-1]
    assert row[-2] == 'gptbot'


def test_engagement_requires_server_time_and_valid_page_proof(client):
    data = evidence(client)
    client.post('/api/visits/increment', json=data)
    client.post('/api/visits/engagement', json={**data, 'interacted': True, 'elapsed_ms': 50000})
    assert len(diagnostics.report()['rows']) == 1
    now = diagnostics._now()
    with patch.object(diagnostics, '_now', return_value=now + timedelta(seconds=11)):
        client.post('/api/visits/engagement', json={**data, 'interacted': True})
        client.post('/api/visits/engagement', json={**data, 'visit_token': 'fake', 'interacted': True})
    assert [row['event'] for row in diagnostics.report()['rows']] == ['visit', 'engaged']


def test_expired_page_and_changed_network_are_identified(client):
    data = evidence(client)
    with patch('itsdangerous.timed.time.time', return_value=time.time() + 1900):
        client.post('/api/visits/increment', json=data)
    assert diagnostics.report()['rows'][0]['proof'] == 'expired'
    client.post('/api/visits/increment', json=data, environ_overrides={'REMOTE_ADDR': '1.1.1.1'})
    assert diagnostics.report()['rows'][1]['proof'] == 'invalid'


def test_disabled_or_unconfigured_diagnostics_do_not_collect(client, monkeypatch):
    data = evidence(client)
    monkeypatch.setenv('TELEMETRY_WRITES', '0')
    client.post('/api/visits/increment', json=data)
    assert not diagnostics._PATH.exists()
    monkeypatch.setenv('TELEMETRY_WRITES', '1')
    monkeypatch.delenv('STATS_READ_TOKEN')
    assert client.get('/api/visits?diagnostics=1').json['visit_token'] is None
    assert client.post('/api/visits/increment', json={'anonymous_id': 'old-client-1234'}).json['count'] == 1
    assert diagnostics.report()['status'] == 'unconfigured'
    assert not diagnostics._PATH.exists()


def test_redis_evidence_is_atomic_bounded_and_failure_is_visible(client, monkeypatch):
    monkeypatch.setattr(diagnostics.cache_store, 'is_enabled', lambda: True)
    data = {'anonymous_id': 'test-client-1234', 'page': '/en/tool/json'}
    from app import app
    with app.test_request_context('/api/visits/increment', json=data, environ_base={'REMOTE_ADDR': '127.0.0.1'}):
        from flask import request
        with patch.object(diagnostics.cache_store, '_command', return_value=1) as command:
            diagnostics.record(request, 'visit', data)
        args = command.call_args.args[0]
        assert args[0] == 'EVAL' and 'LTRIM' in args[1] and 'EXPIRE' in args[1]
        assert args[-2:] == ['2000', str(7 * 86400)]
        row = json.loads(args[-3])
        with patch.object(diagnostics.cache_store, '_command', return_value=[[json.dumps(row)]] + [[]] * 6):
            assert diagnostics.report()['rows'] == [row]
        with patch.object(diagnostics.cache_store, '_command', return_value=None):
            assert diagnostics.report()['status'] == 'unavailable'
    assert not diagnostics._PATH.exists()


def test_local_retention_daily_cap_and_rotating_network_code(client, monkeypatch):
    monkeypatch.setattr(diagnostics, '_LIMIT', 2)
    data = evidence(client)
    now = diagnostics._now()
    for _ in range(3):
        client.post('/api/visits/increment', json=data)
    today_network = diagnostics.report()['rows'][0]['network']
    assert len(diagnostics.report()['rows']) == 2
    with patch.object(diagnostics, '_now', return_value=now + timedelta(days=1)):
        client.post('/api/visits/increment', json={'anonymous_id': data['anonymous_id']})
        assert diagnostics.report()['rows'][-1]['network'] != today_network
    with patch.object(diagnostics, '_now', return_value=now + timedelta(days=8)):
        client.post('/api/visits/increment', json={'anonymous_id': data['anonymous_id']})
        assert len(diagnostics.report()['rows']) == 1


def test_diagnostic_write_failure_preserves_public_visit_counter(client, monkeypatch, caplog):
    monkeypatch.setattr(diagnostics, '_PATH', diagnostics._PATH.parent / 'missing' / 'unwritable')
    with patch.object(diagnostics.os, 'replace', side_effect=OSError('private failure')):
        result = client.post('/api/visits/increment', json={'anonymous_id': 'new-client-1234'})
    assert result.status_code == 200 and result.json['count'] == 1
    assert 'traffic_diagnostics_write_failed' in caplog.text
    assert 'private failure' not in caplog.text
