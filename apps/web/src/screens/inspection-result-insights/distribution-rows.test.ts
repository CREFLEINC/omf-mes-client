import { describe, expect, it } from 'vitest';

import { toDistributionRows } from './distribution-rows';
import { axisMax, toTrendDays } from './trend-panels';

describe('불량 분포 목록 줄', () => {
  it('불량코드로 묶으면 대분류 합계 줄 없이 상세 줄만 남기고, 수량 많은 순으로 비중을 다시 센다', () => {
    const rows = toDistributionRows(
      [
        { defectCodeId: 1, label: '외관', recordCount: 3, defectQty: 8 },
        {
          defectCodeId: 11,
          parentDefectCodeId: 1,
          label: '스크래치',
          recordCount: 1,
          defectQty: 2,
        },
        { defectCodeId: 12, parentDefectCodeId: 1, label: '찍힘', recordCount: 2, defectQty: 6 },
      ],
      'defectCode',
    );

    expect(rows.map((row) => [row.group, row.name, row.recordCount, row.defectQty])).toEqual([
      ['외관', '찍힘', 2, 6],
      ['외관', '스크래치', 1, 2],
    ]);
    expect(rows.map((row) => row.share)).toEqual([75, 25]);
  });

  it('대분류에 곧바로 달린 기록은 합계에서 상세를 뺀 만큼 한 줄로 남긴다', () => {
    const rows = toDistributionRows(
      [
        { defectCodeId: 1, label: '외관', recordCount: 3, defectQty: 10 },
        {
          defectCodeId: 11,
          parentDefectCodeId: 1,
          label: '스크래치',
          recordCount: 1,
          defectQty: 4,
        },
        { defectCodeId: 2, label: '치수', recordCount: 1, defectQty: 2 },
      ],
      'defectCode',
    );

    expect(
      rows.map((row) => [row.key, row.group, row.name, row.recordCount, row.defectQty]),
    ).toEqual([
      ['1', '외관', '', 2, 6],
      ['11', '외관', '스크래치', 1, 4],
      ['2', '치수', '', 1, 2],
    ]);
  });

  it('공정으로 묶으면 「공정 · 불량」 이름을 두 칸으로 나누고, 같은 불량코드도 공정마다 다른 줄이다', () => {
    const rows = toDistributionRows(
      [
        { defectCodeId: 11, label: '사출 · 스크래치', recordCount: 1, defectQty: 3 },
        { defectCodeId: 11, label: '조립 · 스크래치', recordCount: 1, defectQty: 1 },
      ],
      'occurrenceProcess',
    );

    expect(rows.map((row) => [row.key, row.group, row.name])).toEqual([
      ['사출|11', '사출', '스크래치'],
      ['조립|11', '조립', '스크래치'],
    ]);
  });

  it('공정 번호 · 이름이 오면 그것으로 줄을 가르고, 공정 이름에 가운뎃점이 있어도 불량 이름이 어긋나지 않는다', () => {
    const rows = toDistributionRows(
      [
        {
          defectCodeId: 11,
          processId: 501,
          processName: '사출 · 1호',
          label: '사출 · 1호 · 스크래치',
          recordCount: 1,
          defectQty: 3,
        },
        {
          defectCodeId: 11,
          processId: 502,
          processName: '조립',
          label: '조립 · 스크래치',
          recordCount: 1,
          defectQty: 1,
        },
      ],
      'detectionProcess',
    );

    expect(rows.map((row) => [row.key, row.group, row.name, row.processId])).toEqual([
      ['501|11', '사출 · 1호', '스크래치', 501],
      ['502|11', '조립', '스크래치', 502],
    ]);
  });
});

describe('불량률 추이 축', () => {
  const point = (bucket: string, defectRate: number) => ({
    bucket,
    inspectedQty: 10,
    rejectedQty: 1,
    defectRate,
  });

  it('기간의 모든 날을 차례로 두고 검사가 없던 날은 비운다', () => {
    expect(
      toTrendDays([point('2026-08-03', 5), point('2026-08-01', 10)], '2026-08-01', '2026-08-03'),
    ).toEqual([
      { bucket: '2026-08-01', label: '08-01', rate: 10 },
      { bucket: '2026-08-02', label: '08-02', rate: null },
      { bucket: '2026-08-03', label: '08-03', rate: 5 },
    ]);
  });

  it('기간이 62일을 넘으면 검사한 날만 받은 차례대로 둔다', () => {
    expect(
      toTrendDays(
        [point('2026-08-03', 5), point('2026-08-01', 10)],
        '2026-01-01',
        '2026-08-31',
      ).map((day) => day.bucket),
    ).toEqual(['2026-08-03', '2026-08-01']);
  });

  it('세로축 끝은 가장 큰 불량률을 넘는 1 · 2 · 5 · 10 계열 수다', () => {
    const day = (rate: number | null) => ({ bucket: '2026-08-01', label: '08-01', rate });
    expect(axisMax([day(0), day(null)])).toBe(1);
    expect(axisMax([day(2.4)])).toBe(5);
    expect(axisMax([day(10)])).toBe(10);
    expect(axisMax([day(37)])).toBe(50);
  });
});
