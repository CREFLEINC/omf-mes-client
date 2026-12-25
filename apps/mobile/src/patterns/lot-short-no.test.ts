import { describe, expect, it } from 'vitest';

import { labelLotNoOf, listLotNos, lotLabelOf, lotTail, shortLotNos } from './lot-short-no';

describe('shortLotNos', () => {
  it('일련번호가 모두 다르면 일련번호만', () => {
    const map = shortLotNos(['SYN-CAP|1000|261111|SYN01|0001', 'SYN-CAP|1000|261111|SYN01|0002']);

    expect([...map.values()]).toEqual(['0001', '0002']);
  });

  it('일련번호가 겹치면 날짜를 앞에 붙인다', () => {
    expect([
      ...shortLotNos(['SYN-CAP|1000|261110|SYN01|0001', 'SYN-CAP|1000|261111|SYN01|0001']).values(),
    ]).toEqual(['261110|0001', '261111|0001']);
  });

  it('수량만 다르고 일련번호가 겹치면 수량을 앞에 붙인다', () => {
    expect([
      ...shortLotNos([
        'SYN-CAP|20000|261109|SYN01|0001',
        'SYN-CAP|30000|261109|SYN01|0001',
      ]).values(),
    ]).toEqual(['20000-0001', '30000-0001']);
  });

  it('수량만으로도 날짜만으로도 가르지 못하면 둘 다 붙인다', () => {
    expect([
      ...shortLotNos([
        'SYN-CAP|1000|261110|SYN01|0001',
        'SYN-CAP|200|261110|SYN01|0001',
        'SYN-CAP|1000|261111|SYN01|0001',
      ]).values(),
    ]).toEqual(['1000-261110|0001', '200-261110|0001', '1000-261111|0001']);
  });

  it('형식이 아닌 번호가 끼면 모두 번호 전체', () => {
    const map = shortLotNos(['SYN-CAP|1000|261111|SYN01|0001', 'LEGACY-0001']);

    expect([...map.values()]).toEqual(['SYN-CAP|1000|261111|SYN01|0001', 'LEGACY-0001']);
  });
});

describe('lotTail', () => {
  it('분할 LOT 은 원래 LOT 의 끝 여섯 자와 분할 번호를 함께 보인다', () => {
    expect(lotTail('M00000320261216000014VWYX9ATPR983H-S3')).toBe('PR983H-S3');
    expect(lotTail('M00000320261216000015K8VKB9KJTXLRY-S1')).toBe('JTXLRY-S1');
  });

  it('공급사 라벨 꼴은 일련번호를, 분할이면 분할 번호까지 보인다', () => {
    expect(lotTail('SYN-CAP|1000|261111|SYN01|0001')).toBe('0001');
    expect(lotTail('SYN-CAP|1000|261111|SYN01|0001-S2')).toBe('0001-S2');
  });
});

describe('lotLabelOf', () => {
  it('줄인 번호가 있으면 그것을, 공급사 라벨 꼴이 아니면 끝 번호를 보인다', () => {
    const pipe = 'SYN-CAP|1000|261111|SYN01|0001';
    const made = 'M00000320261216000014VWYX9ATPR983H-S3';

    expect(lotLabelOf(pipe, shortLotNos([pipe]))).toBe('0001');
    expect(lotLabelOf(made, shortLotNos([made]))).toBe('PR983H-S3');
  });
});

describe('listLotNos', () => {
  const LABELED = 'M00000120261216000105SYN0000000001';

  it('라벨에 찍힌 짧은 번호를 쓰고, 나눈 LOT 의 꼬리를 남긴다', () => {
    expect(labelLotNoOf(LABELED)).toBe('1216-105');
    expect(labelLotNoOf(`${LABELED}-S1`)).toBe('1216-105-S1');
    expect(labelLotNoOf('SYN-CAP|1000|261111|SYN01|0001')).toBeNull();
  });

  it('형식이 섞여도 저마다 짧은 번호를 쓴다', () => {
    const supplier = 'SYN-CAP|1000|261111|SYN01|0001';

    expect([...listLotNos([LABELED, supplier, 'LEGACY-1']).values()]).toEqual([
      '1216-105',
      supplier,
      'LEGACY-1',
    ]);
    expect([...listLotNos([LABELED, supplier]).values()]).toEqual(['1216-105', '0001']);
  });

  it('짧은 번호가 겹치면 번호 전체를 쓴다', () => {
    const other = 'M00000220261216000105SYN0000000002';

    expect([...listLotNos([LABELED, other]).values()]).toEqual([LABELED, other]);
  });

  it('같은 LOT 이 여러 위치에 있어도 짧은 번호를 쓴다', () => {
    expect(listLotNos([LABELED, LABELED]).get(LABELED)).toBe('1216-105');
  });
});
