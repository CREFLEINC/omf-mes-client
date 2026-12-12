import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';

import { NEW_LOT_NO, makeLot } from './fixtures';
import type { ScanOutcome } from './scan';
import { useScanLookup } from './scan-queries';

interface Query {
  lotNo: string | null;
  q: string | null;
}

const routes = (seen: Query[], found: { exact?: unknown[]; partial?: unknown[] }): StubRoute[] => [
  {
    match: (request) => new URL(request.url).pathname === '/trace/lots',
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      seen.push({ lotNo: query.get('lotNo'), q: query.get('q') });

      const items = query.get('lotNo') === null ? (found.partial ?? []) : (found.exact ?? []);

      return jsonResponse({
        items,
        page: { page: 1, size: 20, total: items.length },
      });
    },
  },
];

const lookup = async (
  seen: Query[],
  found: { exact?: unknown[]; partial?: unknown[] },
  code: string = NEW_LOT_NO,
): Promise<ScanOutcome | undefined> => {
  const { result } = renderHookWithProviders(() => useScanLookup(), {
    fetch: createStubFetch(routes(seen, found)),
  });

  const outcomes: ScanOutcome[] = [];

  await act(async () => {
    outcomes.push(await result.current.mutateAsync(code));
  });

  return outcomes[0];
};

describe('스캔 판정 순서', () => {
  it('LOT 번호 정확 일치로 걸리면 부분 검색을 부르지 않는다', async () => {
    const seen: Query[] = [];

    const outcome = await lookup(seen, { exact: [makeLot()] });

    expect(outcome).toEqual({
      kind: 'part',
      code: NEW_LOT_NO,
      part: expect.objectContaining({ lotNo: NEW_LOT_NO }),
    });
    expect(seen).toEqual([{ lotNo: NEW_LOT_NO, q: null }]);
  });

  it('정확 일치가 비면 그 다음에 부분 검색을 부른다', async () => {
    const seen: Query[] = [];

    await lookup(seen, { exact: [], partial: [makeLot()] });

    expect(seen).toEqual([
      { lotNo: NEW_LOT_NO, q: null },
      { lotNo: null, q: NEW_LOT_NO },
    ]);
  });

  it('부분 검색에 여러 건이 걸리면 고르지 않고 건수만 말한다', async () => {
    const seen: Query[] = [];

    const outcome = await lookup(seen, {
      exact: [],
      partial: [makeLot(), makeLot({ lotId: 90203, lotNo: 'LOT-SAMPLE-0032' })],
    });

    expect(outcome).toEqual({ kind: 'ambiguous', count: 2 });
  });

  it('정확 일치에 여러 건이 걸려도 고르지 않는다', async () => {
    const outcome = await lookup([], {
      exact: [makeLot(), makeLot({ lotId: 90204, lotNo: NEW_LOT_NO })],
    });

    expect(outcome).toEqual({ kind: 'ambiguous', count: 2 });
  });

  it('부분 검색에 한 건이면 그것을 담는다', async () => {
    const outcome = await lookup([], { exact: [], partial: [makeLot()] });

    expect(outcome).toEqual({
      kind: 'part',
      code: NEW_LOT_NO,
      part: expect.objectContaining({ lotNo: NEW_LOT_NO }),
    });
  });

  it('둘 다 비면 읽은 코드를 그대로 들고 「찾지 못함」이 된다', async () => {
    const outcome = await lookup([], { exact: [], partial: [] }, 'LOT-SAMPLE-NONE');

    expect(outcome).toEqual({ kind: 'not-found', code: 'LOT-SAMPLE-NONE' });
  });

  it('읽은 코드를 대소문자 그대로 실어 보낸다', async () => {
    const seen: Query[] = [];

    await lookup(seen, { exact: [], partial: [] }, 'lot-sample-0031');

    expect(seen).toEqual([
      { lotNo: 'lot-sample-0031', q: null },
      { lotNo: null, q: 'lot-sample-0031' },
    ]);
  });

  it('보류 중인 LOT 도 담는다 — 교체 가부는 서버가 정한다', async () => {
    const outcome = await lookup([], {
      exact: [makeLot({ statusCode: 'HOLD', held: true })],
    });

    expect(outcome).toEqual({
      kind: 'part',
      code: NEW_LOT_NO,
      part: expect.objectContaining({ isHeld: true, statusCode: 'HOLD' }),
    });
  });
});
