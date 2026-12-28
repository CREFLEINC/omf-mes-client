import { describe, expect, it } from 'vitest';

import { isKnownReason, releaseReasonsFor, type ReasonOption } from './code-options';

const options: readonly ReasonOption[] = [
  { value: 'SYN_A', label: 'Synthetic A' },
  { value: 'SYN_B', label: 'Synthetic B' },
];

describe('isKnownReason — 선택지 안의 값만 통과한다', () => {
  it('목록에 있는 코드는 통과한다', () => {
    expect(isKnownReason(options, 'SYN_B')).toBe(true);
  });

  it.each([['SYN_GONE'], [''], ['Synthetic A']])('%s 는 통과하지 않는다', (code) => {
    expect(isKnownReason(options, code)).toBe(false);
  });

  it('선택지가 비어 있으면 어떤 값도 통과하지 않는다', () => {
    expect(isKnownReason([], 'SYN_A')).toBe(false);
  });
});

describe('releaseReasonsFor — 바꿀 상태에 맞는 해제 사유와 공통 사유만 남긴다 (omf-all-around#534)', () => {
  const all = [
    'RETEST_PASS',
    'RETEST_FAIL',
    'INVESTIGATION_CLEARED',
    'MANAGER_OVERRIDE',
    'DISPOSITION_NORMAL',
    'CONCESSION_APPROVED',
    'LOT_UNREGISTERED',
    'STOCK_ADJUSTED',
    'DISPOSITION_RETURN',
    'DISPOSITION_SCRAP',
    'REGISTRATION_CANCELLED',
    'SYN_ADDED_LATER',
  ].map((value) => ({ value, label: value }));
  const common = ['INVESTIGATION_CLEARED', 'MANAGER_OVERRIDE', 'STOCK_ADJUSTED', 'SYN_ADDED_LATER'];
  const notAccepted = [
    'LOT_UNREGISTERED',
    'DISPOSITION_RETURN',
    'DISPOSITION_SCRAP',
    'REGISTRATION_CANCELLED',
  ];

  it.each([
    ['NORMAL', ['RETEST_PASS', 'DISPOSITION_NORMAL', 'CONCESSION_APPROVED']],
    ['DEFECTIVE', ['RETEST_FAIL', ...notAccepted]],
    ['INSPECTION_PENDING', notAccepted],
  ])('%s', (target, own) => {
    const shown = releaseReasonsFor(all, target).map(({ value }) => value);

    expect([...shown].sort()).toEqual([...own, ...common].sort());
  });
});
