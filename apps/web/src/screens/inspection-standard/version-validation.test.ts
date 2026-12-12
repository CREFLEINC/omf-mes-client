import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { VersionFormValues } from './types';
import { emptyVersionFormValues } from './version-mappers';
import { VERSION_FORM_FIELDS, validateVersionForm } from './version-validation';

const values = (overrides: Partial<VersionFormValues> = {}): VersionFormValues => ({
  effectiveFrom: '2026-08-01',
  effectiveTo: '',
  samplingMethodCode: 'FULL_INSPECTION',
  samplingRatio: '',
  samplingQty: '',
  aqlValue: '',
  aqlInspectionLevelCode: '',
  acceptanceNumber: '',
  rejectionNumber: '',
  guideText: '',
  inspectionMethodText: null,
  ...overrides,
});

describe('VERSION_FORM_FIELDS — 서버 필드 오류 배선', () => {
  it('버전 폼의 입력칸 키를 한 번씩만 담는다', () => {
    const formFields = Object.keys(emptyVersionFormValues())
      .filter((key) => !['effectiveFrom', 'effectiveTo', 'rejectionNumber'].includes(key))
      .sort();
    const knownFields = [...VERSION_FORM_FIELDS].sort();

    expect(new Set(VERSION_FORM_FIELDS).size).toBe(VERSION_FORM_FIELDS.length);
    expect(knownFields).toEqual(formFields);
  });
});

describe('validateVersionForm — 필수', () => {
  it('필수를 모두 채우면 오류가 없다', () => {
    expect(validateVersionForm(values())).toEqual({});
  });

  it('샘플링 방법이 비면 필수 오류를 낸다', () => {
    const errors = validateVersionForm(values({ samplingMethodCode: '' }));

    expect(errors.samplingMethodCode).toBe('필수 입력 항목입니다.');
  });
});

describe('validateVersionForm — 적용 기간', () => {
  it('적용 기간은 검사하지 않는다', () => {
    expect(validateVersionForm(values({ effectiveFrom: '', effectiveTo: '2026-07-31' }))).toEqual(
      {},
    );
  });
});

describe('validateVersionForm — 판정 개수', () => {
  it('불합격 판정 불량 수는 검사하지 않는다', () => {
    expect(validateVersionForm(values({ rejectionNumber: '0' })).rejectionNumber).toBeUndefined();
  });

  it('합격판정개수 0을 통과시킨다', () => {
    expect(validateVersionForm(values({ acceptanceNumber: '0' })).acceptanceNumber).toBeUndefined();
  });

  it('합격판정개수 음수를 거부한다', () => {
    expect(validateVersionForm(values({ acceptanceNumber: '-1' })).acceptanceNumber).toBe(
      '합격 허용 불량 수는 0 이상의 숫자여야 합니다.',
    );
  });

  it('숫자가 아닌 값을 거부한다', () => {
    expect(validateVersionForm(values({ acceptanceNumber: '한' })).acceptanceNumber).toBeDefined();
  });
});

describe('validateVersionForm — 샘플 비율', () => {
  const RATIO_INVALID = '샘플 비율(%)은 0보다 크고 100 이하인 값이어야 합니다.';

  it('비율 0을 거부한다', () => {
    expect(validateVersionForm(values({ samplingRatio: '0' })).samplingRatio).toBe(RATIO_INVALID);
  });

  it('비율 100을 통과시킨다', () => {
    expect(validateVersionForm(values({ samplingRatio: '100' })).samplingRatio).toBeUndefined();
  });

  it('비율 100.1을 거부한다', () => {
    expect(validateVersionForm(values({ samplingRatio: '100.1' })).samplingRatio).toBe(
      RATIO_INVALID,
    );
  });

  it('소수를 통과시킨다 — 정수로 좁히지 않는다', () => {
    expect(validateVersionForm(values({ samplingRatio: '0.5' })).samplingRatio).toBeUndefined();
    expect(validateVersionForm(values({ samplingRatio: '30.5' })).samplingRatio).toBeUndefined();
  });

  it('음수와 숫자가 아닌 값을 거부한다', () => {
    expect(validateVersionForm(values({ samplingRatio: '-1' })).samplingRatio).toBe(RATIO_INVALID);
    expect(validateVersionForm(values({ samplingRatio: '한' })).samplingRatio).toBe(RATIO_INVALID);
  });

  it('전수검사면 빈 칸은 검사하지 않는다', () => {
    expect(validateVersionForm(values({ samplingRatio: '' })).samplingRatio).toBeUndefined();
  });

  it.each(['SAMPLE_BY_UNIT', 'SAMPLE_BY_LOT'])('%s 이면 비율이 필수다', (samplingMethodCode) => {
    expect(
      validateVersionForm(values({ samplingMethodCode, samplingRatio: '' })).samplingRatio,
    ).toBe(messages.inspectionStandard.validation.samplingRatioRequired);
    expect(validateVersionForm(values({ samplingMethodCode, samplingRatio: '10' }))).toEqual({});
  });

  it('샘플 개수만 넣어도 되고, 둘 다 넣거나 1 미만·소수면 개수 칸 오류다', () => {
    const v = messages.inspectionStandard.validation;
    const sampling = { samplingMethodCode: 'SAMPLE_BY_LOT' };

    expect(validateVersionForm(values({ ...sampling, samplingQty: '5' }))).toEqual({});
    expect(
      validateVersionForm(values({ ...sampling, samplingRatio: '10', samplingQty: '5' }))
        .samplingQty,
    ).toBe(v.samplingQtyBoth);
    expect(validateVersionForm(values({ ...sampling, samplingQty: '0' })).samplingQty).toBe(
      v.samplingQtyInvalid,
    );
    expect(validateVersionForm(values({ ...sampling, samplingQty: '1.5' })).samplingQty).toBe(
      v.samplingQtyInvalid,
    );
  });

  it('오류 문면이 「비율」과 「%」를 함께 담고 「수량」·「개수」를 담지 않는다', () => {
    const message = validateVersionForm(values({ samplingRatio: '0' })).samplingRatio ?? '';

    expect(message).toMatch(/비율/);
    expect(message).toMatch(/%/);
    expect(message).not.toMatch(/수량|개수/);
  });
});

describe('validateVersionForm — AQL 샘플링', () => {
  it('AQL 값 · 검사 수준이 비면 각각 필수 오류를 낸다', () => {
    const errors = validateVersionForm(values({ samplingMethodCode: 'AQL' }));

    expect(errors.aqlValue).toBe('필수 입력 항목입니다.');
    expect(errors.aqlInspectionLevelCode).toBe('필수 입력 항목입니다.');
    expect(errors.samplingRatio).toBeUndefined();
  });

  it('둘 다 고르면 샘플 비율 · 개수 없이 통과한다', () => {
    expect(
      validateVersionForm(
        values({ samplingMethodCode: 'AQL', aqlValue: '0.4', aqlInspectionLevelCode: 'G-II' }),
      ),
    ).toEqual({});
  });
});
