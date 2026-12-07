import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import { versionToFormValues } from './version-mappers';
import { versionSummaryCells } from './version-summary';

const t = messages.inspectionStandard;
const values = versionToFormValues(inspectionPlanVersionFixtures[0]!);
const labels = (showAql: boolean) => versionSummaryCells(values, showAql).map((cell) => cell.label);

/* 운영 조건 표의 버전 줄 — AQL 은 IQC 기준에서만 쓴다(사용자 지시 · omf-all-around#264). */
describe('versionSummaryCells — 버전 줄', () => {
  it('IQC 기준이면 합격 · 불합격 · AQL 순서다', () => {
    expect(labels(true)).toEqual([
      t.fields.acceptanceNumber,
      t.fields.rejectionNumber,
      t.fields.aqlValue,
    ]);
  });

  it('IQC 기준이 아니면 AQL 칸을 내지 않고, 검사 방식 · 적용 기간 칸도 없다', () => {
    expect(labels(false)).toEqual([t.fields.acceptanceNumber, t.fields.rejectionNumber]);
    expect(labels(false)).not.toContain(t.versionSection.sampling);
    expect(labels(false)).not.toContain(t.versionSection.effectivePeriod);
  });
});
