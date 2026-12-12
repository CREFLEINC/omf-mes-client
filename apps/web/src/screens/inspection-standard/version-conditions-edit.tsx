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

const SAMPLE_BY_UNIT = 'SAMPLE_BY_UNIT';

export interface VersionConditionEditArgs {
  values: VersionFormValues;
  baseline: VersionFormValues;
  onChange: (patch: Partial<VersionFormValues>) => void;
  fieldErrors: Record<string, string>;
  showAql: boolean;
}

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

const invalidBox = (base: string, error: string | undefined): string =>
  error === undefined ? base : `${base} inspection-standard-conditions-invalid`;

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
    ...Object.keys(fieldErrors).filter(
      (field) => !CONDITION_FIELDS.includes(field) && field !== 'guideText',
    ),
  ].map((field) => {
    const message = fieldErrors[field] ?? '';
    const text =
      message === t.validation.required ? `${fieldLabelOf(field)} — ${message}` : message;
    return { key: field, text };
  });

  const isFull = values.samplingMethodCode === FULL_INSPECTION;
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
      size: 'wide',
      valueClassName: 'inspection-standard-conditions-inputs',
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
