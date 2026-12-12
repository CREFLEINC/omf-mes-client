import { messages } from '@omf-mes/i18n';

import type { DetailHeadCell } from '../../patterns/detail-head';
import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard;

export type GuideTextField = 'guideText';

export const aqlLevelShort = (code: string): string => code.replace('-', '');

export const inspectionConditionText = (values: VersionFormValues): string => {
  const level =
    values.aqlInspectionLevelCode !== '' ? `${aqlLevelShort(values.aqlInspectionLevelCode)} ` : '';
  const aql = values.aqlValue === '' && level === '' ? '' : `AQL ${level}${values.aqlValue}`.trim();
  const method = (values.inspectionMethodText ?? '').trim();
  const text = [aql, method].filter((part) => part !== '').join(' ');
  return text === '' ? t.versionSection.notSet : text;
};

export const sampleSizeText = (values: VersionFormValues): string => {
  if (values.samplingMethodCode === FULL_INSPECTION) return t.versionSection.sampleAll;
  if (values.samplingMethodCode === AQL_SAMPLING) return t.versionSection.aqlByLot;
  const c = values.acceptanceNumber === '' ? '—' : values.acceptanceNumber;
  if (values.samplingQty !== '') return t.versionSection.sampleSizeValue(values.samplingQty, c);
  if (values.samplingRatio !== '')
    return t.versionSection.sampleRatioValue(values.samplingRatio, c);
  return t.versionSection.notSet;
};

export const versionSummaryCells = (values: VersionFormValues): DetailHeadCell[] => [
  {
    key: 'condition',
    size: 'wide',
    label: t.versionSection.inspectionCondition,
    value: inspectionConditionText(values),
  },
  {
    key: 'sampleSize',
    label: t.versionSection.sampleSize,
    value: sampleSizeText(values),
  },
];
