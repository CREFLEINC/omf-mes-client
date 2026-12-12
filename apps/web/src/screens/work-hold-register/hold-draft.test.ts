import { describe, expect, it } from 'vitest';

import { toStopGroup } from './event-request';
import { EMPTY_HOLD_DRAFT, validateHoldDraft } from './hold-draft';
import type { HoldReason } from './reason-options';

const REASONS: HoldReason[] = [
  { code: 'MOLD_CHANGE', name: '금형 교체' },
  { code: 'OTHER', name: '기타' },
];

describe('중단 등록 입력 검증', () => {
  it('사유를 고르지 않으면 막는다', () => {
    expect(validateHoldDraft(EMPTY_HOLD_DRAFT, REASONS)).toBe('reasonRequired');
  });

  it('빈 문자열도 고르지 않은 것으로 다룬다', () => {
    expect(validateHoldDraft({ reasonCode: '', remarks: '' }, REASONS)).toBe('reasonRequired');
  });

  it('목록에 없는 사유는 막는다 — 서버가 모르는 코드가 기록에 남지 않게', () => {
    expect(validateHoldDraft({ reasonCode: 'NOT_A_REASON', remarks: '' }, REASONS)).toBe(
      'reasonUnknown',
    );
  });

  it('목록의 사유를 고르면 통과한다', () => {
    expect(validateHoldDraft({ reasonCode: 'MOLD_CHANGE', remarks: '' }, REASONS)).toBeNull();
  });

  it('목록이 비어 있으면 어떤 사유도 통과하지 않는다', () => {
    expect(validateHoldDraft({ reasonCode: 'MOLD_CHANGE', remarks: '' }, [])).toBe('reasonUnknown');
  });

  it('「기타」가 목록에 있어 차단해도 고를 것이 남는다', () => {
    expect(validateHoldDraft({ reasonCode: 'OTHER', remarks: '' }, REASONS)).toBeNull();
  });
});

describe('toStopGroup — 사유 없이 묶음을 만들지 않는다', () => {
  const target = { workOrderId: 4013, workSessionId: 9102, workerNo: '20260901' };
  const occurredAt = '2026-09-03T10:30:00+09:00';

  it('사유가 없으면 만들지 않는다', () => {
    expect(toStopGroup(EMPTY_HOLD_DRAFT, occurredAt, target)).toBeNull();
    expect(toStopGroup({ reasonCode: '', remarks: '' }, occurredAt, target)).toBeNull();
  });

  it('사유가 있으면 두 층을 W/O 먼저 낸다', () => {
    const group = toStopGroup({ reasonCode: 'MOLD_CHANGE', remarks: '' }, occurredAt, target);

    expect(group?.map((one) => one.kind)).toEqual(['work-order-hold', 'session-event']);
  });
});
