import { describe, expect, it } from 'vitest';

import { itemFixtures } from './fixtures';
import { isSameItemAttrsValues, itemToAttrsFormValues, toItemUpdate } from './item-attrs-mappers';
import type { Item, ItemAttrsFormValues } from './types';

const activeItem = itemFixtures[0]!;
const nullableItem = itemFixtures[1]!;
const inactiveItem = itemFixtures[2]!;

const UPDATE_KEYS = [
  'nameKo',
  'nameVi',
  'developmentItem',
  'lotControlled',
  'defaultLotStorageUomId',
  'defaultProductionLotSize',
  'defaultPackageUomId',
  'defaultPackageCount',
  'serialControlTypeCode',
  'shelfLifeDays',
  'inspectionRequired',
  'fifoPolicyCode',
  'negativeStockAllowed',
  'storageConditionCode',
  'openedShelfLifeHours',
  'isActive',
];

const ORIGIN_KEYS = ['itemCode', 'itemName', 'itemTypeCode', 'baseUomId', 'itemId'];

describe('itemToAttrsFormValues', () => {
  it('계약 표현을 폼 표현으로 옮긴다', () => {
    expect(itemToAttrsFormValues(activeItem)).toEqual<ItemAttrsFormValues>({
      nameKo: '합성 품목 A 표시명',
      nameVi: 'Ten san pham tong hop A',
      developmentItem: true,
      lotControlled: true,
      defaultLotStorageUomId: '7001',
      defaultProductionLotSize: '500',
      defaultPackageUomId: '',
      defaultPackageCount: '',
      boxNumbered: false,
      cartLoadQty: '',
      serialControlTypeCode: 'NONE',
      shelfLifeManaged: true,
      shelfLifeDays: '30',
      inspectionRequired: true,
      fifoPolicyCode: 'FIFO',
      negativeStockAllowed: false,
      storageConditionCode: 'SYN-STORAGE-01',
      openedShelfLifeHours: '48',
    });
  });

  it('유효기한이 널이면 관리 토글이 꺼진다', () => {
    const values = itemToAttrsFormValues(nullableItem);

    expect(values.shelfLifeManaged).toBe(false);
    expect(values.shelfLifeDays).toBe('');
  });

  it('유효기한이 0이면 관리 토글이 켜진다', () => {
    const values = itemToAttrsFormValues(inactiveItem);

    expect(values.shelfLifeManaged).toBe(true);
    expect(values.shelfLifeDays).toBe('0');
  });

  it('널 선택 항목을 빈 문자열로 모은다', () => {
    const values = itemToAttrsFormValues(nullableItem);

    expect(values.nameKo).toBe('');
    expect(values.nameVi).toBe('');
    expect(values.defaultLotStorageUomId).toBe('');
    expect(values.defaultProductionLotSize).toBe('');
    expect(values.storageConditionCode).toBe('');
    expect(values.openedShelfLifeHours).toBe('');
  });
});

describe('toItemUpdate — 원본 열이 실리지 않는다 (M02)', () => {
  it('키 집합이 계약의 아홉과 정확히 같다', () => {
    const body = toItemUpdate(itemToAttrsFormValues(activeItem), activeItem);

    expect(Object.keys(body).sort()).toEqual([...UPDATE_KEYS].sort());
  });

  it('원본 4열과 번호를 담지 않는다', () => {
    const body = toItemUpdate(itemToAttrsFormValues(activeItem), activeItem);

    for (const key of ORIGIN_KEYS) {
      expect(body).not.toHaveProperty(key);
    }
  });
});

describe('toItemUpdate — isActive를 되돌려 싣는다 (M03)', () => {
  it('사용 중인 품목은 사용 중으로 실린다', () => {
    expect(toItemUpdate(itemToAttrsFormValues(activeItem), activeItem).isActive).toBe(true);
  });

  it('미사용 품목은 미사용 그대로 실린다 — 되살아나지 않는다', () => {
    expect(toItemUpdate(itemToAttrsFormValues(inactiveItem), inactiveItem).isActive).toBe(false);
  });

  it('폼을 고쳐도 사용 여부는 조회한 값을 따른다', () => {
    const edited: ItemAttrsFormValues = {
      ...itemToAttrsFormValues(inactiveItem),
      lotControlled: true,
    };

    expect(toItemUpdate(edited, inactiveItem).isActive).toBe(false);
  });
});

