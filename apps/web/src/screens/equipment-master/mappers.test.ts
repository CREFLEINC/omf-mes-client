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

  /* 널과 없음을 다른 모양으로 두면 「고르지 않음」이 두 값이 되어 비교가 어긋난다. */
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
  };

  it('코드와 이름의 앞뒤 공백을 떼고 보낸다', () => {
    const body = toGroupUpdate(values, true);

    expect(body.groupCode).toBe('GRP-A');
    expect(body.groupName).toBe('프레스 구역');
  });

  /*
   * ⭐ 계약이 「groupCode 는 참조가 0일 때만 보낼 수 있다」로 정했다.
   * 잠긴 코드를 되돌려 보내면 값이 같아도 서버가 거절할 수 있고, 화면은 사용자가
   * 건드리지도 않은 칸 때문에 저장이 막힌 이유를 설명하지 못한다.
   */
  it('코드가 잠겨 있으면 groupCode 키 자체를 싣지 않는다', () => {
    const body = toGroupUpdate(values, false);

    expect('groupCode' in body).toBe(false);
    expect(body.groupName).toBe('프레스 구역');
  });

  it('코드가 열려 있으면 groupCode 를 싣는다', () => {
    expect('groupCode' in toGroupUpdate(values, true)).toBe(true);
  });

  /* 공장은 등록으로만 정하고, 사용 여부는 별도 경로가 받는다 — 수정 본문에 자리가 없다. */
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

  /* 생략은 「유지」라 비운 칸을 생략하면 해제가 서버에 닿지 않는다 — 언제나 싣는다. */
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

  /* 생략하면 서버가 그대로 두므로, 지우려면 null 을 보내야 한다. */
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
    });
  });

  /* 신규는 참조가 있을 수 없어 코드가 언제나 열려 있다 — 계약도 필수로 둔다. */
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

  /*
   * ⭐ 이 화면이 소유하지 않는 값. PUT 이 전체 교체라 빼면 계측기 마스터가 정한 것이 지워진다 —
   * 보이지도 고치지도 않지만 지우지도 않는다(공유계약 B-13).
   */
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

  /* 계약이 「폐기는 :dispose 가, 사용 중지는 :deactivate 가 받는다」고 정했다. */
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

  it('등록 본문은 수정 본문에 공장을 더한 형태다', () => {
    const body = toEquipmentCreate(equipmentToFormValues(equipment), carriedFrom(equipment), 11);

    expect(body.plantId).toBe(11);
    expect(body.equipmentCode).toBe('EQ-01');
  });

  /* 좌측에서 고른 그룹 아래에 등록하는 것이 정상 경로다 — 사용자가 다시 고르게 하지 않는다. */
  it('신규 폼은 고른 그룹을 소속으로 넣어 둔다', () => {
    expect(emptyEquipmentFormValues('101').productionLineId).toBe('101');
  });

  /* 고르지 않은 유형이 서버로 나가면 안 된다 — 비워 두어야 필수 검증이 막는다. */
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

  /* 순서는 정해야 하는 값이다 — 0을 미리 넣으면 정한 것으로 읽힌다. */
  it('신규 폼의 표시 순서는 비어 있다', () => {
    expect(emptyInspectionItemValues().sequenceNo).toBe('');
  });

  it('고른 공장을 초기값으로 받는다', () => {
    expect(emptyInspectionItemValues('12').plantId).toBe('12');
  });

  it('표시 순서가 수가 되어 나간다', () => {
    expect(toInspectionItemCreate(values()).sequenceNo).toBe(2);
  });

  /** ⛔ 빈 점검부위를 빈 문자열로 보내면 「빈 값이 적혔다」가 된다 — 「없음」은 null 이다. */
  it('빈 점검부위는 null 로 나간다', () => {
    expect(toInspectionItemCreate(values()).inspectionPoint).toBeNull();
  });

  /**
   * ⛔ **육안이면 측정 세 칸을 «비워» 보낸다.** 판정 방식을 바꿔 저장할 때 앞서 적어 둔
   * 상하한이 남으면 「육안인데 상한이 있는」 자료가 생기고, 다음에 본 사람은 어느 쪽이
   * 맞는지 알 수 없다.
   */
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

  /** ⛔ 코드가 잠겨 있으면 아예 싣지 않는다 — 실으면 서버가 「못 바꾼다」로 거절한다. */
  it('코드가 잠겨 있으면 코드를 싣지 않는다', () => {
    expect('itemCode' in toInspectionItemUpdate(values(), false)).toBe(false);
    expect(toInspectionItemUpdate(values(), true).itemCode).toBe('INS-01');
  });

  /** ⭐ 수정 본문에 공장이 없다 — 항목이 속한 공장은 옮길 수 없다(계약). */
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
      /* 오지 않은 점검부위는 빈 칸이다 — 「없음」과 「안 왔다」의 결과가 같다. */
      inspectionPoint: '',
    });
  });
});
