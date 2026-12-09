import { describe, expect, it } from 'vitest';

import { warehouseFixtures } from './fixtures';
import {
  activeInProcessOf,
  createDefaultsOf,
  toWarehouseCreate,
  validateWarehouseCreate,
} from './warehouse-create';

const plant = {
  plantId: 11,
  legalEntityId: 1,
  businessUnitId: 21,
  plantCode: 'PL11',
  plantName: '부품 공장',
  timezoneCode: 'STANDARD',
  isActive: true,
};

describe('재공창고 추가', () => {
  it('공장을 고르면 코드는 WIP-{공장 코드}, 이름은 재공창고로 채운다', () => {
    expect(createDefaultsOf(plant)).toEqual({
      plantId: '11',
      warehouseCode: 'WIP-PL11',
      warehouseName: '재공창고',
    });
  });

  it('본문은 재공창고 유형 · 공장의 사업부를 싣고 창고 위치 코드는 서버에 맡긴다', () => {
    const body = toWarehouseCreate(
      { plantId: '11', warehouseCode: ' WIP-PL11 ', warehouseName: ' 재공창고 ' },
      plant,
    );

    expect(body).toEqual({
      plantId: 11,
      businessUnitId: 21,
      warehouseCode: 'WIP-PL11',
      warehouseName: '재공창고',
      warehouseTypeCode: 'IN_PROCESS',
      isExternal: false,
      isDefect: false,
    });
    expect(body).not.toHaveProperty('locationPrefix');
  });

  it('그 공장에서 사용 중인 재공창고만 찾는다', () => {
    const base = warehouseFixtures[0]!;
    const wip = { ...base, warehouseId: 9001, warehouseTypeCode: 'IN_PROCESS', plantId: 11 };

    expect(activeInProcessOf([wip], '11')).toBe(wip);
    expect(activeInProcessOf([wip], '12')).toBeNull();
    expect(activeInProcessOf([{ ...wip, isActive: false }], '11')).toBeNull();
    expect(activeInProcessOf([base], '11')).toBeNull();
  });

  it('공백만 있는 칸은 비었다', () => {
    expect(
      validateWarehouseCreate({ plantId: '11', warehouseCode: '  ', warehouseName: '재공창고' }),
    ).toEqual({ warehouseCode: '필수 입력 항목입니다.' });
  });
});