describe('toItemUpdate — 유효기한 (M04)', () => {
  it('토글을 끄면 이전 값이 남아 있어도 널이 실린다', () => {
    const values: ItemAttrsFormValues = {
      ...itemToAttrsFormValues(activeItem),
      shelfLifeManaged: false,
    };

    expect(toItemUpdate(values, activeItem).shelfLifeDays).toBeNull();
    expect(Object.keys(toItemUpdate(values, activeItem))).toContain('shelfLifeDays');
  });

  it('토글이 켜져 있으면 숫자로 실린다', () => {
    expect(toItemUpdate(itemToAttrsFormValues(activeItem), activeItem).shelfLifeDays).toBe(30);
  });

  it('0도 그대로 0으로 실린다', () => {
    expect(toItemUpdate(itemToAttrsFormValues(inactiveItem), inactiveItem).shelfLifeDays).toBe(0);
  });
});

describe('toItemUpdate — 널 허용 항목', () => {
  it('비운 선택 항목은 키를 빼지 않고 널을 명시한다', () => {
    const body = toItemUpdate(itemToAttrsFormValues(nullableItem), nullableItem);

    expect(body.storageConditionCode).toBeNull();
    expect(body.openedShelfLifeHours).toBeNull();
    expect(body.nameKo).toBeNull();
    expect(body.nameVi).toBeNull();
    expect(body.defaultLotStorageUomId).toBeNull();
    expect(body.defaultProductionLotSize).toBeNull();
    expect(Object.keys(body)).toContain('storageConditionCode');
    expect(Object.keys(body)).toContain('openedShelfLifeHours');
  });

  it('값이 있으면 숫자·문자열로 실린다', () => {
    const body = toItemUpdate(itemToAttrsFormValues(activeItem), activeItem);

    expect(body.storageConditionCode).toBe('SYN-STORAGE-01');
    expect(body.openedShelfLifeHours).toBe(48);
    expect(body.nameKo).toBe('합성 품목 A 표시명');
    expect(body.nameVi).toBe('Ten san pham tong hop A');
    expect(body.developmentItem).toBe(true);
    expect(body.defaultLotStorageUomId).toBe(7001);
    expect(body.defaultProductionLotSize).toBe(500);
  });

  it('코드의 앞뒤 공백을 턴다', () => {
    const values: ItemAttrsFormValues = {
      ...itemToAttrsFormValues(activeItem),
      serialControlTypeCode: '  SYN-SERIAL-01  ',
      fifoPolicyCode: ' FEFO ',
      storageConditionCode: '  ',
      nameKo: '  표시명  ',
      nameVi: '  Ten hien thi  ',
    };
    const body = toItemUpdate(values, activeItem);

    expect(body.serialControlTypeCode).toBe('SYN-SERIAL-01');
    expect(body.fifoPolicyCode).toBe('FEFO');
    expect(body.storageConditionCode).toBeNull();
    expect(body.nameKo).toBe('표시명');
    expect(body.nameVi).toBe('Ten hien thi');
  });
});

describe('isSameItemAttrsValues', () => {
  it('같은 값이면 참이다', () => {
    expect(
      isSameItemAttrsValues(itemToAttrsFormValues(activeItem), itemToAttrsFormValues(activeItem)),
    ).toBe(true);
  });

  it.each([
    ['nameKo', { nameKo: '다른 표시명' }],
    ['nameVi', { nameVi: 'Ten khac' }],
    ['developmentItem', { developmentItem: false }],
    ['lotControlled', { lotControlled: false }],
    ['defaultLotStorageUomId', { defaultLotStorageUomId: '7003' }],
    ['defaultProductionLotSize', { defaultProductionLotSize: '250' }],
    ['defaultPackageUomId', { defaultPackageUomId: '7003' }],
    ['defaultPackageCount', { defaultPackageCount: '10' }],
    ['serialControlTypeCode', { serialControlTypeCode: 'SYN-SERIAL-99' }],
    ['shelfLifeManaged', { shelfLifeManaged: false }],
    ['shelfLifeDays', { shelfLifeDays: '90' }],
    ['inspectionRequired', { inspectionRequired: false }],
    ['fifoPolicyCode', { fifoPolicyCode: 'FEFO' }],
    ['negativeStockAllowed', { negativeStockAllowed: true }],
    ['storageConditionCode', { storageConditionCode: 'SYN-STORAGE-99' }],
    ['openedShelfLifeHours', { openedShelfLifeHours: '99' }],
  ])('%s가 달라지면 거짓이다', (_label, patch: Partial<ItemAttrsFormValues>) => {
    const base = itemToAttrsFormValues(activeItem);

    expect(isSameItemAttrsValues(base, { ...base, ...patch })).toBe(false);
  });
});

