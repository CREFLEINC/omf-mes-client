import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { versionToFormValues } from './version-mappers';
import { inspectionConditionText, sampleSizeText, versionSummaryCells } from './version-summary';

const t = messages.inspectionStandard;
const values = versionToFormValues(inspectionPlanVersionFixtures[0]!);

/* 운영 조건 표의 버전 줄 — 검사 조건 · 시료 수(사용자 결정 2026-12-07). */
describe('versionSummaryCells — 버전 줄', () => {
  it('검사 조건 · 시료 수 두 칸이고 검사 방식 · 적용 기간 칸은 없다', () => {
    const labels = versionSummaryCells(values).map((cell) => cell.label);
    expect(labels).toEqual([t.versionSection.inspectionCondition, t.versionSection.sampleSize]);
    expect(labels).not.toContain(t.versionSection.sampling);
    expect(labels).not.toContain(t.versionSection.effectivePeriod);
  });

  it('고정 시료 수 방식이어도 AQL 수준 · 값을 「AQL GII 0.4」로, 시료 수를 「n=8, C=0」으로 적는다', () => {
    const custom = {
      ...values,
      samplingMethodCode: 'SAMPLE_BY_UNIT',
      samplingQty: '8',
      samplingRatio: '',
      acceptanceNumber: '0',
      aqlInspectionLevelCode: 'G-II',
      aqlValue: '0.4',
    };
    expect(inspectionConditionText(custom)).toBe('AQL GII 0.4');
    expect(sampleSizeText(custom)).toBe('n=8, C=0');
  });

  it('전수검사면 시료 수는 「전수」, AQL 샘플링이면 LOT 수량에 따른다고 적는다', () => {
    expect(sampleSizeText({ ...values, samplingMethodCode: 'FULL_INSPECTION' })).toBe(
      t.versionSection.sampleAll,
    );
    expect(sampleSizeText({ ...values, samplingMethodCode: 'AQL' })).toBe(
      t.versionSection.aqlByLot,
    );
  });
});
