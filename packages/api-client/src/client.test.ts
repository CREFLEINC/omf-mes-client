import { describe, expect, it } from 'vitest';

import { createApiClient } from './client';

const jsonResponse = (body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

describe('createApiClient — 쿠키 세션 자격 증명', () => {
  it('지정한 credentials 정책을 요청에 그대로 싣는다', async () => {
    const requests: Request[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      credentials: 'include',
      fetch: async (request) => {
        requests.push(request);
        return jsonResponse([]);
      },
    });

    await client.GET('/mdm/warehouses');

    expect(requests[0]?.credentials).toBe('include');
  });

  it('지정하지 않으면 기본값(same-origin)을 그대로 둔다 — POP 단말 등 쿠키가 필요 없는 호출을 바꾸지 않는다', async () => {
    const requests: Request[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async (request) => {
        requests.push(request);
        return jsonResponse([]);
      },
    });

    await client.GET('/mdm/warehouses');

    expect(requests[0]?.credentials).toBe('same-origin');
  });
});

describe('createApiClient — HTTP 캐시', () => {
  it('요청을 no-store 로 보내고 헤더를 늘리지 않는다', async () => {
    const requests: Request[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async (request) => {
        requests.push(request);
        return jsonResponse([]);
      },
    });

    await client.GET('/mdm/warehouses');

    expect(requests[0]?.cache).toBe('no-store');
    expect(requests[0]?.headers.has('cache-control')).toBe(false);
  });

  it('본문이 있는 요청도 본문을 그대로 싣는다', async () => {
    const bodies: string[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async (request) => {
        bodies.push(await request.text());
        return jsonResponse({});
      },
    });

    await client.POST('/app/sessions', {
      params: { header: { 'Idempotency-Key': 'k' } },
      body: { loginId: 'a', password: 'b' },
    });

    expect(JSON.parse(bodies[0] ?? '{}')).toEqual({ loginId: 'a', password: 'b' });
  });
});

describe('createApiClient', () => {
  it('응답의 ETag를 경로별로 자동 캡처한다', async () => {
    const { client, etags } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async () => jsonResponse({ warehouseId: '3' }, { ETag: '"7"' }),
    });

    await client.GET('/mdm/warehouses/{warehouseId}', {
      params: { path: { warehouseId: 3 } },
    });

    expect(etags.ifMatch('/mdm/warehouses/3')).toBe('"7"');
  });

  it('baseUrl의 /api 접두어 없이 OpenAPI 경로로 ETag를 보관한다', async () => {
    const { client, etags } = createApiClient({
      baseUrl: 'http://mock.test/api',
      fetch: async () => jsonResponse({ warehouseId: '3' }, { ETag: '"7"' }),
    });

    await client.GET('/mdm/warehouses/{warehouseId}', {
      params: { path: { warehouseId: 3 } },
    });

    expect(etags.ifMatch('/mdm/warehouses/3')).toBe('"7"');
    expect(etags.ifMatch('/api/mdm/warehouses/3')).toBeUndefined();
  });

  const versionAfter = async (method: 'GET' | 'PUT', status: number, etag: string) => {
    const answers = [
      jsonResponse({ workOrderId: 3 }, { ETag: '7' }),
      new Response('{}', {
        status,
        headers: { 'Content-Type': 'application/json', ETag: etag },
      }),
    ];
    const { client, etags } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async () => answers.shift() ?? jsonResponse({}),
    });
    const path = { workOrderId: 3 };
    await client.GET('/production/work-orders/{workOrderId}', { params: { path } });
    if (method === 'GET') {
      await client.GET('/production/work-orders/{workOrderId}', { params: { path } });
    } else {
      await client.PUT('/production/work-orders/{workOrderId}', {
        params: { path, header: { 'Idempotency-Key': 'k', 'If-Match': '7' } },
        body: {} as never,
      });
    }

    return etags.ifMatch('/production/work-orders/3');
  };

  it('거절된 응답의 ETag는 앞서 받은 버전 값을 덮지 않는다', async () => {
    expect(await versionAfter('PUT', 400, 'W/"78-7nGd4iMhXKDfp0RF03i9UXeuJOk"')).toBe('7');
    expect(await versionAfter('PUT', 409, '8')).toBe('7');
  });

  it('조회 응답의 본문 기준 ETag는 버전 값으로 보관하지 않는다', async () => {
    expect(await versionAfter('GET', 200, 'W/"6f3-qSCo9tS5zvceRT9BtDBC74bO2S4"')).toBe('7');
    expect(await versionAfter('GET', 200, 'W/"8"')).toBe('W/"8"');
  });

  it('저장 응답에 새 버전 값이 없으면 옛 값을 비워 다시 조회하게 한다', async () => {
    expect(await versionAfter('PUT', 200, 'W/"6f3-qSCo9tS5zvceRT9BtDBC74bO2S4"')).toBeUndefined();
    expect(await versionAfter('PUT', 200, '8')).toBe('8');
  });

  it('ETag가 없는 응답은 캡처하지 않는다', async () => {
    const { client, etags } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async () => jsonResponse([]),
    });

    await client.GET('/mdm/warehouses');

    expect(etags.ifMatch('/mdm/warehouses')).toBeUndefined();
  });
});

