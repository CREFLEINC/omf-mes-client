import { describe, expect, it } from 'vitest';

import { makeEquipment, makeGroup } from './fixtures';
import {
  carriedFrom,
  emptyCarriedValues,
  emptyEquipmentFormValues,
  emptyGroupFormValues,
  emptyInspectionItemValues,
  equipmentToFormValues,
  groupToFormValues,
  inspectionItemToFormValues,
  isSameEquipmentValues,
  isSameGroupValues,
  toEquipmentCreate,
  toEquipmentUpdate,
  toGroupCreate,
  toGroupUpdate,
  toInspectionItemCreate,
  toInspectionItemUpdate,
} from './mappers';
import type { InspectionItemFormValues } from './types';

describe('groupToFormValues', () => {
  it('식별자를 문자열로 옮긴다 — 선택칸이 문자열을 다룬다', () => {
    const values = groupToFormValues(
      makeGroup(101, 'GRP-A', { plantId: 11, parentGroupId: 99, groupTypeCode: 'LINE' }),
    );

    expect(values).toEqual({
      plantId: '11',
      groupCode: 'GRP-A',
      groupName: 'GRP-A 그룹',
      nameVi: '',
      groupTypeCode: 'LINE',
      parentGroupId: '99',
      defaultFgLocationId: '',
      departmentId: '',
      expectedStopPct: '',
    });
  });

  it('라인 기본 위치를 문자열로 옮긴다 — 서버 선행 칸이라 없으면 빈 값이다', () => {
    const values = groupToFormValues({
      ...makeGroup(101, 'GRP-A'),
      defaultFgLocationId: null,
    } as ReturnType<typeof makeGroup>);

    expect(values).toMatchObject({
      defaultFgLocationId: '',
      departmentId: '',
      expectedStopPct: '',
    });
  });

  it('담당 부서를 문자열로 옮긴다 — 서버 선행 칸이라 없으면 빈 값이다', () => {
    expect(
      groupToFormValues({ ...makeGroup(101, 'GRP-A'), departmentId: 7 } as ReturnType<
        typeof makeGroup
      >).departmentId,
    ).toBe('7');
    expect(groupToFormValues(makeGroup(101, 'GRP-A')).departmentId).toBe('');
  });

  it('상위그룹이 비었으면 빈 문자열 하나로 모은다', () => {
    expect(groupToFormValues(makeGroup(101, 'GRP-A')).parentGroupId).toBe('');
    expect(
      groupToFormValues(makeGroup(101, 'GRP-A', { parentGroupId: undefined })).parentGroupId,
    ).toBe('');
  });
});

describe('emptyGroupFormValues', () => {
  it('그룹유형을 포함해 전부 비운다 — 기본값을 심지 않는다', () => {
    expect(emptyGroupFormValues()).toEqual({
      plantId: '',
      groupCode: '',
      groupName: '',
      nameVi: '',
      groupTypeCode: '',
      parentGroupId: '',
      defaultFgLocationId: '',
      departmentId: '',
      expectedStopPct: '',
    });
  });
});

describe('toGroupUpdate', () => {
  const values = {
    plantId: '11',
    groupCode: '  GRP-A  ',
    groupName: '  프레스 구역  ',
    nameVi: '',
    groupTypeCode: 'LINE',
    parentGroupId: '99',
    defaultFgLocationId: '',
    departmentId: '',
    expectedStopPct: '',
  };

  it('코드와 이름의 앞뒤 공백을 떼고 보낸다', () => {
    const body = toGroupUpdate(values, true);

    expect(body.groupCode).toBe('GRP-A');
    expect(body.groupName).toBe('프레스 구역');
  });

  it('코드가 잠겨 있으면 groupCode 키 자체를 싣지 않는다', () => {
    const body = toGroupUpdate(values, false);

    expect('groupCode' in body).toBe(false);
    expect(body.groupName).toBe('프레스 구역');
  });

  it('코드가 열려 있으면 groupCode 를 싣는다', () => {
    expect('groupCode' in toGroupUpdate(values, true)).toBe(true);
  });

  it('공장과 사용 여부를 수정 본문에 싣지 않는다', () => {
    const body = toGroupUpdate(values, true);

    expect('plantId' in body).toBe(false);
    expect('isActive' in body).toBe(false);
  });

  it('상위그룹이 비었으면 널로 되돌린다', () => {
    expect(toGroupUpdate({ ...values, parentGroupId: '' }, true).parentGroupId).toBeNull();
  });

  it('상위그룹이 있으면 숫자로 보낸다', () => {
    expect(toGroupUpdate(values, true).parentGroupId).toBe(99);
  });

  it('기본 위치는 고른 것은 숫자로, 비운 것은 널로 보낸다 — 비우면 서버가 지운다', () => {
    const body = toGroupUpdate({ ...values, defaultFgLocationId: '' }, true);

    expect(body).toMatchObject({
      defaultFgLocationId: null,
    });
  });

  it('담당 부서는 고른 것은 숫자로, 비운 것은 널로 보낸다 — 널이면 서버가 해제한다', () => {
    expect(toGroupUpdate({ ...values, departmentId: '7' }, true).departmentId).toBe(7);
    expect(toGroupUpdate({ ...values, departmentId: '' }, true).departmentId).toBeNull();
  });
});

