import { describe, expect, it } from 'vitest';

import { validatePlanForm } from './plan-validation';
import type { PlanFormValues } from './types';

const values = (overrides: Partial<PlanFormValues> = {}): PlanFormValues => ({
  inspectionPlanCode: 'SYN-PLAN-01',
  inspectionPlanName: '합성 검사기준 A',
  inspectionTypeCode: 'IQC',
  itemId: '40',
  processId: '',
  routingId: '',
  defaultSkip: false,
  rohsFlag: null,
  ...overrides,
});

describe('validatePlanForm', () => {
  it('필수를 모두 채우면 오류가 없다', () => {
    expect(validatePlanForm(values())).toEqual({});
  });

  it('기준코드·기준명·검사 유형이 비면 각각 필수 오류를 낸다', () => {
    const errors = validatePlanForm(
      values({ inspectionPlanCode: '', inspectionPlanName: '', inspectionTypeCode: '' }),
    );

    expect(errors.inspectionPlanCode).toBe('필수 입력 항목입니다.');
    expect(errors.inspectionPlanName).toBe('필수 입력 항목입니다.');
    expect(errors.inspectionTypeCode).toBe('필수 입력 항목입니다.');
  });

  /* PQC 기준은 공정이 필수다(사용자 결정 2026-11-04). IQC · OQC 는 비워도 된다. */
  /* PQC 기준은 제품에 붙는다 — 공정을 묻지 않는다(사용자 결정 2026-11-04). */
  it('PQC 기준도 공정 없이 통과한다', () => {
    expect(validatePlanForm(values({ inspectionTypeCode: 'PQC' }))).toEqual({});
  });

  /* 앞뒤 공백만 있는 값은 눈으로 구분되지 않는 다른 값이 된다. */
  it('공백만 넣은 기준코드·기준명은 거부한다', () => {
    expect(validatePlanForm(values({ inspectionPlanCode: '   ' })).inspectionPlanCode).toBe(
      '기준코드는 공백만으로 지정할 수 없습니다.',
    );
    expect(validatePlanForm(values({ inspectionPlanName: '  ' })).inspectionPlanName).toBe(
      '기준명은 공백만으로 지정할 수 없습니다.',
    );
  });

  /* 품목은 필수다 — 「전 품목 공통 기준」은 없앴다(omf-all-around#366). 공정·라우팅은 비어도 된다. */
  it('품목을 비우면 필수 오류이고, 공정·라우팅은 비어 있어도 통과한다', () => {
    expect(validatePlanForm(values({ itemId: '', processId: '', routingId: '' }))).toEqual({
      itemId: '필수 입력 항목입니다.',
    });
    expect(validatePlanForm(values({ processId: '', routingId: '' }))).toEqual({});
  });

  /*
   * 코드 중복은 검사하지 않는다 — 계약이 그 판정을 서버 몫(uq, 400)으로 두었고
   * 화면이 흉내 내면 서버와 다른 답을 낸다.
   */
  it('코드 중복을 화면에서 판정하지 않는다', () => {
    expect(validatePlanForm(values({ inspectionPlanCode: 'STANDARD' }))).toEqual({});
  });
});
