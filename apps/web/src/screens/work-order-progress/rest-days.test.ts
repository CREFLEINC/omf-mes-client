import { describe, expect, it } from 'vitest';

import {
  type PlanningDay,
  planningDayKey,
} from '../production-order/process/planning-working-days';
import { toLinePlants, toRestDayTargets, toTimelineRestDays } from './rest-days';

const DAYS = ['2026-08-01', '2026-08-02', '2026-08-03'];
const PLANT_OF_LINE = new Map([
  ['7', 3],
  ['8', 3],
]);

const day = (date: string, statusCode: PlanningDay['statusCode']): PlanningDay =>
  ({ date, statusCode, sourceCode: 'PLANT_CALENDAR' }) as PlanningDay;

const resolved = (
  entries: [plantId: number, lineId: number | null, date: string, PlanningDay['statusCode']][],
) =>
  new Map(
    entries.map(([plantId, lineId, date, statusCode]) => [
      planningDayKey(plantId, lineId, date),
      day(date, statusCode),
    ]),
  );

describe('toLinePlants', () => {
  it('줄에 나온 생산라인을 겹치지 않게 모으고, 공장을 모르는 라인과 라인 없는 줄은 뺀다', () => {
    const rows = ['7', '8', '7', '99', null].map((productionLineIdText) => ({
      productionLineIdText,
    }));

    expect(toLinePlants(rows, PLANT_OF_LINE)).toEqual([
      { lineIdText: '7', plantId: 3 },
      { lineIdText: '8', plantId: 3 },
    ]);
  });
});

describe('toRestDayTargets', () => {
  it('공장 하나와 라인마다 조회 기간 전체를 묻는다', () => {
    const targets = toRestDayTargets(
      toLinePlants([{ productionLineIdText: '7' }], PLANT_OF_LINE),
      DAYS,
    );

    expect(targets).toEqual([
      { plantId: 3, from: '2026-08-01', to: '2026-08-03' },
      { plantId: 3, productionLineId: 7, from: '2026-08-01', to: '2026-08-03' },
    ]);
  });

  it('라인이 없으면 묻지 않는다', () => {
    expect(toRestDayTargets([], DAYS)).toEqual([]);
  });
});

describe('toTimelineRestDays', () => {
  const linePlants = toLinePlants(
    [{ productionLineIdText: '7' }, { productionLineIdText: '8' }],
    PLANT_OF_LINE,
  );

  it('머리 줄은 공장 휴일을, 줄은 그 라인의 휴일을 따른다', () => {
    const rest = toTimelineRestDays(
      linePlants,
      DAYS,
      resolved([
        [3, null, '2026-08-01', 'WORKING'],
        [3, null, '2026-08-02', 'HOLIDAY'],
        [3, null, '2026-08-03', 'WORKING'],
        [3, 7, '2026-08-02', 'HOLIDAY'],
        [3, 8, '2026-08-02', 'WORKING'],
        [3, 8, '2026-08-03', 'HOLIDAY'],
      ]),
    );

    expect([...rest.headerDays]).toEqual(['2026-08-02']);
    expect([...(rest.lineDays.get('7') ?? [])]).toEqual(['2026-08-02']);
    expect([...(rest.lineDays.get('8') ?? [])]).toEqual(['2026-08-03']);
  });

  it('캘린더가 정해지지 않은 날은 일요일만 휴일로 본다', () => {
    const rest = toTimelineRestDays(
      linePlants,
      DAYS,
      resolved([
        [3, null, '2026-08-01', 'UNDETERMINED'],
        [3, null, '2026-08-02', 'UNDETERMINED'],
      ]),
    );

    expect([...rest.headerDays]).toEqual(['2026-08-02']);
  });
});
