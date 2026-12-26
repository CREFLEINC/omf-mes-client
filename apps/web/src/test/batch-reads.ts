import type { StubFetch } from './api-harness';

const NO_ROUTE = '스텁에 없는 요청입니다';

type Row = Record<string, unknown>;

interface BatchRoute {
  path: string;
  ids: string;
  /** 번호 하나를 물을 단건(또는 한 열쇠로 거르는 목록) 주소. */
  single: (id: number) => string;
  rowsOf: (body: Row, id: number) => (Row | undefined)[];
}

const listed = (body: Row): Row[] => (body.items as Row[] | undefined) ?? [];

const BATCHES: readonly BatchRoute[] = [
  {
    path: '/mdm/locations',
    ids: 'locationIds',
    single: (id) => `/mdm/locations/${String(id)}`,
    rowsOf: (body) => [body.location as Row | undefined],
  },
  {
    path: '/trace/lots',
    ids: 'lotIds',
    single: (id) => `/trace/lots/${String(id)}`,
    rowsOf: (body) => [body.lot as Row | undefined],
  },
  {
    path: '/logistics/inbound-lots',
    ids: 'inboundLotIds',
    single: (id) => `/logistics/inbound-lots/${String(id)}`,
    rowsOf: (body) => [body],
  },
  {
    path: '/planning/routings',
    ids: 'itemIds',
    single: (id) => `/planning/routings?itemId=${String(id)}`,
    rowsOf: (body, itemId) => listed(body).map((row) => ({ ...row, itemId })),
  },
  {
    path: '/production/work-order-material-requirements',
    ids: 'workOrderIds',
    single: (id) => `/production/work-orders/${String(id)}/material-requirements`,
    rowsOf: (body, workOrderId) => [{ workOrderId, items: listed(body) }],
  },
  {
    path: '/logistics/material-issue-requests',
    ids: 'workOrderIds',
    single: (id) => `/logistics/material-issue-requests?workOrderId=${String(id)}&page=1&size=200`,
    rowsOf: (body, workOrderId) => listed(body).map((row) => ({ ...row, workOrderId })),
  },
  {
    path: '/production/work-orders',
    ids: 'workOrderIds',
    single: (id) => `/production/work-orders/${String(id)}`,
    rowsOf: (body) => [body],
  },
];

/**
 * 번호 여럿을 묶어 묻는 조회에 서버처럼 답한다 — 스텁이 가진 단건 응답을 번호마다 모은다.
 * 스텁에 단건이 하나도 없으면 묶음 요청을 스텁에 그대로 넘긴다.
 */
export const answerBatches =
  (fetch: StubFetch): StubFetch =>
  async (request) => {
    const url = new URL(request.url);
    const batch = BATCHES.find(
      ({ path, ids }) => url.pathname === path && url.searchParams.has(ids),
    );
    if (request.method !== 'GET' || batch === undefined) return fetch(request);

    /** 스텁에 없으면 undefined. */
    const ask = async (path: string): Promise<Response | undefined> => {
      try {
        return await fetch(new Request(`${url.origin}${path}`, { headers: request.headers }));
      } catch (error) {
        if (error instanceof Error && error.message.startsWith(NO_ROUTE)) return undefined;
        throw error;
      }
    };

    const items: Row[] = [];
    let answered = false;

    for (const id of (url.searchParams.get(batch.ids) ?? '').split(',').map(Number)) {
      const response = await ask(batch.single(id));
      if (response === undefined) continue;
      answered = true;
      if (response.status === 404) continue;
      if (!response.ok) return response;
      for (const row of batch.rowsOf((await response.json()) as Row, id)) {
        if (row === undefined) continue;
        if (url.searchParams.get('withValidation') !== 'true') {
          items.push(row);
          continue;
        }
        const validation = await ask(`/production/work-orders/${String(id)}/validation`);
        if (validation !== undefined && !validation.ok) return validation;
        items.push({
          ...row,
          ...(validation === undefined ? {} : { validation: await validation.json() }),
        });
      }
    }

    return answered
      ? new Response(
          JSON.stringify({ items, page: { page: 1, size: items.length, total: items.length } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      : fetch(request);
  };
