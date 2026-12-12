import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  INSPECTION_ITEM_FIELDS,
  MEASUREMENT_METHOD_CODE,
  isMeasurement,
  validateInspectionItem,
} from './inspection-item-validation';
import { emptyInspectionItemValues } from './mappers';
import type { InspectionItemFormValues } from './types';

const t = messages.equipmentMaster.inspectionItem.validation;

const CREATE = { isCreate: true };
const EDIT = { isCreate: false };

const visual = (overrides: Partial<InspectionItemFormValues> = {}): InspectionItemFormValues => ({
  ...emptyInspectionItemValues('11'),
  itemCode: 'INS-01',
  itemName: '벨트 장력',
  inspectionTypeCode: 'DAILY',
  judgmentMethodCode: 'VISUAL',
  sequenceNo: '1',
  ...overrides,
});

const measured = (overrides: Partial<InspectionItemFormValues> = {}): InspectionItemFormValues =>
  visual({
    judgmentMethodCode: MEASUREMENT_METHOD_CODE,
    uomId: '3',
    lowerLimit: '10',
    upperLimit: '20',
    ...overrides,
  });

describe('창이 소유한 칸', () => {
  it('창에 실제로 있는 칸들뿐이다', () => {
    expect([...INSPECTION_ITEM_FIELDS]).toEqual([
      'plantId',
      'itemCode',
      'itemName',
      'inspectionTypeCode',
      'judgmentMethodCode',
      'uomId',
      'lowerLimit',
      'upperLimit',
      'sequenceNo',
      'inspectionPoint',
    ]);
  });
});

describe('측정값 판정인가', () => {
  it('그 코드값이면 그렇다', () => {
    expect(isMeasurement(measured())).toBe(true);
  });

  it('육안이면 아니다', () => {
    expect(isMeasurement(visual())).toBe(false);
  });

  it('고르지 않았으면 아니다', () => {
    expect(isMeasurement(visual({ judgmentMethodCode: '' }))).toBe(false);
  });
});

describe('점검 항목 검증 — 공통', () => {
  it('육안 판정은 다 채우면 오류가 없다', () => {
    expect(validateInspectionItem(visual(), CREATE)).toEqual({});
  });

  it('이름은 언제나 필수다', () => {
    expect(validateInspectionItem(visual({ itemName: '  ' }), EDIT).itemName).toBe(t.required);
  });

  it('점검 유형과 판정 방식은 필수다', () => {
    const errors = validateInspectionItem(
      visual({ inspectionTypeCode: '', judgmentMethodCode: '' }),
      CREATE,
    );

    expect(errors.inspectionTypeCode).toBe(t.required);
    expect(errors.judgmentMethodCode).toBe(t.required);
  });

  it('수정에서는 코드와 공장을 묻지 않는다', () => {
    const errors = validateInspectionItem(visual({ itemCode: '', plantId: '' }), EDIT);

    expect(errors.itemCode).toBeUndefined();
    expect(errors.plantId).toBeUndefined();
  });

  it('등록에서는 코드와 공장을 묻는다', () => {
    const errors = validateInspectionItem(visual({ itemCode: '', plantId: '' }), CREATE);

    expect(errors.itemCode).toBe(t.required);
    expect(errors.plantId).toBe(t.required);
  });

  it('표시 순서는 필수다', () => {
    expect(validateInspectionItem(visual({ sequenceNo: '' }), CREATE).sequenceNo).toBe(t.required);
  });

  it('순서는 1부터다 — 0·음수·소수를 막는다', () => {
    expect(validateInspectionItem(visual({ sequenceNo: '1' }), CREATE).sequenceNo).toBeUndefined();

    for (const value of ['0', '-1', '1.5']) {
      expect(validateInspectionItem(visual({ sequenceNo: value }), CREATE).sequenceNo).toBe(
        t.sequencePositive,
      );
    }
  });
});

describe('점검 항목 검증 — 측정값의 짝 제약', () => {
  it('다 채우면 오류가 없다', () => {
    expect(validateInspectionItem(measured(), CREATE)).toEqual({});
  });

  it('단위·하한·상한이 함께 필요하다', () => {
    const errors = validateInspectionItem(
      measured({ uomId: '', lowerLimit: '', upperLimit: '' }),
      CREATE,
    );

    expect(errors.uomId).toBe(t.required);
    expect(errors.lowerLimit).toBe(t.required);
    expect(errors.upperLimit).toBe(t.required);
  });

  it('하나만 채워도 나머지를 묻는다', () => {
    const errors = validateInspectionItem(measured({ lowerLimit: '', upperLimit: '' }), CREATE);

    expect(errors.uomId).toBeUndefined();
    expect(errors.lowerLimit).toBe(t.required);
    expect(errors.upperLimit).toBe(t.required);
  });

  it('수가 아닌 상하한은 「비었다」가 아니라 「수가 아니다」다', () => {
    const errors = validateInspectionItem(
      measured({ lowerLimit: '십', upperLimit: '스물' }),
      CREATE,
    );

    expect(errors.lowerLimit).toBe(t.mustBeNumber);
    expect(errors.upperLimit).toBe(t.mustBeNumber);
  });

  it('하한이 상한보다 크면 막는다', () => {
    expect(validateInspectionItem(measured({ lowerLimit: '30' }), CREATE).upperLimit).toBe(
      t.limitOrder,
    );
  });

  it('하한과 상한이 같으면 막지 않는다', () => {
    expect(
      validateInspectionItem(measured({ lowerLimit: '10', upperLimit: '10' }), CREATE).upperLimit,
    ).toBeUndefined();
  });

  it('읽을 수 없는 값에는 순서 문제를 겹쳐 내지 않는다', () => {
    expect(
      validateInspectionItem(measured({ lowerLimit: '십' }), CREATE).upperLimit,
    ).toBeUndefined();
  });

  it('육안이면 단위·상하한을 묻지 않는다', () => {
    const errors = validateInspectionItem(
      visual({ uomId: '', lowerLimit: '', upperLimit: '' }),
      CREATE,
    );

    expect(errors.uomId).toBeUndefined();
    expect(errors.lowerLimit).toBeUndefined();
    expect(errors.upperLimit).toBeUndefined();
  });
});
