import { describe, expect, it } from 'vitest';

import type { UomConversionDraft } from './uom-conversion-draft';
import { duplicateDraftIds, validateUomConversionDraft } from './uom-conversion-validation';

const draftOf = (overrides: Partial<UomConversionDraft> = {}): UomConversionDraft => ({
  draftId: 'new:1',
  fromUomId: '7001',
  toUomId: '7002',
  conversionRate: '2.5',
  effectiveFrom: '2026-01-01',
  effectiveTo: '',
  ...overrides,
});

describe('validateUomConversionDraft — 필수', () => {
  it('제대로 채운 줄은 통과한다', () => {
    expect(validateUomConversionDraft(draftOf(), [])).toEqual({});
  });

  it.each([
    ['fromUomId', { fromUomId: '' }],
    ['toUomId', { toUomId: '' }],
    ['conversionRate', { conversionRate: '' }],
    ['effectiveFrom', { effectiveFrom: '' }],
  ] as [string, Partial<UomConversionDraft>][])('%s 를 비우면 필수 오류다', (field, patch) => {
    expect(validateUomConversionDraft(draftOf(patch), [])[field]).toBe('필수 입력 항목입니다.');
  });

  it('유효 종료는 비워도 된다', () => {
    expect(validateUomConversionDraft(draftOf({ effectiveTo: '' }), [])).toEqual({});
  });
});

describe('validateUomConversionDraft — 환산 비율', () => {
  it('0을 거부한다 — 「비었다」와 다른 오류다', () => {
    const errors = validateUomConversionDraft(draftOf({ conversionRate: '0' }), []);

    expect(errors.conversionRate).toBe('환산 비율은 0보다 큰 수로 입력해 주세요.');
  });

  it('음수를 거부한다', () => {
    expect(validateUomConversionDraft(draftOf({ conversionRate: '-1' }), []).conversionRate).toBe(
      '환산 비율은 0보다 큰 수로 입력해 주세요.',
    );
  });

  it('숫자가 아니면 거부한다', () => {
    expect(validateUomConversionDraft(draftOf({ conversionRate: 'abc' }), []).conversionRate).toBe(
      '환산 비율은 0보다 큰 수로 입력해 주세요.',
    );
  });

  it('소수점 여덟 자리를 허용한다', () => {
    expect(validateUomConversionDraft(draftOf({ conversionRate: '0.00012345' }), [])).toEqual({});
  });

  it('아홉 자리도 화면이 막지 않는다 — 판정은 서버 몫이다', () => {
    expect(validateUomConversionDraft(draftOf({ conversionRate: '0.000123456' }), [])).toEqual({});
  });

  it('아주 작은 양수는 통과한다', () => {
    expect(validateUomConversionDraft(draftOf({ conversionRate: '0.00000001' }), [])).toEqual({});
  });
});

describe('validateUomConversionDraft — 변환 전 ≠ 변환 후', () => {
  it('같은 단위를 고르면 막는다', () => {
    expect(validateUomConversionDraft(draftOf({ toUomId: '7001' }), []).toUomId).toBe(
      '변환 전 단위와 변환 후 단위는 서로 달라야 합니다.',
    );
  });

  it('둘 다 비었을 때는 필수 문구만 낸다', () => {
    expect(validateUomConversionDraft(draftOf({ fromUomId: '', toUomId: '' }), []).toUomId).toBe(
      '필수 입력 항목입니다.',
    );
  });
});

describe('validateUomConversionDraft — 유효기간', () => {
  it('종료가 시작보다 앞서면 두 칸에 함께 오류가 붙는다', () => {
    const errors = validateUomConversionDraft(
      draftOf({ effectiveFrom: '2026-03-01', effectiveTo: '2026-02-01' }),
      [],
    );

    expect(errors.effectiveFrom).toBe('유효 종료는 유효 시작과 같거나 이후여야 합니다.');
    expect(errors.effectiveTo).toBe(errors.effectiveFrom);
  });

  it('같은 날은 허용한다', () => {
    expect(
      validateUomConversionDraft(
        draftOf({ effectiveFrom: '2026-03-01', effectiveTo: '2026-03-01' }),
        [],
      ),
    ).toEqual({});
  });
});

describe('validateUomConversionDraft — 중복 (M29)', () => {
  const existing = draftOf({ draftId: 'saved:4001' });

  it('세 값이 같은 줄이 이미 있으면 막는다', () => {
    const errors = validateUomConversionDraft(draftOf({ draftId: 'new:2' }), [existing]);

    expect(errors.fromUomId).toBe(
      '변환 전 단위, 변환 후 단위, 유효 시작이 같은 행이 이미 있습니다.',
    );
  });

  it('유효 종료만 다른 줄도 중복으로 본다', () => {
    const errors = validateUomConversionDraft(
      draftOf({ draftId: 'new:2', effectiveTo: '2026-12-31' }),
      [existing],
    );

    expect(errors.fromUomId).toBe(
      '변환 전 단위, 변환 후 단위, 유효 시작이 같은 행이 이미 있습니다.',
    );
  });

  it('자기 자신은 중복으로 세지 않는다', () => {
    expect(validateUomConversionDraft(existing, [existing])).toEqual({});
  });

  it('유효 시작이 다르면 중복이 아니다', () => {
    expect(
      validateUomConversionDraft(draftOf({ draftId: 'new:2', effectiveFrom: '2026-02-01' }), [
        existing,
      ]),
    ).toEqual({});
  });
});

describe('duplicateDraftIds', () => {
  it('겹친 줄을 전부 짚는다', () => {
    const ids = duplicateDraftIds([
      draftOf({ draftId: 'a' }),
      draftOf({ draftId: 'b' }),
      draftOf({ draftId: 'c', effectiveFrom: '2026-05-01' }),
    ]);

    expect(ids).toEqual(new Set(['a', 'b']));
  });

  it('겹친 줄이 없으면 빈 집합이다', () => {
    expect(
      duplicateDraftIds([draftOf({ draftId: 'a' }), draftOf({ draftId: 'b', toUomId: '7003' })]),
    ).toEqual(new Set());
  });
});
