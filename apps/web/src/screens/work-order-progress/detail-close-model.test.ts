import { describe, expect, it } from 'vitest';

import {
  awaitsSettlement,
  closeBlockerLines,
  closeCheckCount,
  isListedInWorkOrderClose,
  type ClosePreviewFacts,
} from './detail-close-model';

const preview = (overrides: Partial<ClosePreviewFacts> = {}): ClosePreviewFacts => ({
  closed: true,
  finalized: false,
  openSessionCount: 0,
  blockers: [],
  issueCancelPendingLotNos: [],
  returnNotReceivedLotNos: [],
  ...overrides,
});

describe('closeCheckCount', () => {
  it('마감됐지만 정산 전이면 막힘 사유와 열린 세션을 센다', () => {
    expect(
      closeCheckCount(
        preview({ blockers: ['CONSUMPTION_MISMATCH', 'RETURN_NOT_RECEIVED'], openSessionCount: 2 }),
      ),
    ).toBe(3);
  });

  it('마감 전 W/O의 열린 세션은 세지 않는다', () => {
    expect(
      closeCheckCount(
        preview({ closed: false, blockers: ['INPUT_UNCONFIRMED'], openSessionCount: 1 }),
      ),
    ).toBe(0);
  });

  it('정산이 끝났거나 아직 못 읽었으면 0이다', () => {
    expect(closeCheckCount(preview({ finalized: true, blockers: ['CONSUMPTION_MISMATCH'] }))).toBe(
      0,
    );
    expect(closeCheckCount(undefined)).toBe(0);
  });
});

describe('closeBlockerLines', () => {
  it('출고 취소 대기와 반납 미수령에는 대상 LOT을 붙인다', () => {
    expect(
      closeBlockerLines(
        preview({
          blockers: ['ISSUE_CANCEL_PENDING', 'CONSUMPTION_MISMATCH', 'RETURN_NOT_RECEIVED'],
          issueCancelPendingLotNos: ['SYN-LOT-1'],
          returnNotReceivedLotNos: ['SYN-LOT-2', 'SYN-LOT-3'],
        }),
      ),
    ).toEqual([
      { code: 'ISSUE_CANCEL_PENDING', lotNos: ['SYN-LOT-1'] },
      { code: 'CONSUMPTION_MISMATCH', lotNos: [] },
      { code: 'RETURN_NOT_RECEIVED', lotNos: ['SYN-LOT-2', 'SYN-LOT-3'] },
    ]);
  });

  it('정산이 끝난 W/O는 막힘 사유를 보이지 않는다', () => {
    expect(
      closeBlockerLines(preview({ finalized: true, blockers: ['CONSUMPTION_MISMATCH'] })),
    ).toEqual([]);
  });
});

describe('awaitsSettlement · isListedInWorkOrderClose', () => {
  it('마감됐고 정산 시각이 없는 W/O만 정산 대기다', () => {
    expect(awaitsSettlement({ statusCode: 'CLOSED' })).toBe(true);
    expect(awaitsSettlement({ statusCode: 'CLOSED', finalizedAt: '2026-08-23T00:00:00Z' })).toBe(
      false,
    );
    expect(awaitsSettlement({ statusCode: 'IN_PROGRESS' })).toBe(false);
  });

  it('W/O 마감 목록에 나오는 상태만 W/O 마감으로 보낸다', () => {
    expect(['IN_PROGRESS', 'SUSPENDED', 'CLOSED'].every(isListedInWorkOrderClose)).toBe(true);
    expect(isListedInWorkOrderClose('RELEASED')).toBe(false);
    expect(isListedInWorkOrderClose('CANCELLED')).toBe(false);
  });
});
