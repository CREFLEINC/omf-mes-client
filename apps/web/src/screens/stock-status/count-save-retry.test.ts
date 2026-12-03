import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { countDetailBody, countLineResponse, uncountedLineResponse } from '../stocktaking/fixtures';
import type { CountLine } from './count-lines';
import { useCountLocationSave } from './count-queries';

/*
 * QA B3 — 같은 실사의 다른 줄을 두 사람이 저장하면 실사 버전이 어긋나 409 가 난다. 내가 고친 줄을 남이 건드리지 않았으면
 * 새 버전으로 한 번 다시 보내고, 건드렸으면 종전처럼 충돌로 돌려준다.
 */
const COUNT_ID = 9001;
const LOCATION_ID = 9701;
const DETAIL_PATH = `/inventory/counts/${COUNT_ID}`;
const LINES_PATH = `${DETAIL_PATH}/lines`;

const MINE = 9401;
const OTHER = 9402;

const baseLines: CountLine[] = [
  {
    inventoryCountLineId: MINE,
    lineNo: 1,
    locationId: LOCATION_ID,
    itemId: 9301,
    lotId: 9601,
    systemQty: 100,
    counted: false,
    countedQty: 0,
    varianceQty: 0,
    uomId: 9501,
    varianceReasonCode: null,
    countedAt: null,
  },
];

interface Scenario {
  /** 409 뒤 다시 읽을 때 내 줄의 서버 값. */
  mineAfter: ReturnType<typeof countLineResponse>;
}

const setup = ({ mineAfter }: Scenario) => {
  const puts: { ifMatch: string | null; body: unknown }[] = [];
  let version = 1;
  let reads = 0;

  const routes: StubRoute[] = [
    {
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
      respond: () =>
        jsonResponse(countDetailBody({ inventoryCountId: COUNT_ID }), {
          headers: { ETag: String(version) },
        }),
    },
    {
      match: (request) => request.method === 'GET' && new URL(request.url).pathname === LINES_PATH,
      respond: () => {
        reads += 1;
        /* 첫 읽기는 입력을 시작할 때 모습, 다음 읽기는 남이 저장한 뒤(남의 줄 OTHER 가 셈) 모습. */
        const items =
          reads === 1
            ? [uncountedLineResponse({ inventoryCountLineId: MINE }), uncountedLineResponse({ inventoryCountLineId: OTHER, lineNo: 2 })]
            : [mineAfter, countLineResponse({ inventoryCountLineId: OTHER, lineNo: 2, countedQty: 5 })];

        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      },
    },
    {
      match: (request) => request.method === 'PUT' && new URL(request.url).pathname === LINES_PATH,
      respond: async (request) => {
        const ifMatch = request.headers.get('If-Match');
        puts.push({ ifMatch, body: await request.json() });

        if (puts.length === 1) {
          /* 남이 먼저 저장해 버전이 올라갔다. */
          version = 2;

          return jsonResponse(
            { conflictCause: 'user', message: '다른 사용자가 먼저 수정했습니다. 다시 불러온 뒤 저장하세요.' },
            { status: 409 },
          );
        }

        return jsonResponse({ items: [] });
      },
    },
  ];

  return { puts, fetch: createStubFetch(routes) };
};

const saveMine = async (fetch: ReturnType<typeof createStubFetch>) => {
  const { result } = renderHookWithProviders(() => useCountLocationSave(COUNT_ID), { fetch });
  let outcome: Awaited<ReturnType<typeof result.current.save>> | undefined;

  await act(async () => {
    outcome = await result.current.save({
      locationIds: [LOCATION_ID],
      drafts: { [MINE]: { countedQty: '7', varianceReason: 'SAMPLE_VARIANCE_REASON_A' } },
      isBlind: false,
      baseLines,
    });
  });

  return outcome;
};

describe('useCountLocationSave — 409 자동 재전송(QA B3)', () => {
  it('남이 다른 줄만 저장했으면 새 버전으로 한 번 다시 보내 성공한다 — 남의 줄 값도 함께 실린다', async () => {
    const { puts, fetch } = setup({ mineAfter: uncountedLineResponse({ inventoryCountLineId: MINE }) });

    const outcome = await saveMine(fetch);

    expect(outcome?.results).toEqual([{ locationId: LOCATION_ID, ok: true }]);
    expect(outcome?.savedLineIds).toEqual([MINE]);
    expect(puts).toHaveLength(2);
    expect(puts[1]?.ifMatch).toBe('2');

    const lines = (puts[1]?.body as { lines: { inventoryCountLineId: number; countedQty: number }[] }).lines;
    expect(lines.map((line) => [line.inventoryCountLineId, line.countedQty])).toEqual([
      [MINE, 7],
      [OTHER, 5],
    ]);
  });

  it('내가 고친 줄을 남이 바꿨으면 다시 보내지 않고 충돌로 돌려준다', async () => {
    const { puts, fetch } = setup({ mineAfter: countLineResponse({ inventoryCountLineId: MINE, countedQty: 3 }) });

    const outcome = await saveMine(fetch);

    expect(puts).toHaveLength(1);
    expect(outcome?.results[0]?.ok).toBe(false);
    expect(outcome?.results[0]?.error?.kind).toBe('conflict');
  });
});
