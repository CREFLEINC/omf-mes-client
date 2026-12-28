import { describe, expect, it } from 'vitest';

import {
  EMPTY_ITEM_FILTERS,
  ITEM_KEY,
  hasAnyFilter,
  readItemFilters,
  readPage,
  readSelectedId,
  toItemListQuery,
  toSearchParams,
  UNASSIGNED_WAREHOUSE,
} from './filters';
import { DEFAULT_TAB_ID, TAB_KEY, resolveTab } from './tabs';
import type { ItemFilters } from './types';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

describe('readItemFilters', () => {
  it('빈 주소는 빈 조건이다', () => {
    expect(readItemFilters(params(''))).toEqual(EMPTY_ITEM_FILTERS);
  });

  it('검색어와 미사용 포함을 읽는다', () => {
    expect(readItemFilters(params('q=SYN&inactive=1'))).toEqual({
      q: 'SYN',
      itemType: '',
      includeInactive: true,
      iqc: '',
      productionWarehouse: '',
    });
  });

  it('IQC 대상을 iqc 키에서 읽는다', () => {
    expect(readItemFilters(params('iqc=y')).iqc).toBe('Y');
    expect(readItemFilters(params('iqc=n')).iqc).toBe('N');
    expect(readItemFilters(params('iqc=x')).iqc).toBe('');
  });

  it('품목유형이 없거나 all 이면 전체다', () => {
    expect(readItemFilters(params('')).itemType).toBe('');
    expect(readItemFilters(params('type=all')).itemType).toBe('');
  });

  it('품목 유형을 type 키에서 읽는다', () => {
    expect(readItemFilters(params('type=FINISHED')).itemType).toBe('FINISHED');
  });

  it('미사용 포함은 1 이외의 값을 꺼진 것으로 본다', () => {
    expect(readItemFilters(params('inactive=true')).includeInactive).toBe(false);
    expect(readItemFilters(params('inactive=0')).includeInactive).toBe(false);
    expect(readItemFilters(params('inactive=')).includeInactive).toBe(false);
  });
});

describe('readPage', () => {
  it('없으면 첫 쪽이다', () => {
    expect(readPage(params(''))).toBe(1);
  });

  it('쪽 번호를 읽는다', () => {
    expect(readPage(params('page=3'))).toBe(3);
  });

  it('이상한 값은 첫 쪽으로 본다 — 주소는 손으로 고쳐지는 자리다', () => {
    expect(readPage(params('page=0'))).toBe(1);
    expect(readPage(params('page=-2'))).toBe(1);
    expect(readPage(params('page=abc'))).toBe(1);
    expect(readPage(params('page=1.5'))).toBe(1);
  });
});

describe('readSelectedId', () => {
  it('고른 품목 번호를 읽는다', () => {
    expect(readSelectedId(params('item=1001'), ITEM_KEY)).toBe(1001);
  });

  it('어떤 자원도 가리키지 않는 값은 고르지 않은 것으로 본다', () => {
    expect(readSelectedId(params('item=0'), ITEM_KEY)).toBeNull();
    expect(readSelectedId(params('item=-1'), ITEM_KEY)).toBeNull();
    expect(readSelectedId(params('item=abc'), ITEM_KEY)).toBeNull();
    expect(readSelectedId(params('item=1.5'), ITEM_KEY)).toBeNull();
    expect(readSelectedId(params(''), ITEM_KEY)).toBeNull();
  });
});

describe('toSearchParams', () => {
  it('빈 조건은 키 자체를 두지 않는다', () => {
    expect(toSearchParams(DEFAULT_TAB_ID, EMPTY_ITEM_FILTERS, 1).toString()).toBe('');
  });

  it('걸린 조건만 주소에 남는다', () => {
    expect(
      toSearchParams(
        DEFAULT_TAB_ID,
        { q: 'SYN', itemType: '', includeInactive: true, iqc: '', productionWarehouse: '' },
        3,
      ).toString(),
    ).toBe('q=SYN&inactive=1&page=3');
  });

  it('IQC 대상은 걸렸을 때만 소문자로 쓴다', () => {
    expect(toSearchParams(DEFAULT_TAB_ID, { ...EMPTY_ITEM_FILTERS, iqc: 'N' }, 1).toString()).toBe(
      'iqc=n',
    );
  });

  it('처음 품목유형(원자재)은 주소에 쓰지 않는다', () => {
    expect(toSearchParams(DEFAULT_TAB_ID, EMPTY_ITEM_FILTERS, 1).toString()).toBe('');
  });

  it('고른 품목을 담지 않는다', () => {
    expect(
      toSearchParams(
        DEFAULT_TAB_ID,
        { q: 'SYN', itemType: '', includeInactive: false, iqc: '', productionWarehouse: '' },
        2,
      ).has(ITEM_KEY),
    ).toBe(false);
  });

  it('기본 탭은 주소에 쓰지 않는다', () => {
    const written = toSearchParams(DEFAULT_TAB_ID, EMPTY_ITEM_FILTERS, 1);

    expect(written.has(TAB_KEY)).toBe(false);
  });

  it('기본이 아닌 탭은 조건이 바뀌어도 남는다', () => {
    expect(
      toSearchParams(
        'res',
        { q: 'SYN', itemType: '', includeInactive: false, iqc: '', productionWarehouse: '' },
        1,
      ).get(TAB_KEY),
    ).toBe('res');
  });
});

