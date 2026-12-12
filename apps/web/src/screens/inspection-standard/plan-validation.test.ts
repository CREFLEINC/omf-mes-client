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

  it('PQC 기준도 공정 없이 통과한다', () => {
    expect(validatePlanForm(values({ inspectionTypeCode: 'PQC' }))).toEqual({});
  });

  it('공백만 넣은 기준코드·기준명은 거부한다', () => {
    expect(validatePlanForm(values({ inspectionPlanCode: '   ' })).inspectionPlanCode).toBe(
      '기준코드는 공백만으로 지정할 수 없습니다.',
    );
    expect(validatePlanForm(values({ inspectionPlanName: '  ' })).inspectionPlanName).toBe(
      '기준명은 공백만으로 지정할 수 없습니다.',
    );
  });

  it('품목을 비우면 필수 오류이고, 공정·라우팅은 비어 있어도 통과한다', () => {
    expect(validatePlanForm(values({ itemId: '', processId: '', routingId: '' }))).toEqual({
      itemId: '필수 입력 항목입니다.',
    });
    expect(validatePlanForm(values({ processId: '', routingId: '' }))).toEqual({});
  });

  it('코드 중복을 화면에서 판정하지 않는다', () => {
    expect(validatePlanForm(values({ inspectionPlanCode: 'STANDARD' }))).toEqual({});
  });
});
