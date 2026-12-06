import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import {
  AQL_SAMPLING,
  FULL_INSPECTION,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
} from './code-options';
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

const labelOf = (options: { value: string; label: string }[], value: string): string =>
  value === ''
    ? messages.common.reference.empty
    : (ensureOption(options, value).find((option) => option.value === value)?.label ?? value);

const orNotSet = (value: string): string => (value === '' ? t.versionSection.notSet : value);

/** 적용 기간 글 — 버전 띠의 상태 뒤에 흐린 글로(사용자 결정 2026-12-07 시안 B). */
export const periodText = (values: VersionFormValues): string =>
  `${values.effectiveFrom === '' ? messages.common.reference.empty : values.effectiveFrom} ~ ${
    values.effectiveTo === '' ? t.versionSection.noEnd : values.effectiveTo
  }`;

/**
 * 「검사 조건」 — 고른 버전의 검사 방식(샘플링이면 비율 · 개수 · AQL 수준) · 판정 수 · AQL 을 이름 | 값 표로(사용자 결정 2026-12-07
 * 시안 B · 기본 정보 표와 같은 공용 `DetailHead`). 순서는 종전 그대로 — 방식을 먼저, 판정 수 · AQL(#256). 적용 기간은 버전 띠로 옮겼다.
 * 검사 주기는 기록용이라 걷었다(#263).
 */
export const VersionSummary = ({ values, showAql }: VersionSummaryProps) => {
  const sampling = labelOf(SAMPLING_METHOD_OPTIONS, values.samplingMethodCode);
  /* 샘플링 검사면 비율(%) 또는 개수 중 들어 있는 쪽을 함께 낸다(#201). */
  const isSampling =
    values.samplingMethodCode !== FULL_INSPECTION && values.samplingMethodCode !== '';
  /* AQL 샘플링이면 검사 수준을 함께 — 판정 수 칸은 검사할 때 LOT 수량으로 정한다고 적는다(omf-all-around#264). */
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const level = t.values.aqlLevels[values.aqlInspectionLevelCode] ?? values.aqlInspectionLevelCode;
  const withRatio = !isSampling
    ? sampling
    : isAql
      ? `${sampling} · ${level === '' ? t.versionSection.notSet : level}`
      : values.samplingRatio !== ''
        ? `${sampling} · ${values.samplingRatio}%`
        : values.samplingQty !== ''
          ? `${sampling} · ${t.versionSection.samplingQtyValue(values.samplingQty)}`
          : sampling;

  const cells: DetailHeadCell[] = [
    { key: 'sampling', label: t.versionSection.sampling, value: withRatio },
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
    ...(showAql || isAql
      ? [{ key: 'aql', label: t.fields.aqlValue, value: orNotSet(values.aqlValue) }]
      : []),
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
