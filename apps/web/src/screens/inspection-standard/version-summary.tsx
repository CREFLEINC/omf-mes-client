import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { AQL_SAMPLING } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

export interface VersionSummaryProps {
  /** 저장된 값(편집 중인 초안이 아니다) — 요약은 서버에 있는 사실을 말한다. */
  values: VersionFormValues;
  /** AQL 은 IQC 기준에서만 쓴다 — 아니면 AQL 칸을 내지 않는다(사용자 지시 · omf-all-around#264). */
  showAql: boolean;
}

/** 검사 지시문 칸 — 한 칸이다(#261). */
export type GuideTextField = 'guideText';

const orNotSet = (value: string): string => (value === '' ? t.versionSection.notSet : value);

/** 적용 기간 글 — 버전 띠의 상태 뒤에 흐린 글로(사용자 결정 2026-12-07 시안 B). */
export const periodText = (values: VersionFormValues): string =>
  `${values.effectiveFrom === '' ? messages.common.reference.empty : values.effectiveFrom} ~ ${
    values.effectiveTo === '' ? t.versionSection.noEnd : values.effectiveTo
  }`;

/**
 * 「검사 조건」 — 고른 버전의 판정 수 · AQL 을 이름 | 값 표로(사용자 결정 2026-12-07 시안 B · 기본 정보 표와 같은 공용 `DetailHead`).
 * 검사 방식 칸은 뺐다(사용자 지시 2026-12-07) — AQL 샘플링 버전이면 검사 수준을 AQL 칸에 함께 적는다. 적용 기간은 버전 띠에 있다.
 * 검사 주기는 기록용이라 걷었다(#263).
 */
export const VersionSummary = ({ values, showAql }: VersionSummaryProps) => {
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

  return (
    <section
      className="detail-section inspection-standard-version-settings-block"
      aria-label={t.versionSection.settingsBlockTitle}
    >
      <div className="detail-section-head">
        <h3>{t.versionSection.conditionsTitle}</h3>
      </div>
      <DetailHead
        label={t.versionSection.conditionsTitle}
        className="inspection-standard-conditions"
        cells={cells}
      />
    </section>
  );
};
