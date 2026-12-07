import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import {
  AQL_LEVEL_OPTIONS,
  AQL_SAMPLING,
  AQL_VALUE_OPTIONS,
  FULL_INSPECTION,
  ensureOption,
} from './code-options';

import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

/** 제품 단위 샘플링 — 시료 n 을 치면 이 방식이 된다(전수검사였으면). */
const SAMPLE_BY_UNIT = 'SAMPLE_BY_UNIT';

export interface VersionConditionEditArgs {
  values: VersionFormValues;
  /** 저장된 값 — 시료 n 을 비우면 처음 방식 · 비율로 되돌린다. */
  baseline: VersionFormValues;
  onChange: (patch: Partial<VersionFormValues>) => void;
  fieldErrors: Record<string, string>;
  /** AQL 은 IQC 기준에서만 쓴다(omf-all-around#264). */
  showAql: boolean;
}

/** 표 칸 순서 — 오류 알림을 이 순서로 낸다. 서버가 다른 칸(샘플 등)의 오류를 주면 그 뒤에 붙인다. */
const CONDITION_FIELDS = [
  'aqlInspectionLevelCode',
  'aqlValue',
  'inspectionMethodText',
  'samplingQty',
  'acceptanceNumber',
];

const fieldLabelOf = (field: string): string =>
  (t.fields as Record<string, unknown>)[field] === undefined
    ? field
    : String((t.fields as Record<string, unknown>)[field]);

/** 걸린 칸은 테두리만 빨갛게 — 문구는 표 위 알림 한 곳에(사용자 지시 2026-12-07). */
const invalidBox = (base: string, error: string | undefined): string =>
  error === undefined ? base : `${base} inspection-standard-conditions-invalid`;

/**
 * 버전 수정 모드의 「운영 조건」 버전 줄(사용자 결정 2026-12-07 시안 B) — 읽을 때와 같은 이름 | 값 표에서 값 칸이 입력이 된다.
 * 검사 조건(AQL 수준 · 값)과 시료 수(n · C)를 고친다(사용자 결정 2026-12-07). 검사 방식 칸은 뺐다 — n 이 있으면 샘플링, 없으면 전수.
 * AQL 샘플링 버전이면 AQL 칸에서 검사 수준 · AQL 값을 고르고, 판정 수는 검사할 때 표가 정한다(#264).
 * 칸 오류 문구는 표 안 칸 아래가 아니라 표 위 알림 한 곳에 모은다(사용자 지시 2026-12-07).
 */
