import type { StubFetch } from './api-harness';

const NO_ROUTE = '스텁에 없는 요청입니다';

const DETAILS = [
  { path: '/mdm/locations', ids: 'locationIds', rowKey: 'location' },
  { path: '/trace/lots', ids: 'lotIds', rowKey: 'lot' },
  { path: '/logistics/inbound-lots', ids: 'inboundLotIds', rowKey: null },
] as const;

/**
 * 번호 여럿을 묶어 묻는 조회에 서버처럼 답한다 — 스텁이 가진 단건 응답을 번호마다 모은다.
 * 스텁에 단건이 하나도 없으면 묶음 요청을 스텁에 그대로 넘긴다.
 */
export const answerBatches =
  (fetch: StubFetch): StubFetch =>
  async (request) => {
    const url = new URL(request.url);
    const batch = DETAILS.find(
      ({ path, ids }) => url.pathname === path && url.searchParams.has(ids),
    );
    if (request.method !== 'GET' || batch === undefined) return fetch(request);

    const items: Record<string, unknown>[] = [];
    const queue = (url.searchParams.get(batch.ids) ?? '').split(',').map(Number);
    const seen = new Set<number>();
    let answered = false;

    for (const id of queue) {
      if (seen.has(id)) continue;
      seen.add(id);
      let response: Response;
      try {
        response = await fetch(
          new Request(`${url.origin}${batch.path}/${String(id)}`, { headers: request.headers }),
        );
      } catch (error) {
        if (error instanceof Error && error.message.startsWith(NO_ROUTE)) continue;
        throw error;
      }
      answered = true;
      if (response.status === 404) continue;
      if (!response.ok) return response;
      const body = (await response.json()) as Record<string, unknown>;
      const row = (batch.rowKey === null ? body : body[batch.rowKey]) as
        Record<string, unknown> | undefined;
      if (row === undefined) continue;
      items.push(row);
      if (
        url.searchParams.get('withAncestors') === 'true' &&
        typeof row.parentLocationId === 'number'
      )
        queue.push(row.parentLocationId);
    }

    return answered
      ? new Response(
          JSON.stringify({ items, page: { page: 1, size: items.length, total: items.length } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      : fetch(request);
  };
