import { describe, expect, it } from 'vitest';

import {
  componentRowName,
  extensionLabels,
  processText,
  requiredQtyText,
  scrapRateText,
} from './bom-component-format';
import { bomComponentFixtures } from './fixtures';

describe('scrapRateText', () => {
  it('비율을 그대로 낸다', () => {
    expect(scrapRateText(0.05)).toBe('0.05');
  });

  it('0과 1을 그대로 낸다', () => {
    expect(scrapRateText(0)).toBe('0');
    expect(scrapRateText(1)).toBe('1');
  });

  it('퍼센트 기호를 붙이지 않는다', () => {
    expect(scrapRateText(0.05)).not.toContain('%');
  });

  it('아주 작은 비율을 지수 표기로 내지 않는다', () => {
    expect(scrapRateText(1e-8)).toBe('0.00000001');
  });
});

describe('requiredQtyText', () => {
  it('수량과 단위를 한 칸에 담는다', () => {
    expect(requiredQtyText(2, 'SYN-UOM-01 · 합성 단위 A')).toBe('2 SYN-UOM-01 · 합성 단위 A');
  });

  it('수량의 자릿수를 손대지 않는다', () => {
    expect(requiredQtyText(2.5, '단위')).toBe('2.5 단위');
    expect(requiredQtyText(1e-8, '단위')).toBe('0.00000001 단위');
  });
});

describe('processText', () => {
  it('등록 공정과 실사용 공정을 나란히 담는다', () => {
    expect(processText('Rev 2 · 1. 합성 공정 A', 'SYN-PROC-01 · 합성 공정 가')).toBe(
      'Rev 2 · 1. 합성 공정 A · SYN-PROC-01 · 합성 공정 가',
    );
  });
});

describe('extensionLabels', () => {
  it('켜진 것만 낸다', () => {
    expect(extensionLabels(bomComponentFixtures[0]!)).toEqual(['LOT 추적', '백플러시']);
  });

  it('둘 다 꺼져 있으면 빈 목록이다', () => {
    expect(extensionLabels(bomComponentFixtures[1]!)).toEqual([]);
  });

  it('하나만 켜져 있으면 그것만 낸다', () => {
    expect(extensionLabels(bomComponentFixtures[2]!)).toEqual(['백플러시']);
  });
});

describe('componentRowName', () => {
  it('순서와 이름을 함께 담는다', () => {
    expect(componentRowName(2, 'SYN-ITEM-02 · 합성 품목 B')).toBe('2. SYN-ITEM-02 · 합성 품목 B');
  });

  it('이름이 같아도 순서로 갈린다', () => {
    expect(componentRowName(1, '알 수 없음')).not.toBe(componentRowName(2, '알 수 없음'));
  });
});
