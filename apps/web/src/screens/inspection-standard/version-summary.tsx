import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

/** 검사 지시문 칸 — 한 칸이다(#261). */
export type GuideTextField = 'guideText';

/** AQL 검사 수준 짧은 표기 — 「G-II」 → 「GII」(고객 기준서 표기 · 사용자 예시 「AQL GII 0.4」). */
export const aqlLevelShort = (code: string): string => code.replace('-', '');

/**
 * 「검사 조건」 글 — 「AQL GII 0.4」(사용자 결정 2026-12-07). 수준 · 값이 있는 대로(방식과 상관없이). 검사 방법 글은
 * 서버 칸이 생기면 뒤에 붙인다. 아무것도 없으면 「미설정」.
 */
export const inspectionConditionText = (values: VersionFormValues): string => {
  /* 비AQL 방식이어도 수준이 있으면 적는다 — 참고값(서버는 판정에 쓰지 않는다). */
  const level =
    values.aqlInspectionLevelCode !== '' ? `${aqlLevelShort(values.aqlInspectionLevelCode)} ` : '';
  const aql = values.aqlValue === '' && level === '' ? '' : `AQL ${level}${values.aqlValue}`.trim();
  /* 검사 방법 글(「Kiểm tra bằng mắt」 · #1265)은 뒤에 붙인다. */
  const method = (values.inspectionMethodText ?? '').trim();
  const text = [aql, method].filter((part) => part !== '').join(' ');
  return text === '' ? t.versionSection.notSet : text;
};

/**
 * 「시료 수」 글 — 「n=8, C=0」(사용자 결정 2026-12-07). 전수검사면 「전수」, AQL 샘플링이면 검사할 때 LOT 수량으로 AQL 표가
 * 정한다고 적는다(#264). 비율로 저장된 판은 「30%, C=0」.
 */
export const sampleSizeText = (values: VersionFormValues): string => {
  if (values.samplingMethodCode === FULL_INSPECTION) return t.versionSection.sampleAll;
  if (values.samplingMethodCode === AQL_SAMPLING) return t.versionSection.aqlByLot;
  const c = values.acceptanceNumber === '' ? '—' : values.acceptanceNumber;
  if (values.samplingQty !== '') return t.versionSection.sampleSizeValue(values.samplingQty, c);
  if (values.samplingRatio !== '')
    return t.versionSection.sampleRatioValue(values.samplingRatio, c);
  return t.versionSection.notSet;
};

/**
 * 「운영 조건」 표의 버전 줄(읽기) — 검사 조건 · 시료 수(사용자 결정 2026-12-07). `values` 는 저장된 값이다.
 * 종전 합격 허용 불량 수 · 불합격 판정 불량 수 · AQL 세 칸을 두 칸에 엮었다 — 불합격 수는 늘 C + 1 이라 걷었다(2026-11-30).
 */
export const versionSummaryCells = (values: VersionFormValues): DetailHeadCell[] => [
  {
    key: 'condition',
    size: 'wide',
    label: t.versionSection.inspectionCondition,
    value: inspectionConditionText(values),
  },
  {
    key: 'sampleSize',
    size: 'wide',
    label: t.versionSection.sampleSize,
    value: sampleSizeText(values),
  },
];
