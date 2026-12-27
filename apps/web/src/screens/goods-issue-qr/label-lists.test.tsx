import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MAX_PAGES, PAGE_SIZE } from '../../patterns/fetch-all-pages';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useGoodsIssueBundles } from './bundles';
import { useSplitMaterialLots, type LabelState } from './split-lots';

const LIMIT = PAGE_SIZE * MAX_PAGES;

const Probe = ({ state }: { state: LabelState }) => {
  const bundles = useGoodsIssueBundles(1, state, 'week');
  const lots = useSplitMaterialLots(1, state, 'week');

  return (
    <p>
      {bundles.data === undefined || lots.data === undefined
        ? '받는 중'
        : `묶음 ${String(bundles.data.items.length)} 처음 ${String(bundles.data.items[0]?.labelLineId)} 끝 ${String(bundles.data.items.at(-1)?.labelLineId)} 소포장 ${String(lots.data.items.length)} 처음 ${String(lots.data.items[0]?.lotId)} 끝 ${String(lots.data.items.at(-1)?.lotId)}`}
    </p>
  );
};

const setup = (state: LabelState, total: number) => {
  const asked: Record<string, number[]> = { bundles: [], lots: [] };

  renderWithProviders(<Probe state={state} />, {
    fetch: async (request) => {
      const url = new URL(request.url);
      const isBundle = url.pathname.endsWith('/logistics/goods-issue-bundles');
      const page = Number(url.searchParams.get('page'));
      const size = Number(url.searchParams.get('size'));
      const from = (page - 1) * size;

      asked[isBundle ? 'bundles' : 'lots']?.push(page);

      return jsonResponse({
        items: Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, index) =>
          isBundle
            ? { labelLineId: from + index + 1 }
            : {
                lotId: from + index + 1,
                rowKind: 'SPLIT',
                goodsIssue: { goodsIssueId: 1, goodsIssueLineId: 1 },
                pickingOrder: null,
              },
        ),
        page: { page, size, total },
        unprintedCount: total,
      });
    },
  });

  return asked;
};

const descending = (from: number, to: number): number[] =>
  Array.from({ length: from - to + 1 }, (_, index) => from - index);

describe('출고 라벨 목록 조회', () => {
  it('발행 대기가 상한을 넘으면 마지막 쪽부터 받아 최근 것이 들어온다', async () => {
    const asked = setup('UNPRINTED', LIMIT + 100);

    expect(
      await screen.findByText(
        `묶음 ${String(LIMIT)} 처음 101 끝 ${String(LIMIT + 100)} 소포장 ${String(LIMIT)} 처음 101 끝 ${String(LIMIT + 100)}`,
      ),
    ).toBeInTheDocument();
    expect(asked.bundles).toEqual([1, ...descending(MAX_PAGES + 1, 2)]);
    expect(asked.lots).toEqual([1, ...descending(MAX_PAGES + 1, 2)]);
  });

  it('발행 대기가 상한 안이면 앞쪽부터 받는다', async () => {
    const asked = setup('UNPRINTED', 450);

    expect(
      await screen.findByText('묶음 450 처음 1 끝 450 소포장 450 처음 1 끝 450'),
    ).toBeInTheDocument();
    expect(asked.bundles).toEqual([1, 2, 3]);
    expect(asked.lots).toEqual([1, 2, 3]);
  });

  it('발행 완료는 상한을 넘어도 앞쪽부터 받는다', async () => {
    const asked = setup('PRINTED', LIMIT + 100);

    expect(
      await screen.findByText(
        `묶음 ${String(LIMIT)} 처음 1 끝 ${String(LIMIT)} 소포장 ${String(LIMIT)} 처음 1 끝 ${String(LIMIT)}`,
      ),
    ).toBeInTheDocument();
    expect(asked.bundles).toEqual(descending(MAX_PAGES, 1).reverse());
    expect(asked.lots).toEqual(descending(MAX_PAGES, 1).reverse());
  });
});
