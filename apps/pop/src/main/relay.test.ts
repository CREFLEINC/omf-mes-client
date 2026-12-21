import { describe, expect, it, vi } from 'vitest';

import { normalizeTarget, relayHeaders, relayToApi, shouldRelay, withNoStore } from './api-relay';

describe('POP API 중계 — 넘길 요청 고르기', () => {
  const TARGET = 'http://example.test';

  it('스위치를 주지 않으면 아무것도 넘기지 않는다', () => {
    expect(shouldRelay('/api/mdm/terminals/1', '')).toBe(false);
    expect(shouldRelay('/index.html', '')).toBe(false);
  });

  it('`/api/` 로 시작하는 것만 넘긴다', () => {
    expect(shouldRelay('/api/mdm/terminals/1', TARGET)).toBe(true);
    expect(shouldRelay('/api/health', TARGET)).toBe(true);
  });

  it('화면 파일은 넘기지 않는다', () => {
    expect(shouldRelay('/index.html', TARGET)).toBe(false);
    expect(shouldRelay('/pop.html', TARGET)).toBe(false);
    expect(shouldRelay('/assets/pop-abc123.js', TARGET)).toBe(false);
    expect(shouldRelay('/', TARGET)).toBe(false);
  });

  it('이름이 api 로 시작할 뿐인 화면 파일을 넘기지 않는다', () => {
    expect(shouldRelay('/apiary.html', TARGET)).toBe(false);
    expect(shouldRelay('/assets/api-client.js', TARGET)).toBe(false);
  });

  it('끝 슬래시를 털어 `//` 가 생기지 않게 한다', () => {
    expect(normalizeTarget('http://example.test/')).toBe('http://example.test');
    expect(normalizeTarget('http://example.test///')).toBe('http://example.test');
    expect(normalizeTarget(undefined)).toBe('');
  });
});

describe('POP API 중계 — 넘기는 방식', () => {
  const TARGET = 'http://example.test';

  it('인증 헤더는 그대로 싣고 화면 안 사정은 뗀다', () => {
    const headers = relayHeaders(
      new Headers({
        authorization: 'Bearer token',
        'content-type': 'application/json',
        'idempotency-key': 'key-1',
        origin: 'pop://app',
        referer: 'pop://app/pop/home',
        'content-length': '999',
      }),
    );

    expect(headers.get('authorization')).toBe('Bearer token');
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('idempotency-key')).toBe('key-1');
    expect(headers.get('origin')).toBeNull();
    expect(headers.get('referer')).toBeNull();
    expect(headers.get('content-length')).toBeNull();
  });

  it('경로와 질의를 붙여 백엔드로 보낸다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));

    await relayToApi(
      fetchImpl,
      TARGET,
      new Request('pop://app/api/mdm/terminals?page=1'),
      '/api/mdm/terminals',
      '?page=1',
    );

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://example.test/api/mdm/terminals?page=1',
      expect.objectContaining({ method: 'GET', redirect: 'manual' }),
    );
  });

  it('백엔드에 물을 때 저장해 둔 응답을 쓰지 않는다 — ETag 재검증 304 로 옛 본문을 받지 않게', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));

    await relayToApi(
      fetchImpl,
      TARGET,
      new Request('pop://app/api/production/work-orders/52?withProgress=true'),
      '/api/production/work-orders/52',
      '?withProgress=true',
    );

    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ cache: 'no-store' });
  });

  it('GET 에는 본문을 싣지 않는다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}'));

    await relayToApi(fetchImpl, TARGET, new Request('pop://app/api/health'), '/api/health', '');

    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ body: undefined });
  });

  it('본문 있는 요청은 본문을 그대로 넘긴다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));

    await relayToApi(
      fetchImpl,
      TARGET,
      new Request('pop://app/api/work-orders', { method: 'POST', body: '{"a":1}' }),
      '/api/work-orders',
      '',
    );

    const body = fetchImpl.mock.calls[0]?.[1]?.body as ArrayBuffer;

    expect(new TextDecoder().decode(body)).toBe('{"a":1}');
  });

  it('백엔드에 닿지 못하면 던진다 — 응답으로 감싸지 않는다', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('connect ECONNREFUSED'));

    await expect(
      relayToApi(fetchImpl, TARGET, new Request('pop://app/api/health'), '/api/health', ''),
    ).rejects.toThrow('ECONNREFUSED');
  });

  it('중계한 응답에 저장 금지를 붙인다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const relayed = await relayToApi(
      fetchImpl,
      TARGET,
      new Request('pop://app/api/mdm/terminals/10/processes'),
      '/api/mdm/terminals/10/processes',
      '',
    );

    expect(relayed.headers.get('Cache-Control')).toBe('no-store');
    expect(relayed.status).toBe(200);
    await expect(relayed.text()).resolves.toBe('{"ok":true}');
  });

  it('ETag 는 그대로 둔다', () => {
    const relayed = withNoStore(
      new Response('{}', {
        status: 200,
        headers: { ETag: 'W/"7"', 'Content-Type': 'application/json' },
      }),
    );

    expect(relayed.headers.get('ETag')).toBe('W/"7"');
    expect(relayed.headers.get('Content-Type')).toBe('application/json');
    expect(relayed.headers.get('Cache-Control')).toBe('no-store');
  });

  it('본문 없는 상태 코드도 감싼다', () => {
    const relayed = withNoStore(new Response(null, { status: 204 }));

    expect(relayed.status).toBe(204);
    expect(relayed.headers.get('Cache-Control')).toBe('no-store');
  });

  it('서버가 보낸 캐시 지시를 덮어쓴다', () => {
    const relayed = withNoStore(
      new Response('{}', { status: 200, headers: { 'Cache-Control': 'max-age=600' } }),
    );

    expect(relayed.headers.get('Cache-Control')).toBe('no-store');
  });
});
