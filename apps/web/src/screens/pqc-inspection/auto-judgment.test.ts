import { describe, expect, it } from 'vitest';

import {
  ITEM_JUDGMENTS,
  judgeAutomatically,
  lacksLimits,
  standsAutomatically,
} from './auto-judgment';
import { DATA_TYPES } from './measurement-draft';
import type { MeasurementRow } from './measurement-rows';

const rowOf = (over: Partial<MeasurementRow> = {}): MeasurementRow => ({
  key: '1-1',
  inspectionItemSpecId: 1,
  displayNo: 1,
  itemName: '치수',
  itemCode: 'DIM',
  dataTypeCode: DATA_TYPES.numeric,
  automaticJudgment: true,
  sampleNo: 1,
  sampleCount: 1,
  required: true,
  spec: { target: null, lower: 9.9, upper: 10.1, uomId: null },
  measured: null,
  ...over,
});

const measured = (numericValue: number, judgmentCode = ''): MeasurementRow['measured'] => ({
  numericValue,
  textValue: null,
  booleanValue: null,
  judgmentCode,
  measuredAt: '2026-09-01T09:00:00+09:00',
  inspectionEquipmentId: null,
  calibrationExpired: false,
});

describe('standsAutomatically — 셋이 모두 참일 때만 선다', () => {
  it('플래그·수치형·기준이 갖춰지면 선다', () => {
    expect(standsAutomatically(rowOf())).toBe(true);
  });

  it('플래그가 꺼져 있으면 서지 않는다', () => {
    expect(standsAutomatically(rowOf({ automaticJudgment: false }))).toBe(false);
  });

  it('수치형이 아니면 서지 않는다', () => {
    expect(standsAutomatically(rowOf({ dataTypeCode: DATA_TYPES.text }))).toBe(false);
    expect(standsAutomatically(rowOf({ dataTypeCode: DATA_TYPES.boolean }))).toBe(false);
  });

  it('상하한이 둘 다 비면 서지 않는다', () => {
    expect(
      standsAutomatically(rowOf({ spec: { target: 10, lower: null, upper: null, uomId: null } })),
    ).toBe(false);
  });

  it('한쪽만 있어도 선다', () => {
    expect(
      standsAutomatically(rowOf({ spec: { target: null, lower: 9.9, upper: null, uomId: null } })),
    ).toBe(true);
    expect(
      standsAutomatically(rowOf({ spec: { target: null, lower: null, upper: 10.1, uomId: null } })),
    ).toBe(true);
  });
});

describe('lacksLimits — 플래그는 켜졌는데 기준이 없다', () => {
  it('상하한이 둘 다 비면 참이다', () => {
    expect(
      lacksLimits(rowOf({ spec: { target: 10, lower: null, upper: null, uomId: null } })),
    ).toBe(true);
  });

  it('기준이 있으면 거짓이다', () => {
    expect(lacksLimits(rowOf())).toBe(false);
  });

  it('플래그가 꺼져 있으면 거짓이다', () => {
    expect(
      lacksLimits(
        rowOf({
          automaticJudgment: false,
          spec: { target: null, lower: null, upper: null, uomId: null },
        }),
      ),
    ).toBe(false);
  });

  it('수치형이 아니면 거짓이다', () => {
    expect(
      lacksLimits(
        rowOf({
          dataTypeCode: DATA_TYPES.text,
          spec: { target: null, lower: null, upper: null, uomId: null },
        }),
      ),
    ).toBe(false);
  });
});

describe('judgeAutomatically — 채우되 잴 값이 있을 때만', () => {
  it('규격 안이면 합격을 낸다', () => {
    expect(judgeAutomatically(rowOf({ measured: measured(10) }))).toBe(ITEM_JUDGMENTS.accepted);
  });

  it('규격 이탈이면 불합격을 낸다', () => {
    expect(judgeAutomatically(rowOf({ measured: measured(12) }))).toBe(ITEM_JUDGMENTS.rejected);
  });

  it('잴 값이 없으면 아무것도 내지 않는다', () => {
    expect(judgeAutomatically(rowOf())).toBeNull();
  });

  it('자동 판정이 서지 않으면 아무것도 내지 않는다', () => {
    expect(
      judgeAutomatically(rowOf({ automaticJudgment: false, measured: measured(12) })),
    ).toBeNull();
  });

  it('경계값은 규격 안이라 합격이다', () => {
    expect(judgeAutomatically(rowOf({ measured: measured(9.9) }))).toBe(ITEM_JUDGMENTS.accepted);
    expect(judgeAutomatically(rowOf({ measured: measured(10.1) }))).toBe(ITEM_JUDGMENTS.accepted);
  });
});
