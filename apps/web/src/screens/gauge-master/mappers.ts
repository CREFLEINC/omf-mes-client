import type { components } from '@omf-mes/api-client';

import type { CarriedGaugeValues, Equipment, GaugeFormValues } from './types';
import { registeredNameOf } from '../../patterns/vi-master-names';

type EquipmentCreate = components['schemas']['EquipmentCreate'];
type EquipmentUpdate = components['schemas']['EquipmentUpdate'];

const optionalIdToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const textToOptionalId = (value: string): number | null => (value === '' ? null : Number(value));

const textToOptionalNumber = (value: string): number | null =>
  value.trim() === '' ? null : Number(value);

const numberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const formValuesFrom = (gauge: Equipment): GaugeFormValues => ({
  equipmentCode: gauge.equipmentCode,
  equipmentName: registeredNameOf(gauge, gauge.equipmentName),
  equipmentTypeCode: gauge.equipmentTypeCode,
  plantId: String(gauge.plantId),
  calibrationRequired: gauge.calibrationRequired,
  calibrationCycleTypeCode: gauge.calibrationCycleTypeCode ?? '',
  calibrationCycleInterval: numberToText(gauge.calibrationCycleInterval),
  precisionValue: numberToText(gauge.precisionValue),
  precisionUomId: optionalIdToText(gauge.precisionUomId),
});

export const carriedFrom = (gauge: Equipment): CarriedGaugeValues => ({
  productionLineId: gauge.productionLineId ?? null,
  processId: gauge.processId ?? null,
});

export const emptyFormValues = (plantId: string): GaugeFormValues => ({
  equipmentCode: '',
  equipmentName: '',
  equipmentTypeCode: '',
  plantId,
  calibrationRequired: false,
  calibrationCycleTypeCode: '',
  calibrationCycleInterval: '',
  precisionValue: '',
  precisionUomId: '',
});

export const emptyCarriedValues = (): CarriedGaugeValues => ({
  productionLineId: null,
  processId: null,
});

export const toGaugeUpdate = (
  values: GaugeFormValues,
  carried: CarriedGaugeValues,
  codeEditable: boolean,
): EquipmentUpdate => ({
  ...(codeEditable ? { equipmentCode: values.equipmentCode.trim() } : {}),
  equipmentName: values.equipmentName.trim(),
  equipmentTypeCode: values.equipmentTypeCode,
  productionLineId: carried.productionLineId,
  processId: carried.processId,
  calibrationRequired: values.calibrationRequired,
  calibrationCycleTypeCode: values.calibrationRequired ? values.calibrationCycleTypeCode : null,
  calibrationCycleInterval: values.calibrationRequired
    ? textToOptionalNumber(values.calibrationCycleInterval)
    : null,
  precisionValue: textToOptionalNumber(values.precisionValue),
  precisionUomId: textToOptionalId(values.precisionUomId),
});

export const toGaugeCreate = (
  values: GaugeFormValues,
  carried: CarriedGaugeValues,
): EquipmentCreate => ({
  ...toGaugeUpdate(values, carried, true),
  equipmentCode: values.equipmentCode.trim(),
  plantId: Number(values.plantId),
});

export const isSameGaugeValues = (a: GaugeFormValues, b: GaugeFormValues): boolean =>
  a.equipmentCode === b.equipmentCode &&
  a.equipmentName === b.equipmentName &&
  a.equipmentTypeCode === b.equipmentTypeCode &&
  a.plantId === b.plantId &&
  a.calibrationRequired === b.calibrationRequired &&
  a.calibrationCycleTypeCode === b.calibrationCycleTypeCode &&
  a.calibrationCycleInterval === b.calibrationCycleInterval &&
  a.precisionValue === b.precisionValue &&
  a.precisionUomId === b.precisionUomId;
