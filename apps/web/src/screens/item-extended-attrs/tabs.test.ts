import { describe, expect, it } from 'vitest';

import { DEFAULT_TAB_ID, ITEM_DETAIL_TABS, ITEM_EXTENDED_ATTRS_TABS, resolveTab } from './tabs';

describe('탭 정의', () => {
  it('품목 세부 탭에는 BOM을 섞지 않는다', () => {
    expect(ITEM_DETAIL_TABS.map((tab) => tab.id)).toEqual(['attrs', 'uom', 'res']);
  });

  it('지금 만든 탭만 들어 있다', () => {
    expect(ITEM_EXTENDED_ATTRS_TABS.map((tab) => tab.id)).toEqual(['attrs', 'uom', 'res']);
  });

  it('탭마다 라벨이 있다', () => {
    for (const tab of ITEM_EXTENDED_ATTRS_TABS) {
      expect(tab.label).not.toBe('');
    }
  });

  it('기본 탭은 첫 탭이다', () => {
    expect(DEFAULT_TAB_ID).toBe(ITEM_EXTENDED_ATTRS_TABS[0].id);
  });
});

describe('resolveTab', () => {
  it('아는 값은 그 탭이다', () => {
    expect(resolveTab('attrs').id).toBe('attrs');
    expect(resolveTab('uom').id).toBe('uom');
    expect(resolveTab('res').id).toBe('res');
  });

  it('모르는 값·빈 값은 첫 탭으로 떨어진다', () => {
    expect(resolveTab('bogus').id).toBe(DEFAULT_TAB_ID);
    expect(resolveTab('').id).toBe(DEFAULT_TAB_ID);
    expect(resolveTab(null).id).toBe(DEFAULT_TAB_ID);
  });

  it('대소문자를 느슨하게 해석하지 않는다', () => {
    expect(resolveTab('ATTRS').id).toBe(DEFAULT_TAB_ID);
  });
});

describe('탭 순서', () => {
  it('옛 부속 정보 탭 주소는 첫 탭으로 떨어진다', () => {
    expect(resolveTab('sub').id).toBe(DEFAULT_TAB_ID);
  });
});