describe('베트남어명', () => {
  const group = {
    plantId: '11',
    groupCode: 'GRP-A',
    groupName: '프레스 구역',
    nameVi: '',
    groupTypeCode: 'LINE',
    parentGroupId: '',
    defaultFgLocationId: '',
    departmentId: '',
    expectedStopPct: '',
  };

  it('받은 값이 없으면 빈 칸으로, 있으면 그대로 폼에 싣는다', () => {
    expect(groupToFormValues(makeGroup(101, 'GRP-A')).nameVi).toBe('');
    expect(groupToFormValues({ ...makeGroup(101, 'GRP-A'), nameVi: 'Dây chuyền A' }).nameVi).toBe(
      'Dây chuyền A',
    );
    expect(equipmentToFormValues({ ...makeEquipment(1, 'EQ-01'), nameVi: 'Máy ép 1' }).nameVi).toBe(
      'Máy ép 1',
    );
  });

  it('앞뒤 공백을 떼고 보낸다', () => {
    expect(toGroupUpdate({ ...group, nameVi: '  Dây chuyền A ' }, true).nameVi).toBe(
      'Dây chuyền A',
    );
  });

  it('비우면 null 로 보낸다 — 지운 값이 서버에 남지 않게', () => {
    expect(toGroupUpdate(group, true).nameVi).toBeNull();
    expect(toGroupUpdate({ ...group, nameVi: '   ' }, true).nameVi).toBeNull();
    expect(toGroupCreate(group).nameVi).toBeNull();
  });

  it('베트남어명만 달라도 고친 것으로 본다', () => {
    expect(isSameGroupValues(group, { ...group, nameVi: 'Dây chuyền A' })).toBe(false);
  });
});

describe('toGroupCreate', () => {
  const values = {
    plantId: '11',
    groupCode: 'GRP-A',
    groupName: '프레스 구역',
    nameVi: '',
    groupTypeCode: 'LINE',
    parentGroupId: '',
    defaultFgLocationId: '',
    departmentId: '',
    expectedStopPct: '',
  };

  it('수정 본문에 공장을 더한 형태이고 공장은 숫자다', () => {
    expect(toGroupCreate(values)).toEqual({
      plantId: 11,
      groupCode: 'GRP-A',
      groupName: '프레스 구역',
      nameVi: null,
      groupTypeCode: 'LINE',
      parentGroupId: null,
      defaultFgLocationId: null,
      departmentId: null,
      expectedStopPct: null,
    });
  });

  it('신규 등록은 코드를 반드시 싣는다', () => {
    expect(toGroupCreate(values).groupCode).toBe('GRP-A');
  });
});

describe('isSameGroupValues', () => {
  const base = {
    plantId: '11',
    groupCode: 'GRP-A',
    groupName: '가',
    nameVi: '',
    groupTypeCode: 'LINE',
    parentGroupId: '',
    defaultFgLocationId: '',
    departmentId: '',
    expectedStopPct: '',
  };

  it('모든 칸이 같으면 참이다', () => {
    expect(isSameGroupValues(base, { ...base })).toBe(true);
  });

  it.each([
    ['plantId', '12'],
    ['groupCode', 'GRP-B'],
    ['groupName', '나'],
    ['defaultFgLocationId', '302'],
    ['groupTypeCode', 'WORK_AREA'],
    ['parentGroupId', '99'],
    ['departmentId', '7'],
  ] as const)('%s 가 다르면 거짓이다', (field, value) => {
    expect(isSameGroupValues(base, { ...base, [field]: value })).toBe(false);
  });
});

