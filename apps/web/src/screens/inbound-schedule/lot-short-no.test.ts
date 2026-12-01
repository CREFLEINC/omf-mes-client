import { describe, expect, it } from 'vitest';

import { shortLotNos } from './lot-short-no';

describe('shortLotNos — 한 라인의 LOT 끝 번호', () => {
  it('일련번호만으로 갈리면 일련번호만 적는다', () => {
    const shorts = shortLotNos([
      'SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0001',
      'SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0002',
    ]);

    expect(shorts.get('SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0001')).toBe('0001');
    expect(shorts.get('SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0002')).toBe('0002');
  });

  it('일련번호가 겹치면 모든 줄에 날짜를 앞에 붙인다', () => {
    const shorts = shortLotNos([
      'SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0001',
      'SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0002',
      'SAMPLE-ITEM|5000|261130|SAMPLE-SUP|0001',
    ]);

    expect([...shorts.values()]).toEqual(['261128|0001', '261128|0002', '261130|0001']);
  });

  it('형식이 다른 번호가 하나라도 끼면 아무것도 줄이지 않는다', () => {
    expect(shortLotNos(['SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0001', 'SAMPLE|LOT|0002']).size).toBe(
      0,
    );
  });

  it('날짜를 붙여도 겹치면 줄이지 않는다', () => {
    expect(
      shortLotNos([
        'SAMPLE-ITEM|5000|261128|SAMPLE-SUP|0001',
        'SAMPLE-ITEM|3000|261128|SAMPLE-SUP|0001',
      ]).size,
    ).toBe(0);
  });

  it('날짜 · 일련번호 칸 모양이 아니면 줄이지 않는다', () => {
    expect(shortLotNos(['SAMPLE-ITEM|5000|2611|SAMPLE-SUP|0001']).size).toBe(0);
    expect(shortLotNos(['SAMPLE-ITEM|5000|261128|SAMPLE-SUP|01']).size).toBe(0);
    expect(shortLotNos([]).size).toBe(0);
  });
});
