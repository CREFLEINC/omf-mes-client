import { describe, expect, it } from 'vitest';

import type { GoodsIssue } from './receipt';
import { groupWaitingBySource, waitingEntriesOf } from './waiting';

const issue = (
  goodsIssueId: number,
  issuedAt: string,
  lineName: string | null = null,
  issueRequestNo: string | null = null,
) =>
  ({
    goodsIssueId,
    issuedAt,
    issueRequestNo,
    demandWorkOrders:
      lineName === null
        ? undefined
        : [
            {
              productionLine: { productionLineId: 1, lineCode: 'L1', lineName, nameVi: null },
            },
          ],
  }) as GoodsIssue;

const keysOf = (entries: readonly { key: string }[]): string[] => entries.map((each) => each.key);

describe('받을 자재 묶음', () => {
  it('출고를 생산라인과 요청 날짜별로 묶고, 가장 오래된 출고가 든 묶음부터 보인다', () => {
    const groups = groupWaitingBySource(
      waitingEntriesOf(
        [
          issue(4, '2026-12-25T02:00:00Z', '조립 1라인', 'MIR-20261221-0003'),
          issue(3, '2026-12-22T02:00:00Z', '조립 1라인', 'MIR-20261222-0001'),
          issue(2, '2026-12-21T09:00:00Z', '조립 1라인', 'MIR-20261222-0002'),
          issue(1, '2026-12-21T03:00:00Z', '조립 1라인', 'MIR-20261221-0001'),
        ],
        new Set([2]),
      ),
    );

    expect(groups.map((group) => group.source)).toEqual([
      { line: { name: '조립 1라인', more: '' }, requestedOn: '12-21' },
      { line: { name: '조립 1라인', more: '' }, requestedOn: '12-22' },
    ]);
    expect(groups.map((group) => keysOf(group.entries))).toEqual([
      ['issue-1', 'issue-4'],
      ['issue-2', 'issue-3'],
    ]);
    expect(groups[1]?.entries.map((entry) => entry.partial)).toEqual([true, false]);
  });

  it('시각 표기가 달라도 실제 시각 순서로 세운다', () => {
    const groups = groupWaitingBySource(
      waitingEntriesOf(
        [issue(1, '2026-12-25T03:00:00Z'), issue(2, '2026-12-25T09:00:00+07:00')],
        new Set(),
      ),
    );

    expect(groups.flatMap((group) => keysOf(group.entries))).toEqual(['issue-2', 'issue-1']);
  });

  it('생산라인과 요청번호가 없는 출고는 한 묶음으로 모은다', () => {
    const groups = groupWaitingBySource(
      waitingEntriesOf(
        [issue(1, '2026-12-25T03:00:00Z'), issue(2, '2026-12-25T04:00:00Z')],
        new Set(),
      ),
    );

    expect(groups.map((group) => keysOf(group.entries))).toEqual([['issue-1', 'issue-2']]);
  });
});