describe('설비 매퍼', () => {
  const equipment = makeEquipment(2001, 'EQ-01', {
    processId: 21,
    productionLineId: 101,
    calibrationCycleTypeCode: 'MONTH',
    calibrationCycleInterval: 12,
    precisionValue: 0.01,
    precisionUomId: 31,
  });

  it('식별자를 문자열로 옮긴다', () => {
    expect(equipmentToFormValues(equipment)).toEqual({
      equipmentCode: 'EQ-01',
      equipmentName: 'EQ-01 설비',
      nameVi: '',
      equipmentTypeCode: 'PENDING',
      productionLineId: '101',
      processId: '21',
      tonnage: '',
      modelName: '',
      calibrationRequired: false,
    });
  });

  it('소속 그룹·공정이 비었으면 빈 문자열 하나로 모은다', () => {
    const values = equipmentToFormValues(
      makeEquipment(2001, 'EQ-01', { productionLineId: null, processId: undefined }),
    );

    expect(values.productionLineId).toBe('');
    expect(values.processId).toBe('');
  });

  it('계측기 마스터가 정한 값을 그대로 떠 둔다', () => {
    expect(carriedFrom(equipment)).toEqual({
      calibrationCycleTypeCode: 'MONTH',
      calibrationCycleInterval: 12,
      precisionValue: 0.01,
      precisionUomId: 31,
    });
  });

  it('그 값을 수정 본문에 그대로 되돌려 보낸다', () => {
    const body = toEquipmentUpdate(equipmentToFormValues(equipment), carriedFrom(equipment), true);

    expect(body.calibrationCycleTypeCode).toBe('MONTH');
    expect(body.calibrationCycleInterval).toBe(12);
    expect(body.precisionValue).toBe(0.01);
    expect(body.precisionUomId).toBe(31);
  });

  it('운용 상태와 검교정 일자를 수정 본문에 싣지 않는다', () => {
    const body = toEquipmentUpdate(equipmentToFormValues(equipment), carriedFrom(equipment), true);

    expect('statusCode' in body).toBe(false);
    expect('lastCalibrationDate' in body).toBe(false);
    expect('calibrationDueDate' in body).toBe(false);
    expect('isActive' in body).toBe(false);
  });

  it('코드가 잠겨 있으면 equipmentCode 키 자체를 싣지 않는다', () => {
    const body = toEquipmentUpdate(equipmentToFormValues(equipment), carriedFrom(equipment), false);

    expect('equipmentCode' in body).toBe(false);
  });

  it('코드와 이름의 앞뒤 공백을 떼고 보낸다', () => {
    const body = toEquipmentUpdate(
      { ...equipmentToFormValues(equipment), equipmentCode: '  EQ-01  ', equipmentName: '  가  ' },
      carriedFrom(equipment),
      true,
    );

    expect(body.equipmentCode).toBe('EQ-01');
    expect(body.equipmentName).toBe('가');
  });

  it('읽은 톤수와 모델명을 수정 요청에 그대로 싣는다', () => {
    const machine = makeEquipment(2002, 'EQ-02', {
      equipmentTypeCode: 'INJECTION_MOLDING',
      tonnage: 300,
      modelName: 'VE1200III/300',
    });
    const body = toEquipmentUpdate(equipmentToFormValues(machine), carriedFrom(machine), false);

    expect(body).toMatchObject({ tonnage: 300, modelName: 'VE1200III/300' });
  });

  it('사출기가 아니면 톤수를 비워 보낸다', () => {
    const values = {
      ...equipmentToFormValues(
        makeEquipment(2002, 'EQ-02', { equipmentTypeCode: 'INJECTION_MOLDING', tonnage: 300 }),
      ),
      equipmentTypeCode: 'PRESS',
    };

    expect(toEquipmentUpdate(values, emptyCarriedValues(), false).tonnage).toBeNull();
  });

  it('등록 본문은 수정 본문에 공장을 더한 형태다', () => {
    const body = toEquipmentCreate(equipmentToFormValues(equipment), carriedFrom(equipment), 11);

    expect(body.plantId).toBe(11);
    expect(body.equipmentCode).toBe('EQ-01');
  });

  it('신규 폼은 고른 그룹을 소속으로 넣어 둔다', () => {
    expect(emptyEquipmentFormValues('101').productionLineId).toBe('101');
  });

  it('신규 폼의 설비유형은 비어 있다', () => {
    expect(emptyEquipmentFormValues('101').equipmentTypeCode).toBe('');
  });

  it('신규 설비에는 계측기 마스터가 정한 값이 아직 없다', () => {
    expect(emptyCarriedValues()).toEqual({
      calibrationCycleTypeCode: null,
      calibrationCycleInterval: null,
      precisionValue: null,
      precisionUomId: null,
    });
  });

  it.each([
    ['equipmentCode', 'EQ-02'],
    ['equipmentName', '나'],
    ['equipmentTypeCode', 'OTHER'],
    ['productionLineId', '102'],
    ['processId', '22'],
  ] as const)('%s 가 다르면 고친 것으로 센다', (field, value) => {
    const base = equipmentToFormValues(equipment);

    expect(isSameEquipmentValues(base, { ...base, [field]: value })).toBe(false);
  });

  it('검교정 대상이 다르면 고친 것으로 센다', () => {
    const base = equipmentToFormValues(equipment);

    expect(isSameEquipmentValues(base, { ...base, calibrationRequired: true })).toBe(false);
    expect(isSameEquipmentValues(base, { ...base })).toBe(true);
  });
});

