import { setLocale } from '@omf-mes/i18n';
import type { DashboardEquipment, DashboardEquipmentItem } from '@omf-mes/api-client';
import { afterEach, describe, expect, it } from 'vitest';

import { elapsedMinutesOf, toEquipmentGroups, toEquipmentView, toStoppedItems } from './equipment';

const AS_OF = '2026-10-16T03:00:00Z';

const item = (overrides: Partial<DashboardEquipmentItem>): DashboardEquipmentItem => ({
  equipmentId: 1,
  equipmentCode: 'EQ-01',
  equipmentName: '시험 설비',
  equipmentTypeCode: 'TYPE-A',
  equipmentTypeName: '100T',
  productionLineId: 10,
  productionLineName: 'B라인',
  statusCode: 'RUNNING',
  statusSince: '2026-10-16T01:00:00Z',
  statusReasonCode: null,
  statusReasonName: null,
  todayTotalQty: 100,
  todayNgQty: 2,
  defectRate: 2,
  standardCycleTimeSec: 30,
  currentWorkOrderNo: 'WO-1',
  currentItemCode: 'ITEM-1',
  currentItemName: '시험 품목',
  ...overrides,
});

const section = (items: DashboardEquipmentItem[]): DashboardEquipment => ({
  asOf: AS_OF,
  statusCounts: { RUNNING: 2, STOPPED: 1, WAITING: 0, CHANGEOVER: 1, IDLE: 0 },
  items,
});

describe('toEquipmentView', () => {
  it('섹션이 오지 않으면 null — 설비 0대와 가른다', () => {
    expect(toEquipmentView(undefined)).toBeNull();
    expect(toEquipmentView(section([]))?.items).toEqual([]);
  });

  it('상태 집계를 규격 순서(가동 · 정지 · 대기 · 교체 · 비가동)로 세우고 합을 낸다', () => {
    const view = toEquipmentView(section([]));

    expect(view?.statusCounts.map((entry) => entry.statusCode)).toEqual([
      'RUNNING',
      'STOPPED',
      'WAITING',
      'CHANGEOVER',
      'IDLE',
    ]);
    expect(view?.totalCount).toBe(4);
  });

  it('경과 시간은 서버 판단 시각까지 잰다', () => {
    const view = toEquipmentView(section([item({ statusSince: '2026-10-16T01:35:00Z' })]));

    expect(view?.items[0]?.elapsedMinutes).toBe(85);
  });
});

describe('elapsedMinutesOf', () => {
  it('시작 시각이 없거나 · 읽을 수 없거나 · 판단 시각보다 뒤면 null', () => {
    expect(elapsedMinutesOf(null, AS_OF)).toBeNull();
    expect(elapsedMinutesOf('어제', AS_OF)).toBeNull();
    expect(elapsedMinutesOf('2026-10-16T04:00:00Z', AS_OF)).toBeNull();
  });
});

describe('toEquipmentGroups', () => {
  const groupsOf = (rows: Partial<DashboardEquipmentItem>[]) =>
    toEquipmentGroups(
      toEquipmentView(section(rows.map((row, index) => item({ equipmentId: index + 1, ...row }))))
        ?.items ?? [],
    ).map((group) => [group.name, group.cells.map((cell) => cell.label)]);

  it('설비 종류로 묶고, 많은 종류부터 번호순으로 놓는다', () => {
    expect(
      groupsOf([
        { equipmentName: '프레스 72호기', equipmentTypeName: '프레스' },
        { equipmentName: '사출기 10호기', equipmentTypeName: '사출기' },
        { equipmentName: '사출기 2호기', equipmentTypeName: '사출기' },
        { equipmentName: '사출기 1호기', equipmentTypeName: '사출기' },
      ]),
    ).toEqual([
      ['사출기', ['1호기', '2호기', '10호기']],
      ['프레스', ['72호기']],
    ]);
  });

  it('앞말이 서로 다르거나 띄어쓰기가 없으면 이름을 줄이지 않는다', () => {
    expect(groupsOf([{ equipmentName: '조립 1' }, { equipmentName: '검사 1' }])).toEqual([
      ['100T', ['검사 1', '조립 1']],
    ]);
    expect(groupsOf([{ equipmentName: '사출기1' }])).toEqual([['100T', ['사출기1']]]);
  });

  it('이름이 비면 코드로, 종류가 없으면 이름 없는 묶음으로 낸다', () => {
    expect(
      groupsOf([{ equipmentName: ' ', equipmentCode: 'EQ-09', equipmentTypeName: null }]),
    ).toEqual([[null, ['EQ-09']]]);
  });
});

describe('toStoppedItems', () => {
  it('가동이 아닌 설비만, 오래 멈춘 것부터 — 경과를 모르면 뒤로', () => {
    const view = toEquipmentView(
      section([
        item({ equipmentId: 1, statusCode: 'RUNNING' }),
        item({ equipmentId: 2, statusCode: 'WAITING', statusSince: '2026-10-16T02:50:00Z' }),
        item({ equipmentId: 3, statusCode: 'IDLE', statusSince: null }),
        item({ equipmentId: 4, statusCode: 'STOPPED', statusSince: '2026-10-16T01:00:00Z' }),
        item({ equipmentId: 5, statusCode: 'CHANGEOVER', statusSince: '2026-10-16T02:00:00Z' }),
      ]),
    );

    expect(toStoppedItems(view?.items ?? []).map((entry) => entry.equipmentId)).toEqual([
      4, 5, 2, 3,
    ]);
  });
});

describe('설비 카드 코드값 이름 — 화면 언어(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));
  const stopped = item({
    statusCode: 'STOPPED',
    statusReasonCode: 'EQUIPMENT_FAILURE',
    statusReasonName: '설비 고장',
  });

  it('한국어 화면은 서버 이름 그대로다', () => {
    expect(toEquipmentView(section([stopped]))?.items[0]?.reasonName).toBe('설비 고장');
  });

  it('베트남어 화면은 코드로 번역표를 찾고, 없으면 서버 이름을 쓴다', () => {
    setLocale('vi');
    expect(toEquipmentView(section([stopped]))?.items[0]?.reasonName).toBe('Hỏng thiết bị');
    const unknown = item({ statusReasonCode: 'NEW_REASON', statusReasonName: '새 사유' });
    expect(toEquipmentView(section([unknown]))?.items[0]?.reasonName).toBe('새 사유');
  });
});