describe('toItemUpdate — 없는 값을 지어내지 않는다', () => {
  it('응답에 선택 항목이 없어도 폼이 서지 않는 값을 만들지 않는다', () => {
    const sparse = {
      itemId: 2001,
      itemCode: 'SYN-ITEM-09',
      itemName: '합성 품목 I',
      itemTypeCode: 'SYN-TYPE-C',
      erpSpec: null,
      erpItemGroupCode: null,
      productionWarehouses: [],
      baseUomId: 7001,
      lotControlled: true,
      serialControlTypeCode: 'NONE',
      inspectionRequired: false,
      fifoPolicyCode: 'FIFO',
      negativeStockAllowed: false,
      isActive: true,
    } satisfies Item;

    const values = itemToAttrsFormValues(sparse);

    expect(values.shelfLifeManaged).toBe(false);
    expect(values.openedShelfLifeHours).toBe('');
    expect(toItemUpdate(values, sparse).shelfLifeDays).toBeNull();
  });
});

describe('US5-1 패키징 기본값 두 칸', () => {
  const packed: Item = { ...activeItem, defaultPackageUomId: 7003, defaultPackageCount: 10 };

  it('US5-1 계약 값을 폼으로 옮기고 숫자로 되돌려 싣는다', () => {
    const values = itemToAttrsFormValues(packed);

    expect(values.defaultPackageUomId).toBe('7003');
    expect(values.defaultPackageCount).toBe('10');
    expect(toItemUpdate(values, packed)).toMatchObject({
      defaultPackageUomId: 7003,
      defaultPackageCount: 10,
    });
  });

  it('US5-1 둘 다 비우면 널을 명시해 지운다', () => {
    const values = {
      ...itemToAttrsFormValues(packed),
      defaultPackageUomId: '',
      defaultPackageCount: ' ',
    };
    const body = toItemUpdate(values, packed);

    expect(body.defaultPackageUomId).toBeNull();
    expect(body.defaultPackageCount).toBeNull();
  });
});

describe('박스마다 번호 매기기', () => {
  const material: Item = { ...activeItem, itemTypeCode: 'RAW_MATERIAL', boxNumbered: true };

  it('원자재는 값을 폼으로 옮기고 저장할 때 싣는다', () => {
    const values = itemToAttrsFormValues(material);

    expect(values.boxNumbered).toBe(true);
    expect(toItemUpdate(values, material).boxNumbered).toBe(true);
    expect(toItemUpdate({ ...values, boxNumbered: false }, material).boxNumbered).toBe(false);
    expect(isSameItemAttrsValues(values, { ...values, boxNumbered: false })).toBe(false);
  });

  it('입고로 들어오는 반제품도 저장할 때 싣는다', () => {
    const semiFinished: Item = { ...activeItem, itemTypeCode: 'SEMI_FINISHED' };
    const values = { ...itemToAttrsFormValues(semiFinished), boxNumbered: true };

    expect(toItemUpdate(values, semiFinished).boxNumbered).toBe(true);
  });

  it('완제품은 저장할 때 싣지 않는다', () => {
    const body = toItemUpdate(itemToAttrsFormValues(activeItem), activeItem);

    expect(Object.keys(body)).not.toContain('boxNumbered');
  });
});

describe('대차 적재 수량', () => {
  const carted: Item = { ...activeItem, cartLoadQty: 24 };

  it('값을 폼으로 옮기고, 비우면 널로 보낸다', () => {
    const values = itemToAttrsFormValues(carted);

    expect(values.cartLoadQty).toBe('24');
    expect(toItemUpdate(values, carted).cartLoadQty).toBe(24);
    expect(toItemUpdate({ ...values, cartLoadQty: ' ' }, carted).cartLoadQty).toBeNull();
    expect(isSameItemAttrsValues(values, { ...values, cartLoadQty: '30' })).toBe(false);
  });

  it('서버가 칸을 내려주지 않으면 저장 본문에 싣지 않는다', () => {
    expect(toItemUpdate(itemToAttrsFormValues(activeItem), activeItem)).not.toHaveProperty(
      'cartLoadQty',
    );
  });
});
