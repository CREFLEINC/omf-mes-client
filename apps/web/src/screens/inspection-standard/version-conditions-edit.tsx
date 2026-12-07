import { Radio, RadioGroup, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import {
  AQL_LEVEL_OPTIONS,
  AQL_SAMPLING,
  AQL_VALUE_OPTIONS,
  DEFAULT_AQL_LEVEL,
  FULL_INSPECTION,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
} from './code-options';
import type { VersionFormValues } from './types';
import { periodText } from './version-summary';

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

/**
 * 수정 모드의 「검사 조건」(사용자 결정 2026-12-07 시안 B) — 읽을 때와 같은 이름 | 값 표에서 값 칸이 입력이 된다.
 * 검사 방식 [방식 ▾][샘플 수](비율 · 수량), AQL, 합격 허용 불량, 적용 기간(서버가 정해 읽기만). 규칙은 종전 「버전 설정 수정」 창과 같다:
 * 전수검사면 샘플 칸이 없고, AQL 샘플링이면 검사 수준 · AQL 값을 고르고 판정 수는 검사할 때 표가 정한다(#264).
 */
export const VersionConditionsEdit = ({
  values,
  onChange,
  fieldErrors,
  showAql,
  banner,
}: VersionConditionsEditProps) => {
  const basisName = useId();
  /* 비율로 받을지 개수로 받을지 — 저장된 값이 개수면 개수로 연다. */
  const [basis, setBasis] = useState<'ratio' | 'qty'>(values.samplingQty !== '' ? 'qty' : 'ratio');
  useEffect(() => {
    if (values.samplingQty !== '') setBasis('qty');
    else if (values.samplingRatio !== '') setBasis('ratio');
  }, [values.samplingQty, values.samplingRatio]);

  const isFull = values.samplingMethodCode === FULL_INSPECTION;
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const changeMethod = (samplingMethodCode: string) => {
    if (samplingMethodCode === AQL_SAMPLING) {
      onChange({
        samplingMethodCode,
        samplingRatio: '',
        samplingQty: '',
        acceptanceNumber: '',
        rejectionNumber: '',
        aqlInspectionLevelCode: values.aqlInspectionLevelCode || DEFAULT_AQL_LEVEL,
        aqlValue: AQL_VALUE_OPTIONS.some(
          (option) => Number(option.value) === Number(values.aqlValue),
        )
          ? values.aqlValue
          : '',
      });
      return;
    }
    onChange({
      samplingMethodCode,
      aqlInspectionLevelCode: '',
      ...(samplingMethodCode === FULL_INSPECTION ? { samplingRatio: '', samplingQty: '' } : {}),
    });
  };

  const methodOptions = ensureOption(
    showAql
      ? SAMPLING_METHOD_OPTIONS
      : SAMPLING_METHOD_OPTIONS.filter((option) => option.value !== AQL_SAMPLING),
    values.samplingMethodCode,
  );

  const cells: DetailHeadCell[] = [
    {
      key: 'sampling',
      label: t.versionSection.sampling,
      /* 방식 ▾ · 샘플 수 · 비율/수량이 한 줄에 들도록 두 짝 폭(좁으면 한 줄 전체). */
      size: 'wide',
      valueClassName: 'inspection-standard-conditions-inputs',
      value: (
        <>
          <Select
            size="sm"
            aria-label={t.fields.samplingMethod}
            options={methodOptions}
            value={values.samplingMethodCode}
            invalid={fieldErrors.samplingMethodCode !== undefined}
            onChange={changeMethod}
          />
          {isAql ? (
            <Select
              size="sm"
              aria-label={t.fields.aqlInspectionLevel}
              options={ensureOption(AQL_LEVEL_OPTIONS, values.aqlInspectionLevelCode)}
              value={values.aqlInspectionLevelCode}
              invalid={fieldErrors.aqlInspectionLevelCode !== undefined}
              onChange={(aqlInspectionLevelCode) => onChange({ aqlInspectionLevelCode })}
            />
          ) : isFull ? null : (
            <>
              <TextField
                size="sm"
                type="number"
                containerClassName="inspection-standard-conditions-number"
                aria-label={basis === 'ratio' ? t.fields.samplingRatio : t.fields.samplingQty}
                {...(basis === 'ratio' ? { max: 100, step: 'any' } : { min: 1, step: 1 })}
                value={basis === 'ratio' ? values.samplingRatio : values.samplingQty}
                error={
                  basis === 'ratio'
                    ? fieldErrors.samplingRatio
                    : (fieldErrors.samplingQty ?? fieldErrors.samplingRatio)
                }
                onChange={(event) =>
                  onChange(
                    basis === 'ratio'
                      ? { samplingRatio: event.target.value }
                      : { samplingQty: event.target.value },
                  )
                }
              />
              {/* 수량 · 비율은 라디오로(사용자 지시 2026-12-07) — 바꾸면 앞 값을 비운다(둘 다 차 있으면 서버가 거절). */}
              <RadioGroup
                name={basisName}
                orientation="horizontal"
                className="inspection-standard-basis-radio"
                aria-label={t.versionSection.samplingBasis}
                value={basis}
                onChange={(next) => {
                  const value = next === 'ratio' ? 'ratio' : 'qty';
                  setBasis(value);
                  onChange(value === 'ratio' ? { samplingQty: '' } : { samplingRatio: '' });
                }}
              >
                <Radio value="qty">{t.versionSection.samplingByQty}</Radio>
                <Radio value="ratio">{t.versionSection.samplingByRatio}</Radio>
              </RadioGroup>
            </>
          )}
        </>
      ),
    },
    ...(showAql || isAql
      ? [
          {
            key: 'aql',
            label: t.fields.aqlValue,
            valueClassName: 'inspection-standard-conditions-inputs',
            value: isAql ? (
              <Select
                size="sm"
                aria-label={t.fields.aqlValue}
                options={ensureOption(AQL_VALUE_OPTIONS, values.aqlValue)}
                value={values.aqlValue}
                invalid={fieldErrors.aqlValue !== undefined}
                onChange={(aqlValue) => onChange({ aqlValue })}
              />
            ) : (
              <TextField
                size="sm"
                type="number"
                containerClassName="inspection-standard-conditions-wide"
                aria-label={t.fields.aqlValue}
                value={values.aqlValue}
                error={fieldErrors.aqlValue}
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
          containerClassName="inspection-standard-conditions-number"
          aria-label={t.fields.acceptanceNumber}
          value={values.acceptanceNumber}
          error={fieldErrors.acceptanceNumber}
          onChange={(event) => onChange({ acceptanceNumber: event.target.value })}
        />
      ),
    },
    /* 적용 기간은 입력받지 않는다(사용자 지시 2026-11-30) — 처음 저장한 날 · 사용 중지한 날로 정해져 읽기만. */
    {
      key: 'period',
      label: t.versionSection.effectivePeriod,
      valueClassName: 'inspection-standard-conditions-inputs',
      value: (
        <TextField
          size="sm"
          readOnly
          containerClassName="inspection-standard-conditions-wide"
          aria-label={t.versionSection.effectivePeriod}
          value={periodText(values)}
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
      <DetailHead
        label={t.versionSection.conditionsTitle}
        className="inspection-standard-conditions is-editing"
        cells={cells}
      />
    </section>
  );
};