export const versionConditionEditCells = ({
  values,
  baseline,
  onChange,
  fieldErrors,
  showAql,
}: VersionConditionEditArgs): {
  cells: DetailHeadCell[];
  errorLines: { key: string; text: string }[];
} => {
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const errorLines = [
    ...CONDITION_FIELDS.filter((field) => field in fieldErrors),
    /* 지시문 오류는 지시문 칸이 알린다 — 여기서 되풀이하지 않는다. */
    ...Object.keys(fieldErrors).filter(
      (field) => !CONDITION_FIELDS.includes(field) && field !== 'guideText',
    ),
  ].map((field) => {
    const message = fieldErrors[field] ?? '';
    /* 대부분의 문구는 칸 이름을 품고 있다 — 「필수 입력 항목입니다」만 어느 칸인지 앞에 붙인다. */
    const text =
      message === t.validation.required ? `${fieldLabelOf(field)} — ${message}` : message;
    return { key: field, text };
  });

  const isFull = values.samplingMethodCode === FULL_INSPECTION;
  /*
   * 시료 n — 치면 샘플 수량(비율은 비운다 · 둘 중 하나만), 전수검사였으면 제품 단위 샘플링으로. 검사 방식 칸은 뺐으므로(2026-12-07)
   * 방식은 n 이 있느냐로 정한다. 비우면 저장된 비율 · 방식으로 되돌리고(비율 판이었으면 비율이 살아난다), 비율도 없던 판이면 전수.
   * 숫자 칸은 「-」 같은 쓰다 만 글도 빈 값으로 알리므로 비울 때 바뀐 것을 잃지 않게 저장된 값에서 되살린다.
   */
  const changeSampleQty = (text: string) => {
    const value = text.trim();
    if (value === '') {
      onChange({
        samplingQty: '',
        samplingRatio: baseline.samplingRatio,
        samplingMethodCode:
          baseline.samplingRatio !== '' || baseline.samplingQty === ''
            ? baseline.samplingMethodCode
            : FULL_INSPECTION,
      });
      return;
    }
    onChange({
      samplingQty: value,
      samplingRatio: '',
      ...(isFull ? { samplingMethodCode: SAMPLE_BY_UNIT } : {}),
    });
  };

  const cells: DetailHeadCell[] = [
    {
      key: 'condition',
      label: t.versionSection.inspectionCondition,
      /* 수준 · 값 두 선택 칸이 한 줄에 들게 두 짝 폭(좁으면 한 줄 전체). */
      size: 'wide',
      valueClassName: 'inspection-standard-conditions-inputs',
      /*
       * AQL 수준 · 값 — 방식과 상관없이 고른다(사용자 결정 2026-12-07 「AQL GII 0.4 · n=8, C=0」). AQL 샘플링이 아니면 참고값이라
       * 비울 수 있다(「—」). IQC 기준이 아니고 AQL 방식도 아니면 칸을 두지 않는다(#264).
       */
      value: (
        <>
          {showAql || isAql ? (
            <>
              <span className="inspection-standard-conditions-prefix">AQL</span>
              <Select
                size="sm"
                aria-label={t.fields.aqlInspectionLevel}
                options={[
                  ...(isAql ? [] : [{ value: '', label: t.values.empty }]),
                  ...ensureOption(AQL_LEVEL_OPTIONS, values.aqlInspectionLevelCode),
                ]}
                value={values.aqlInspectionLevelCode}
                invalid={fieldErrors.aqlInspectionLevelCode !== undefined}
                onChange={(aqlInspectionLevelCode) => onChange({ aqlInspectionLevelCode })}
              />
              <Select
                size="sm"
                aria-label={t.fields.aqlValue}
                options={[
                  ...(isAql ? [] : [{ value: '', label: t.values.empty }]),
                  ...ensureOption(AQL_VALUE_OPTIONS, values.aqlValue),
                ]}
                value={values.aqlValue}
                invalid={fieldErrors.aqlValue !== undefined}
                onChange={(aqlValue) => onChange({ aqlValue })}
              />
            </>
          ) : null}
          {/* 검사 방법 글(「Kiểm tra bằng mắt」 · #1265, 200자) — 서버가 싣지 않으면(null) 칸을 두지 않는다. */}
          {values.inspectionMethodText === null ? null : (
            <TextField
              size="sm"
              maxLength={200}
              containerClassName={invalidBox(
                'inspection-standard-conditions-wide',
                fieldErrors.inspectionMethodText,
              )}
              aria-label={t.versionSection.inspectionMethodText}
              placeholder={t.versionSection.inspectionMethodPlaceholder}
              aria-invalid={fieldErrors.inspectionMethodText !== undefined || undefined}
              value={values.inspectionMethodText}
              onChange={(event) => onChange({ inspectionMethodText: event.target.value })}
            />
          )}
        </>
      ),
    },
    {
      key: 'sampleSize',
      size: 'wide',
      label: t.versionSection.sampleSize,
      valueClassName: 'inspection-standard-conditions-inputs',
      value: isAql ? (
        t.versionSection.aqlByLot
      ) : (
        <>
          <span className="inspection-standard-conditions-prefix">n</span>
          <TextField
            size="sm"
            type="number"
            min={1}
            step={1}
            containerClassName={invalidBox(
              'inspection-standard-conditions-number',
              fieldErrors.samplingQty,
            )}
            aria-label={t.versionSection.sampleQtyN}
            aria-invalid={fieldErrors.samplingQty !== undefined || undefined}
            placeholder={
              values.samplingRatio === '' ? t.versionSection.sampleAll : `${values.samplingRatio}%`
            }
            value={values.samplingQty}
            onChange={(event) => changeSampleQty(event.target.value)}
          />
          <span className="inspection-standard-conditions-prefix">C</span>
          <TextField
            size="sm"
            type="number"
            min={0}
            containerClassName={invalidBox(
              'inspection-standard-conditions-number',
              fieldErrors.acceptanceNumber,
            )}
            aria-label={t.fields.acceptanceNumber}
            aria-invalid={fieldErrors.acceptanceNumber !== undefined || undefined}
            value={values.acceptanceNumber}
            onChange={(event) => onChange({ acceptanceNumber: event.target.value })}
          />
        </>
      ),
    },
  ];

  return { cells, errorLines };
};
