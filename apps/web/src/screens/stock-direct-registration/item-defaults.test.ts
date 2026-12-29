import { describe, expect, it } from 'vitest';

import type { ItemBrief } from './batch-queries';
import { newRow } from './batch-rows';
import {
  EMPTY_DEFAULTS_DRAFT,
  clearPackageFilledWithout,
  defaultsIssues,
  defaultsPatchOf,
  missingDefaultItems,
} from './item-defaults';

const item = (values: Partial<ItemBrief> = {}): ItemBrief => ({
  itemId: 1,
  itemCode: 'RM-1',
  itemName: '원자재',
  itemTypeCode: 'RAW_MATERIAL',
  baseUomId: 10,
  defaultLotStorageUomId: null,
  defaultPackageUomId: null,
  defaultPackageCount: null,
  defaultLotSize: null,
  boxNumbered: false,
  ...values,
});

const full = item({
  itemId: 2,
  itemCode: 'RM-2',
  defaultLotStorageUomId: 10,
  defaultLotSize: 1000,
  defaultPackageUomId: 20,
  defaultPackageCount: 40,
});

const uomIdOf = (code: string): number | null => (code.trim().toUpperCase() === 'BAG' ? 20 : null);

const draft = (values: Partial<typeof EMPTY_DEFAULTS_DRAFT>) => ({
  ...EMPTY_DEFAULTS_DRAFT,
  ...values,
});

describe('missingDefaultItems', () => {
  it('자재 LOT 로 들어가는 품목 중 LOT 크기나 포장 기준이 빈 품목을 한 번씩 고른다', () => {
    const lacking = item();
    const packageOnly = item({
      itemId: 3,
      itemCode: 'RM-3',
      defaultPackageUomId: 20,
      defaultPackageCount: 4,
    });
    const finished = item({ itemId: 4, itemCode: 'FG-4', itemTypeCode: 'FINISHED' });
    const byCode = new Map(
      [lacking, packageOnly, finished, full].map((each) => [each.itemCode, each]),
    );
    const rows = [
      newRow({ itemCode: 'RM-1' }),
      newRow({ itemCode: 'RM-1' }),
      newRow({ itemCode: 'RM-2' }),
      newRow({ itemCode: 'RM-3' }),
      newRow({ itemCode: 'FG-4' }),
      newRow({ itemCode: 'NOPE' }),
    ];
    expect(
      missingDefaultItems(rows, (code) => byCode.get(code)).map((each) => each.itemCode),
    ).toEqual(['RM-1', 'RM-3']);
  });

  it('반제품은 자재 LOT 를 고른 줄만 고른다', () => {
    const semi = item({ itemTypeCode: 'SEMI_FINISHED' });
    expect(missingDefaultItems([newRow({ itemCode: 'RM-1' })], () => semi)).toEqual([]);
    expect(
      missingDefaultItems([newRow({ itemCode: 'RM-1', lotTypeCode: '자재' })], () => semi),
    ).toEqual([semi]);
  });
});

describe('defaultsIssues', () => {
  it('LOT 크기는 0보다 큰 수여야 한다', () => {
    expect(defaultsIssues(item(), draft({ lotSize: '0' }), uomIdOf)).toEqual({
      lotSize: 'LOT_SIZE',
    });
    expect(defaultsIssues(item(), draft({ lotSize: '1,000' }), uomIdOf)).toEqual({});
  });

  it('포장 단위와 포장 수는 함께 넣고, 포장 수는 1 이상 정수다', () => {
    expect(defaultsIssues(item(), draft({ packageUomCode: 'BAG' }), uomIdOf)).toEqual({
      packageCount: 'PAIR',
    });
    expect(defaultsIssues(item(), draft({ packageCount: '4' }), uomIdOf)).toEqual({
      packageUomCode: 'PAIR',
    });
    expect(
      defaultsIssues(item(), draft({ packageUomCode: 'BAG', packageCount: '1.5' }), uomIdOf),
    ).toEqual({
      packageCount: 'COUNT',
    });
  });

  it('포장 단위는 등록된 단위 코드여야 하고, 대소문자는 가리지 않는다', () => {
    expect(
      defaultsIssues(item(), draft({ packageUomCode: 'XX', packageCount: '4' }), uomIdOf),
    ).toEqual({
      packageUomCode: 'UOM',
    });
    expect(
      defaultsPatchOf(item(), draft({ packageUomCode: 'bag', packageCount: '4' }), uomIdOf),
    ).toEqual({
      itemId: 1,
      defaultPackageUomId: 20,
      defaultPackageCount: 4,
    });
  });

  it('LOT 크기를 포장 수로 나누면 소수 첫째 자리까지 떨어져야 한다', () => {
    expect(
      defaultsIssues(
        item(),
        draft({ lotSize: '1000', packageUomCode: 'BAG', packageCount: '3' }),
        uomIdOf,
      ),
    ).toEqual({ packageCount: 'INDIVISIBLE' });
    expect(
      defaultsIssues(
        item(),
        draft({ lotSize: '25', packageUomCode: 'BAG', packageCount: '50' }),
        uomIdOf,
      ),
    ).toEqual({});
    const sized = item({ defaultLotStorageUomId: 10, defaultLotSize: 1000 });
    expect(
      defaultsIssues(sized, draft({ packageUomCode: 'BAG', packageCount: '3' }), uomIdOf),
    ).toEqual({
      packageCount: 'INDIVISIBLE',
    });
  });
});

describe('defaultsPatchOf', () => {
  it('빈 기준만 채우고, LOT 보관 단위가 없으면 기본 단위로 둔다', () => {
    expect(
      defaultsPatchOf(
        item(),
        draft({ lotSize: '1,000', packageUomCode: 'BAG', packageCount: '40' }),
        uomIdOf,
      ),
    ).toEqual({
      itemId: 1,
      defaultLotStorageUomId: 10,
      defaultProductionLotSize: 1000,
      defaultPackageUomId: 20,
      defaultPackageCount: 40,
    });
    const sized = item({ defaultLotStorageUomId: 11, defaultLotSize: 500 });
    expect(
      defaultsPatchOf(sized, draft({ packageUomCode: 'BAG', packageCount: '5' }), uomIdOf),
    ).toEqual({
      itemId: 1,
      defaultPackageUomId: 20,
      defaultPackageCount: 5,
    });
  });

  it('아무것도 넣지 않았거나 틀린 값이 있으면 저장하지 않는다', () => {
    expect(defaultsPatchOf(item(), EMPTY_DEFAULTS_DRAFT, uomIdOf)).toBeNull();
    expect(
      defaultsPatchOf(item(), draft({ lotSize: '1000', packageUomCode: 'BAG' }), uomIdOf),
    ).toBeNull();
  });
});

describe('clearPackageFilledWithout', () => {
  it('LOT 크기 없이 기본 포장으로 채웠던 칸만 비운다', () => {
    const before = item({ defaultPackageUomId: 20, defaultPackageCount: 4 });
    const filled = newRow({ itemCode: 'RM-1', packageUomCode: 'BAG', packageCount: '4' });
    expect(clearPackageFilledWithout(filled, before, 'BAG')).toMatchObject({
      packageUomCode: '',
      packageCount: '',
    });
    const typed = newRow({ itemCode: 'RM-1', packageUomCode: 'BAG', packageCount: '8' });
    expect(clearPackageFilledWithout(typed, before, 'BAG')).toBe(typed);
    expect(clearPackageFilledWithout(filled, full, 'BAG')).toBe(filled);
  });
});
