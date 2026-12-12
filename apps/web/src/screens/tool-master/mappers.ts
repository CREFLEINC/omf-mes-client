import type { components } from '@omf-mes/api-client';

import { PM_TRIGGER, usesDateAxis } from './code-options';
import type { Mold, ToolFormValues } from './types';

type MoldCreate = components['schemas']['MoldCreate'];
type MoldUpdate = components['schemas']['MoldUpdate'];

const textToOptionalNumber = (value: string): number | null =>
  value.trim() === '' ? null : Number(value);

const numberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const activeCavityOf = (
  values: ToolFormValues,
): Pick<MoldUpdate, 'activeCavityCount' | 'activeCavityReason'> => {
  const cavity = Number(values.cavityCount);
  const active = values.activeCavityCount.trim() === '' ? cavity : Number(values.activeCavityCount);
  const reduced = active < cavity;
  return {
    activeCavityCount: active,
    activeCavityReason: reduced ? values.activeCavityReason.trim() || null : null,
  };
};

export const formValuesFrom = (tool: Mold): ToolFormValues => ({
  moldCode: tool.moldCode,
  moldName: tool.moldName,
  toolTypeCode: tool.toolTypeCode,
  plantId: String(tool.plantId),
  cavityCount: String(tool.cavityCount),
  activeCavityCount:
    tool.activeCavityCount === undefined || tool.activeCavityCount === tool.cavityCount
      ? ''
      : String(tool.activeCavityCount),
  activeCavityReason: tool.activeCavityReason ?? '',
  guaranteedShotCount: numberToText(tool.guaranteedShotCount),
  pmTriggerTypeCode: tool.pmTriggerTypeCode ?? PM_TRIGGER.none,
  pmCycleInterval: numberToText(tool.pmCycleInterval),
  pmCycleUnitCode: tool.pmCycleUnitCode ?? '',
});

export const emptyFormValues = (plantId: string): ToolFormValues => ({
  moldCode: '',
  moldName: '',
  toolTypeCode: '',
  plantId,
  cavityCount: '1',
  activeCavityCount: '',
  activeCavityReason: '',
  guaranteedShotCount: '',
  pmTriggerTypeCode: PM_TRIGGER.none,
  pmCycleInterval: '',
  pmCycleUnitCode: '',
});

export const toToolUpdate = (values: ToolFormValues, codeEditable: boolean): MoldUpdate => {
  const onDateAxis = usesDateAxis(values.pmTriggerTypeCode);

  return {
    ...(codeEditable ? { moldCode: values.moldCode.trim() } : {}),
    moldName: values.moldName.trim(),
    toolTypeCode: values.toolTypeCode,
    cavityCount: Number(values.cavityCount),
    ...activeCavityOf(values),
    guaranteedShotCount: textToOptionalNumber(values.guaranteedShotCount),
    pmTriggerTypeCode: values.pmTriggerTypeCode,
    pmCycleInterval: onDateAxis ? textToOptionalNumber(values.pmCycleInterval) : null,
    pmCycleUnitCode: onDateAxis ? values.pmCycleUnitCode : null,
  };
};

export const toToolCreate = (values: ToolFormValues): MoldCreate => ({
  ...toToolUpdate(values, true),
  moldCode: values.moldCode.trim(),
  plantId: Number(values.plantId),
});
