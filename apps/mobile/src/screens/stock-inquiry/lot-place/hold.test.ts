import { describe, expect, it } from 'vitest';

import { holdFailureOf, offeredReasonsOf, ownHoldOf } from './hold';
import type { LotHold } from './queries';

const code = (value: string) => ({ code: value, name: value });

const holdBy = (lotHoldId: number, heldWorkerNo?: string | null): LotHold => ({
  lotHoldId,
  lotId: 4,
  reasonCode: 'DAMAGED',
  statusCode: 'HELD',
  heldAt: '2026-12-25T00:00:00Z',
  ...(heldWorkerNo === undefined ? {} : { heldWorkerNo }),
});

describe('보류 사유', () => {
  it('품질 부서가 쓰는 사유는 빼고, 파손과 오품을 앞에, 기타를 맨 뒤에 둔다', () => {
    const offered = offeredReasonsOf(
      [
        'INCOMING_INSPECTION_WAIT',
        'FOREIGN_MATTER_SUSPECTED',
        'OTHER',
        'CLAIM_RECALL',
        'DAMAGED',
        'WRONG_ITEM',
        'ADDED_BY_CUSTOMER',
      ].map(code),
    );

    expect(offered.map((each) => each.code)).toEqual([
      'DAMAGED',
      'WRONG_ITEM',
      'FOREIGN_MATTER_SUSPECTED',
      'ADDED_BY_CUSTOMER',
      'OTHER',
    ]);
  });
});

describe('내가 건 보류', () => {
  it('사번이 같은 보류만 찾고, 사번이 없는 보류는 내 것으로 보지 않는다', () => {
    const holds = [holdBy(1), holdBy(2, null), holdBy(3, '100027'), holdBy(4, '100028')];

    expect(ownHoldOf(holds, '100028')?.lotHoldId).toBe(4);
    expect(ownHoldOf(holds, '100029')).toBeUndefined();
    expect(ownHoldOf(holds, undefined)).toBeUndefined();
  });
});

describe('보류 실패', () => {
  it.each([
    [{ kind: 'network' as const }, { kind: 'unknown' }],
    [{ kind: 'http' as const, status: 502 }, { kind: 'unknown' }],
    [
      { kind: 'conflict' as const, cause: 'user' as const, code: 'DUPLICATE_HOLD', message: '' },
      { kind: 'alreadyHeld' },
    ],
    [
      { kind: 'conflict' as const, cause: 'user' as const, code: 'VERSION_CONFLICT', message: '' },
      { kind: 'changed' },
    ],
    [{ kind: 'stateLocked' as const, errors: [] }, { kind: 'stateLocked' }],
    [
      { kind: 'http' as const, status: 401, message: '다른 창고의 자재입니다.' },
      { kind: 'refused', message: '다른 창고의 자재입니다.' },
    ],
    [{ kind: 'http' as const, status: 403 }, { kind: 'refused' }],
  ])('%o 는 %o 로 읽는다', (error, expected) => {
    expect(holdFailureOf(error)).toEqual(expected);
  });
});