describe('createApiClient — 질의 직렬화', () => {
  const capture = () => {
    const urls: string[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      fetch: async (request) => {
        urls.push(request.url);
        return jsonResponse({ items: [] });
      },
    });

    return { client, urls };
  };

  const queryOf = (url: string | undefined, key: string): string | null =>
    new URL(url ?? 'http://mock.test').searchParams.get(key);

  it('배열은 쉼표로 이어 한 값으로 보낸다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', {
      params: { query: { equipmentTypeCode: ['CALIPER', 'MICROMETER', 'GAUGE'] } },
    });

    expect(queryOf(urls[0], 'equipmentTypeCode')).toBe('CALIPER,MICROMETER,GAUGE');
  });

  it('반복 키로 보내지 않는다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', {
      params: { query: { equipmentTypeCode: ['CALIPER', 'MICROMETER'] } },
    });

    expect(
      new URL(urls[0] ?? 'http://mock.test').searchParams.getAll('equipmentTypeCode'),
    ).toHaveLength(1);
  });

  it('빈 배열은 아예 싣지 않는다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', { params: { query: { equipmentTypeCode: [] } } });

    expect(queryOf(urls[0], 'equipmentTypeCode')).toBeNull();
  });

  it('값 하나인 배열도 그 값 하나로 나간다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', {
      params: { query: { equipmentTypeCode: ['CALIPER'] } },
    });

    expect(queryOf(urls[0], 'equipmentTypeCode')).toBe('CALIPER');
  });

  it('배열이 아닌 값은 그대로 나간다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', {
      params: { query: { q: '캘리퍼', includeInactive: true, page: 2 } },
    });

    expect(queryOf(urls[0], 'q')).toBe('캘리퍼');
    expect(queryOf(urls[0], 'includeInactive')).toBe('true');
    expect(queryOf(urls[0], 'page')).toBe('2');
  });

  it('undefined 조건은 싣지 않는다', async () => {
    const { client, urls } = capture();

    await client.GET('/mdm/equipments', {
      params: { query: { q: undefined, includeInactive: false } },
    });

    expect(queryOf(urls[0], 'q')).toBeNull();
    expect(queryOf(urls[0], 'includeInactive')).toBe('false');
  });
});

describe('createApiClient — 단말 토큰', () => {
  const capture = (authToken?: () => string | null) => {
    const headers: Headers[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://mock.test',
      authToken,
      fetch: async (request) => {
        headers.push(request.headers);
        return jsonResponse([]);
      },
    });

    return { client, headers };
  };

  it('토큰이 있으면 Bearer 로 싣는다', async () => {
    const { client, headers } = capture(() => 'tok-1');

    await client.GET('/mdm/warehouses');

    expect(headers[0]?.get('Authorization')).toBe('Bearer tok-1');
  });

  it('토큰이 없으면 헤더를 붙이지 않는다', async () => {
    const { client, headers } = capture(() => null);

    await client.GET('/mdm/warehouses');

    expect(headers[0]?.get('Authorization')).toBeNull();
  });

  it('요청마다 다시 읽는다', async () => {
    let token = 'tok-1';
    const { client, headers } = capture(() => token);

    await client.GET('/mdm/warehouses');
    token = 'tok-2';
    await client.GET('/mdm/warehouses');

    expect(headers[1]?.get('Authorization')).toBe('Bearer tok-2');
  });

  it('토큰 공급자를 주지 않으면 헤더가 없다', async () => {
    const { client, headers } = capture();

    await client.GET('/mdm/warehouses');

    expect(headers[0]?.get('Authorization')).toBeNull();
  });
});
