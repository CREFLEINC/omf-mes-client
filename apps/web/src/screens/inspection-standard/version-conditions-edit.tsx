import { AlertBanner, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import { AQL_LEVEL_OPTIONS, AQL_SAMPLING, AQL_VALUE_OPTIONS, ensureOption } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

export interface VersionConditionsEditProps {
  values: VersionFormValues;
  onChange: (patch: Partial<VersionFormValues>) => void;
  fieldErrors: Record<string, string>;
  /** AQL 은 IQC 기준에서만 쓴다(omf-all-around#264). */
  showAql: boolean;
  /** 저장 실패 알림 */
  banner?: ReactNode;
}

/** 표 칸 순서 — 오류 알림을 이 순서로 낸다. 서버가 다른 칸(샘플 등)의 오류를 주면 그 뒤에 붙인다. */
const CONDITION_FIELDS = ['aqlInspectionLevelCode', 'aqlValue', 'acceptanceNumber'];

const fieldLabelOf = (field: string): string =>
  (t.fields as Record<string, unknown>)[field] === undefined
    ? field
    : String((t.fields as Record<string, unknown>)[field]);

/** 걸린 칸은 테두리만 빨갛게 — 문구는 표 위 알림 한 곳에(사용자 지시 2026-12-07). */
const invalidBox = (base: string, error: string | undefined): string =>
  error === undefined ? base : `${base} inspection-standard-conditions-invalid`;

/**
 * 수정 모드의 「검사 조건」(사용자 결정 2026-12-07 시안 B) — 읽을 때와 같은 이름 | 값 표에서 값 칸이 입력이 된다.
 * AQL · 합격 허용 불량 수만 고친다. 검사 방식 · 적용 기간 칸은 뺐다(사용자 지시 2026-12-07) — 저장된 방식 값은 그대로 보낸다.
 * AQL 샘플링 버전이면 AQL 칸에서 검사 수준 · AQL 값을 고르고, 판정 수는 검사할 때 표가 정한다(#264).
 * 칸 오류 문구는 표 안 칸 아래가 아니라 표 위 알림 한 곳에 모은다(사용자 지시 2026-12-07).
 */
export const VersionConditionsEdit = ({
  values,
  onChange,
  fieldErrors,
  showAql,
  banner,
}: VersionConditionsEditProps) => {
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const errorLines = [
    ...CONDITION_FIELDS.filter((field) => field in fieldErrors),
    ...Object.keys(fieldErrors).filter((field) => !CONDITION_FIELDS.includes(field)),
  ].map((field) => {
    const message = fieldErrors[field] ?? '';
    /* 대부분의 문구는 칸 이름을 품고 있다 — 「필수 입력 항목입니다」만 어느 칸인지 앞에 붙인다. */
    const text =
      message === t.validation.required ? `${fieldLabelOf(field)} — ${message}` : message;
    return { field, text };
  });

  const cells: DetailHeadCell[] = [
    ...(showAql || isAql
      ? [
          {
            key: 'aql',
            label: t.fields.aqlValue,
            valueClassName: 'inspection-standard-conditions-inputs',
            value: isAql ? (
              <>
                <Select
                  size="sm"
                  aria-label={t.fields.aqlInspectionLevel}
                  options={ensureOption(AQL_LEVEL_OPTIONS, values.aqlInspectionLevelCode)}
                  value={values.aqlInspectionLevelCode}
                  invalid={fieldErrors.aqlInspectionLevelCode !== undefined}
                  onChange={(aqlInspectionLevelCode) => onChange({ aqlInspectionLevelCode })}
                />
                <Select
                  size="sm"
                  aria-label={t.fields.aqlValue}
                  options={ensureOption(AQL_VALUE_OPTIONS, values.aqlValue)}
                  value={values.aqlValue}
                  invalid={fieldErrors.aqlValue !== undefined}
                  onChange={(aqlValue) => onChange({ aqlValue })}
                />
              </>
            ) : (
              <TextField
                size="sm"
                type="number"
                containerClassName={invalidBox(
                  'inspection-standard-conditions-wide',
                  fieldErrors.aqlValue,
                )}
                aria-label={t.fields.aqlValue}
                aria-invalid={fieldErrors.aqlValue !== undefined || undefined}
                value={values.aqlValue}
                onChange={(event) => onChange({ aqlValue: event.target.value })}
              />
            ),
          },
        ]
      : []),
    {
      key: 'acceptance',
      label: t.fields.acceptanceNumber,
      valueClassName: 'inspection-standard-conditions-inputs',
      value: isAql ? (
        t.versionSection.aqlByLot
      ) : (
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
      ),
    },
  ];

  return (
    <section
      className="detail-section inspection-standard-version-settings-block"
      aria-label={t.panes.versionForm}
    >
      <div className="detail-section-head">
        <h3>{t.versionSection.conditionsTitle}</h3>
      </div>
      {banner}
      {errorLines.length > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="error">
            {errorLines.map((line) => (
              <div key={line.field}>{line.text}</div>
            ))}
          </AlertBanner>
        </div>
      )}
      <DetailHead
        label={t.versionSection.conditionsTitle}
        className="inspection-standard-conditions is-editing"
        cells={cells}
      />
    </section>
  );
};