describe('주소 왕복 (M13)', () => {
  const cases: { filters: ItemFilters; page: number }[] = [
    { filters: EMPTY_ITEM_FILTERS, page: 1 },
    {
      filters: {
        q: 'SYN-ITEM',
        itemType: '',
        includeInactive: false,
        iqc: '',
        productionWarehouse: '',
      },
      page: 1,
    },
    {
      filters: { q: '', itemType: '', includeInactive: true, iqc: '', productionWarehouse: '' },
      page: 4,
    },
    {
      filters: {
        q: '합성 품목',
        itemType: '',
        includeInactive: true,
        iqc: '',
        productionWarehouse: '',
      },
      page: 12,
    },
    { filters: { ...EMPTY_ITEM_FILTERS, productionWarehouse: UNASSIGNED_WAREHOUSE }, page: 1 },
    { filters: { ...EMPTY_ITEM_FILTERS, productionWarehouse: '61' }, page: 2 },
  ];

  it.each(cases)('$filters / $page 쪽이 왕복해도 같다', ({ filters, page }) => {
    const written = toSearchParams(DEFAULT_TAB_ID, filters, page);

    expect(readItemFilters(written)).toEqual(filters);
    expect(readPage(written)).toBe(page);
    expect(resolveTab(written.get(TAB_KEY)).id).toBe(DEFAULT_TAB_ID);
  });

  it.each(['uom', 'res'] as const)('탭 %s 가 왕복해도 같다', (tab) => {
    const written = toSearchParams(tab, EMPTY_ITEM_FILTERS, 1);

    expect(resolveTab(written.get(TAB_KEY)).id).toBe(tab);
  });
});

describe('toItemListQuery', () => {
  it('빈 조건·꺼진 확인칸·첫 쪽은 싣지 않는다', () => {
    expect(
      toItemListQuery(
        { q: '', itemType: '', includeInactive: false, iqc: '', productionWarehouse: '' },
        1,
      ),
    ).toEqual({});
  });

  it('IQC 대상은 inspectionRequired 로 싣는다', () => {
    expect(toItemListQuery({ ...EMPTY_ITEM_FILTERS, iqc: 'Y' }, 1)).toEqual({
      inspectionRequired: true,
    });
    expect(toItemListQuery({ ...EMPTY_ITEM_FILTERS, iqc: 'N' }, 1)).toMatchObject({
      inspectionRequired: false,
    });
  });

  it('생산 창고는 고른 창고와 미지정을 서로 다른 조건으로 싣는다', () => {
    expect(toItemListQuery({ ...EMPTY_ITEM_FILTERS, productionWarehouse: '61' }, 1)).toEqual({
      productionWarehouseId: 61,
    });
    expect(
      toItemListQuery({ ...EMPTY_ITEM_FILTERS, productionWarehouse: UNASSIGNED_WAREHOUSE }, 1),
    ).toEqual({ productionWarehouseUnassigned: true });
  });

  it('처음 조건은 품목유형을 싣지 않는다(전체)', () => {
    expect(toItemListQuery(EMPTY_ITEM_FILTERS, 1)).toEqual({});
  });

  it('걸린 조건만 싣는다', () => {
    expect(
      toItemListQuery(
        { q: 'SYN', itemType: '', includeInactive: true, iqc: '', productionWarehouse: '' },
        2,
      ),
    ).toEqual({
      q: 'SYN',
      includeInactive: true,
      page: 2,
    });
  });

  it('품목 유형은 걸렸을 때만 itemTypeCode 로 싣는다', () => {
    expect(
      toItemListQuery(
        { q: '', itemType: 'FINISHED', includeInactive: false, iqc: '', productionWarehouse: '' },
        1,
      ),
    ).toEqual({
      itemTypeCode: ['FINISHED'],
    });
    expect(
      toItemListQuery(
        { q: '', itemType: '', includeInactive: false, iqc: '', productionWarehouse: '' },
        1,
      ),
    ).not.toHaveProperty('itemTypeCode');
  });

  it('화면에 없는 Routing 보유 조건을 싣지 않는다', () => {
    const query = toItemListQuery(
      { q: 'SYN', itemType: '', includeInactive: true, iqc: '', productionWarehouse: '' },
      2,
    );

    expect(query).not.toHaveProperty('hasRouting');
  });
});

describe('hasAnyFilter', () => {
  it('조건이 하나라도 걸리면 참이다', () => {
    expect(hasAnyFilter(EMPTY_ITEM_FILTERS)).toBe(false);
    expect(
      hasAnyFilter({
        q: 'SYN',
        itemType: '',
        includeInactive: false,
        iqc: '',
        productionWarehouse: '',
      }),
    ).toBe(true);
    expect(
      hasAnyFilter({
        q: '',
        itemType: '',
        includeInactive: true,
        iqc: '',
        productionWarehouse: '',
      }),
    ).toBe(true);
  });
});
