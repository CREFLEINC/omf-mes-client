import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { AQL_SAMPLING } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

/** 검사 지시문 칸 — 한 칸이다(#261). */
export type GuideTextField = 'guideText';

const orNotSet = (value: string): string => (value === '' ? t.versionSection.notSet : value);

/**
 * 「운영 조건」 표의 버전 줄(읽기) — 고른 버전의 판정 수 · AQL(사용자 결정 2026-12-07). `values` 는 저장된 값이다.
 * 검사 방식 칸은 뺐다 — AQL 샘플링 버전이면 검사 수준을 AQL 칸에 함께 적는다. AQL 은 IQC 기준에서만(#264). 검사 주기는 걷었다(#263).
 */
export const versionSummaryCells = (
  values: VersionFormValues,
  showAql: boolean,
): DetailHeadCell[] => {
  /* AQL 샘플링이면 판정 수 칸은 검사할 때 LOT 수량으로 정한다고 적는다(omf-all-around#264). */
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const level = t.values.aqlLevels[values.aqlInspectionLevelCode] ?? values.aqlInspectionLevelCode;
  const aql =
    isAql && level !== '' ? `${orNotSet(values.aqlValue)} · ${level}` : orNotSet(values.aqlValue);

  const cells: DetailHeadCell[] = [
    {
      key: 'acceptance',
      label: t.fields.acceptanceNumber,
      value: isAql ? t.versionSection.aqlByLot : orNotSet(values.acceptanceNumber),
    },
    {
      key: 'rejection',
      label: t.fields.rejectionNumber,
      value: isAql ? t.versionSection.aqlByLot : orNotSet(values.rejectionNumber),
    },
    /* 이미 AQL 샘플링으로 저장된 버전은 입력 칸처럼 그대로 보인다. */
    ...(showAql || isAql ? [{ key: 'aql', label: t.fields.aqlValue, value: aql }] : []),
  ];

  return cells;
};
