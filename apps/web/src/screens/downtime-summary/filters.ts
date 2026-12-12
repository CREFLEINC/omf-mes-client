
export const GROUP_BY_VALUES = ['REASON', 'EQUIPMENT', 'PERIOD'] as const;
export type GroupBy = (typeof GROUP_BY_VALUES)[number];

export const BUCKET_VALUES = ['DAY', 'WEEK', 'MONTH'] as const;
export type Bucket = (typeof BUCKET_VALUES)[number];

export const DEFAULT_GROUP_BY: GroupBy = 'REASON';
export const DEFAULT_BUCKET: Bucket = 'DAY';

export interface DowntimeFilters {
  plant: string;
  equipmentGroup: string;
  equipment: string;
}

export const EMPTY_FILTERS: DowntimeFilters = { plant: '', equipmentGroup: '', equipment: '' };

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const readReference = (raw: string | null): string => {
  const value = raw ?? '';

  return isPositiveInteger(value) ? value : '';
};

export const readGroupBy = (raw: string | null): GroupBy =>
  GROUP_BY_VALUES.find((value) => value === raw) ?? DEFAULT_GROUP_BY;

export const readBucket = (raw: string | null): Bucket =>
  BUCKET_VALUES.find((value) => value === raw) ?? DEFAULT_BUCKET;

export const readFilters = (params: URLSearchParams): DowntimeFilters => ({
  plant: readReference(params.get('plant')),
  equipmentGroup: readReference(params.get('group')),
  equipment: readReference(params.get('equipment')),
});

export const toSearchParams = (
  period: { from: string; to: string },
  filters: DowntimeFilters,
  groupBy: GroupBy,
  bucket: Bucket,
): URLSearchParams => {
  const params = new URLSearchParams();

  if (period.from !== '') params.set('from', period.from);
  if (period.to !== '') params.set('to', period.to);
  if (filters.plant !== '') params.set('plant', filters.plant);
  if (filters.equipmentGroup !== '') params.set('group', filters.equipmentGroup);
  if (filters.equipment !== '') params.set('equipment', filters.equipment);
  if (groupBy !== DEFAULT_GROUP_BY) params.set('tab', groupBy);
  if (groupBy === 'PERIOD' && bucket !== DEFAULT_BUCKET) params.set('bucket', bucket);

  return params;
};

export const readPeriodParams = (params: URLSearchParams): { from: string; to: string } => ({
  from: params.get('from') ?? '',
  to: params.get('to') ?? '',
});

export interface DowntimeFilterQuery {
  plantId?: number;
  equipmentGroupId?: number;
  equipmentId?: number;
}

export const toFilterQuery = (filters: DowntimeFilters): DowntimeFilterQuery => ({
  ...(filters.plant === '' ? {} : { plantId: Number(filters.plant) }),
  ...(filters.equipmentGroup === '' ? {} : { equipmentGroupId: Number(filters.equipmentGroup) }),
  ...(filters.equipment === '' ? {} : { equipmentId: Number(filters.equipment) }),
});
