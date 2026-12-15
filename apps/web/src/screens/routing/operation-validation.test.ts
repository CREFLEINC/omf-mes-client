import { describe, expect, it } from 'vitest';

import { createOperationDraft } from './operation-order';
import { hasIncompleteDraft, validateOperationDraft } from './operation-validation';
import type { OperationDraft } from './types';

const validDraft = (overrides: Partial<OperationDraft> = {}): OperationDraft => ({
  ...createOperationDraft(),
  processId: '9001',
  operationName: '1차 사출',
  standardCycleTimeSec: '45',
  standardYieldRate: '98',
  ...overrides,
});

describe('validateOperationDraft', () => {
  it('제대로 채운 값은 통과한다', () => {
    expect(validateOperationDraft(validDraft())).toEqual({});
  });

  it('공정을 고르지 않으면 걸린다', () => {
    expect(validateOperationDraft(validDraft({ processId: '' })).processId).toBe(
      '필수 입력 항목입니다.',
    );
  });

  it('공정명이 비면 걸린다', () => {
    expect(validateOperationDraft(validDraft({ operationName: '' })).operationName).toBe(
      '필수 입력 항목입니다.',
    );
  });

  it('공정명이 공백만이면 필수와 다른 사유로 걸린다', () => {
    expect(validateOperationDraft(validDraft({ operationName: '   ' })).operationName).toBe(
      '공정명은 공백만으로 지정할 수 없습니다.',
    );
  });

  it('표준 C/T가 0이면 걸린다', () => {
    expect(
      validateOperationDraft(validDraft({ standardCycleTimeSec: '0' })).standardCycleTimeSec,
    ).toBe('표준 C/T는 0보다 큰 숫자(초)로 입력해 주세요.');
  });

  it('표준 C/T가 음수거나 숫자가 아니면 걸린다', () => {
    expect(
      validateOperationDraft(validDraft({ standardCycleTimeSec: '-1' })).standardCycleTimeSec,
    ).toBeDefined();
    expect(
      validateOperationDraft(validDraft({ standardCycleTimeSec: 'abc' })).standardCycleTimeSec,
    ).toBeDefined();
  });

  it('표준 수율(%)이 100을 넘으면 걸린다', () => {
    expect(
      validateOperationDraft(validDraft({ standardYieldRate: '100.1' })).standardYieldRate,
    ).toBe('표준 수율은 0~100 사이로 입력해 주세요.');
  });

  it('표준 수율이 음수면 걸리고 경계값 0·100은 통과한다', () => {
    expect(
      validateOperationDraft(validDraft({ standardYieldRate: '-0.1' })).standardYieldRate,
    ).toBeDefined();
    expect(validateOperationDraft(validDraft({ standardYieldRate: '0' }))).toEqual({});
    expect(validateOperationDraft(validDraft({ standardYieldRate: '100' }))).toEqual({});
  });

  it('표준 C/T와 표준 수율은 비워 둘 수 있다', () => {
    expect(
      validateOperationDraft(validDraft({ standardCycleTimeSec: '', standardYieldRate: '' })),
    ).toEqual({});
  });

  it('여러 칸이 함께 걸리면 모두 돌려준다', () => {
    const errors = validateOperationDraft(
      validDraft({ processId: '', operationName: '', standardYieldRate: '200' }),
    );

    expect(Object.keys(errors).sort()).toEqual(['operationName', 'processId', 'standardYieldRate']);
  });
});

describe('hasIncompleteDraft', () => {
  it('한 행이라도 걸리면 참이다', () => {
    expect(hasIncompleteDraft([validDraft(), validDraft({ operationName: '' })])).toBe(true);
  });

  it('전부 통과하면 거짓이고 빈 목록도 거짓이다', () => {
    expect(hasIncompleteDraft([validDraft(), validDraft()])).toBe(false);
    expect(hasIncompleteDraft([])).toBe(false);
  });
});
