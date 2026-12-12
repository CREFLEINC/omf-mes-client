import type { components, ItemResourceMap } from '@omf-mes/api-client';

type ItemResourceMapCreate = components['schemas']['ItemResourceMapCreate'];
type ItemResourceMapUpdate = components['schemas']['ItemResourceMapUpdate'];

export interface ItemResourceMapFormValues {
  processId: string;
  equipmentId: string;
  moldId: string;
  isDefault: boolean;
  priorityNo: string;
  remarks: string;
  moldChangeMinutes: string;
  purgeMinutes: string;
}

export const DEFAULT_PRIORITY_NO = '100';

export const ITEM_RESOURCE_MAP_FORM_FIELDS = [
  'processId',
  'equipmentId',
  'moldId',
  'priorityNo',
  'remarks',
  'moldChangeMinutes',
  'purgeMinutes',
] as const;

const idText = (value: number | null): string => (value === null ? '' : String(value));

export const createItemResourceMapFormValues = (): ItemResourceMapFormValues => ({
  processId: '',
  equipmentId: '',
  moldId: '',
  isDefault: false,
  priorityNo: DEFAULT_PRIORITY_NO,
  remarks: '',
  moldChangeMinutes: '',
  purgeMinutes: '',
});

export const toItemResourceMapFormValues = (row: ItemResourceMap): ItemResourceMapFormValues => ({
  processId: idText(row.processId),
  equipmentId: idText(row.equipmentId),
  moldId: idText(row.moldId),
  isDefault: row.isDefault,
  priorityNo: String(row.priorityNo),
  remarks: row.remarks ?? '',
  moldChangeMinutes: row.moldChangeMinutes == null ? '' : String(row.moldChangeMinutes),
  purgeMinutes: row.purgeMinutes == null ? '' : String(row.purgeMinutes),
});

const textToId = (value: string): number | null => (value === '' ? null : Number(value));

const textToOptionalText = (value: string): string | null =>
  value.trim() === '' ? null : value.trim();

const textToMinutes = (value: string): number | null =>
  value.trim() === '' ? null : Number(value.trim());

export const toItemResourceMapCreate = (
  values: ItemResourceMapFormValues,
  plantId: number,
  itemId: number,
): ItemResourceMapCreate => ({
  plantId,
  itemId,
  processId: textToId(values.processId),
  equipmentId: textToId(values.equipmentId),
  moldId: textToId(values.moldId),
  isDefault: values.isDefault,
  priorityNo: Number(values.priorityNo),
  remarks: textToOptionalText(values.remarks),
  moldChangeMinutes: textToMinutes(values.moldChangeMinutes),
  purgeMinutes: textToMinutes(values.purgeMinutes),
});

export const toItemResourceMapUpdate = (
  values: ItemResourceMapFormValues,
): ItemResourceMapUpdate => ({
  processId: textToId(values.processId),
  equipmentId: textToId(values.equipmentId),
  moldId: textToId(values.moldId),
  isDefault: values.isDefault,
  priorityNo: Number(values.priorityNo),
  remarks: textToOptionalText(values.remarks),
  moldChangeMinutes: textToMinutes(values.moldChangeMinutes),
  purgeMinutes: textToMinutes(values.purgeMinutes),
});

export const resourceMapKeyOf = (values: {
  processId: string;
  equipmentId: string;
  moldId: string;
}): string => `${values.processId}#${values.equipmentId}#${values.moldId}`;

export const rowResourceMapKey = (row: ItemResourceMap): string =>
  resourceMapKeyOf({
    processId: idText(row.processId),
    equipmentId: idText(row.equipmentId),
    moldId: idText(row.moldId),
  });

export const isSameItemResourceMapValues = (
  a: ItemResourceMapFormValues,
  b: ItemResourceMapFormValues,
): boolean =>
  a.processId === b.processId &&
  a.equipmentId === b.equipmentId &&
  a.moldId === b.moldId &&
  a.isDefault === b.isDefault &&
  a.priorityNo === b.priorityNo &&
  a.remarks === b.remarks &&
  a.moldChangeMinutes === b.moldChangeMinutes &&
  a.purgeMinutes === b.purgeMinutes;