describe('점검 항목 폼 ↔ 계약', () => {
  const values = (overrides: Partial<InspectionItemFormValues> = {}): InspectionItemFormValues => ({
    ...emptyInspectionItemValues('11'),
    itemCode: 'INS-01',
    itemName: '벨트 장력',
    inspectionTypeCode: 'DAILY',
    judgmentMethodCode: 'VISUAL',
    sequenceNo: '2',
    ...overrides,
  });

  it('신규 폼의 표시 순서는 비어 있다', () => {
    expect(emptyInspectionItemValues().sequenceNo).toBe('');
  });

  it('고른 공장을 초기값으로 받는다', () => {
    expect(emptyInspectionItemValues('12').plantId).toBe('12');
  });

  it('표시 순서가 수가 되어 나간다', () => {
    expect(toInspectionItemCreate(values()).sequenceNo).toBe(2);
  });

  it('빈 점검부위는 null 로 나간다', () => {
    expect(toInspectionItemCreate(values()).inspectionPoint).toBeNull();
  });

  it('육안 판정은 앞서 적은 측정값을 비워 보낸다', () => {
    const body = toInspectionItemCreate(values({ uomId: '3', lowerLimit: '10', upperLimit: '20' }));

    expect(body.uomId).toBeNull();
    expect(body.lowerLimit).toBeNull();
    expect(body.upperLimit).toBeNull();
  });

  it('측정값 판정은 세 칸을 그대로 싣는다', () => {
    const body = toInspectionItemCreate(
      values({ judgmentMethodCode: 'MEASUREMENT', uomId: '3', lowerLimit: '10', upperLimit: '20' }),
    );

    expect(body.uomId).toBe(3);
    expect(body.lowerLimit).toBe(10);
    expect(body.upperLimit).toBe(20);
  });

  it('코드가 잠겨 있으면 코드를 싣지 않는다', () => {
    expect('itemCode' in toInspectionItemUpdate(values(), false)).toBe(false);
    expect(toInspectionItemUpdate(values(), true).itemCode).toBe('INS-01');
  });

  it('수정 본문에 공장을 싣지 않는다', () => {
    expect('plantId' in toInspectionItemUpdate(values(), true)).toBe(false);
  });

  it('수정 본문은 사용 여부를 싣는다', () => {
    expect(toInspectionItemUpdate(values({ isActive: false }), true).isActive).toBe(false);
  });

  it('받아 온 항목을 폼 값으로 되읽는다', () => {
    const form = inspectionItemToFormValues({
      equipmentInspectionItemId: 4001,
      plantId: 11,
      itemCode: 'INS-01',
      itemName: '벨트 장력',
      inspectionTypeCode: 'DAILY',
      judgmentMethodCode: 'MEASUREMENT',
      uomId: 3,
      lowerLimit: 10,
      upperLimit: 20,
      requiredFlag: false,
      sequenceNo: 5,
      isActive: false,
    });

    expect(form).toMatchObject({
      plantId: '11',
      uomId: '3',
      lowerLimit: '10',
      upperLimit: '20',
      requiredFlag: false,
      sequenceNo: '5',
      isActive: false,
      inspectionPoint: '',
    });
  });
});

describe('수정 창 값 — 베트남어 목록 이름이 저장되지 않는다(omf-all-around#501)', () => {
  it('목록 응답의 원래 이름(registeredName)으로 설비명 칸을 채운다', () => {
    const row = { ...makeEquipment(1, 'EQ-01'), equipmentName: 'Máy ép 1', nameVi: 'Máy ép 1' };
    expect(
      equipmentToFormValues({ ...row, registeredName: '사출기 1호' } as typeof row).equipmentName,
    ).toBe('사출기 1호');
    expect(equipmentToFormValues(makeEquipment(2, 'EQ-02')).equipmentName).toBe(
      makeEquipment(2, 'EQ-02').equipmentName,
    );
  });
});
