import { describe, expect, it } from 'vitest';

import type { UnfinishedTransfer } from '../stock-transfer/queries';
import type { GoodsIssue } from './receipt';
import { groupWaitingByDay, waitingEntriesOf } from './waiting';

const issue = (goodsIssueId: number, issuedAt: string) =>
  ({ goodsIssueId, issuedAt }) as GoodsIssue;

const transfer = (stockTransferId: number, shippedAt: string | null, requestedAt: string) =>
  ({
    transfer: { stockTransferId, shippedAt, requestedAt },
    lines: [],
  }) as unknown as UnfinishedTransfer;

const keysOf = (entries: readonly { key: string }[]): string[] => entries.map((each) => each.key);

describe('받을 자재 묶음', () => {
  it('출고와 재고 이동을 오래된 것부터 날짜별로 함께 묶고 지난 날수를 센다', () => {
    const groups = groupWaitingByDay(
      waitingEntriesOf(
        [
          issue(3, '2026-12-25T02:00:00Z'),
          issue(2, '2026-12-21T09:00:00Z'),
          issue(1, '2026-12-21T03:00:00Z'),
        ],
        new Set([2]),
        [transfer(9, '2026-12-21T05:00:00Z', '2026-12-20T05:00:00Z')],
      ),
      '2026-12-25',
    );

    expect(groups.map((group) => [group.day, group.daysAgo])).toEqual([
      ['2026-12-21', 4],
      ['2026-12-25', 0],
    ]);
    expect(keysOf(groups[0]?.entries ?? [])).toEqual(['issue-1', 'transfer-9', 'issue-2']);
    expect(groups[0]?.entries.map((entry) => entry.kind === 'issue' && entry.partial)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('시각 표기가 달라도 실제 시각 순서로 세운다', () => {
    const groups = groupWaitingByDay(
      waitingEntriesOf([issue(1, '2026-12-25T03:00:00Z')], new Set(), [
        transfer(9, '2026-12-25T09:00:00+07:00', '2026-12-25T09:00:00+07:00'),
      ]),
      '2026-12-25',
    );

    expect(keysOf(groups[0]?.entries ?? [])).toEqual(['transfer-9', 'issue-1']);
  });

  it('반출 시각이 없으면 요청 시각을 쓰고, 날짜는 공장 시각으로 가른다', () => {
    const groups = groupWaitingByDay(
      waitingEntriesOf([], new Set(), [transfer(9, null, '2026-12-24T18:30:00Z')]),
      '2026-12-25',
    );

    expect(groups[0]?.day).toBe('2026-12-25');
  });
});
