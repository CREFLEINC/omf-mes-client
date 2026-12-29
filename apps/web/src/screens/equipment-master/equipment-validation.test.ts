import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { EQUIPMENT_FORM_FIELDS, validateEquipment } from './equipment-validation';
import type { EquipmentFormValues } from './types';

const t = messages.equipmentMaster.validation;

const valid: EquipmentFormValues = {
  equipmentCode: 'EQ-01',
  equipmentName: '프레스 1호기',
  nameVi: '',
  equipmentTypeCode: 'PRESS',
  productionLineId: '101',
  processId: '',
  tonnage: '',
  modelName: '',
  calibrationRequired: false,
};

describe('EQUIPMENT_FORM_FIELDS', () => {
  it('폼이 가진 칸을 전부 담는다', () => {
    expect([...EQUIPMENT_FORM_FIELDS].sort()).toEqual(
      [
        'calibrationRequired',
        'equipmentCode',
        'equipmentName',
        'equipmentTypeCode',
        'modelName',
        'nameVi',
        'processId',
        'productionLineId',
        'tonnage',
      ].sort(),
    );
  });
});

describe('validateEquipment', () => {
  it('제대로 채운 값에는 오류가 없다', () => {
    expect(validateEquipment(valid)).toEqual({});
  });

  it('사출기의 톤수는 비우거나 1 이상의 정수만 받는다', () => {
    const errorOf = (tonnage: string, equipmentTypeCode = 'INJECTION_MOLDING') =>
      validateEquipment({ ...valid, equipmentTypeCode, tonnage }).tonnage;

    for (const ok of ['', '1', '1600', ' 120 ', '99999']) expect(errorOf(ok)).toBeUndefined();
    for (const bad of ['0', '-5', '12.5', '120T', '100000']) expect(errorOf(bad)).toBe(t.tonnage);
    expect(errorOf('120T', 'PRESS')).toBeUndefined();
  });

  it('수정에서 코드·이름·유형이 비면 필수 오류를 낸다', () => {
    const errors = validateEquipment({
      ...valid,
      equipmentCode: '',
      equipmentName: '',
      equipmentTypeCode: '',
    });

    expect(errors.equipmentCode).toBe(t.required);
    expect(errors.equipmentName).toBe(t.required);
    expect(errors.equipmentTypeCode).toBe(t.required);
  });

  it('수정에서 공백만 있는 코드는 필수와 다른 사유로 막는다', () => {
    expect(validateEquipment({ ...valid, equipmentCode: '   ' }).equipmentCode).toBe(t.codeBlank);
  });

  it('등록에서는 코드를 비워도 막지 않는다', () => {
    expect(validateEquipment({ ...valid, equipmentCode: '' }, 'create')).toEqual({});
    expect(validateEquipment({ ...valid, equipmentCode: '   ' }, 'create')).toEqual({});
  });

  it('소속 그룹과 소속 공정은 비어도 막지 않는다', () => {
    const errors = validateEquipment({ ...valid, productionLineId: '', processId: '' });

    expect(errors.productionLineId).toBeUndefined();
    expect(errors.processId).toBeUndefined();
  });

  it('검교정 대상이 켜져 있어도 주기를 이유로 막지 않는다', () => {
    expect(validateEquipment({ ...valid, calibrationRequired: true })).toEqual({});
  });
});
