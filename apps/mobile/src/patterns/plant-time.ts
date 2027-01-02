import {
  PLANT_TIME_ZONE,
  plantPartsAt,
  plantToday,
  type PlantDateTimeParts,
} from '@omf-mes/domain';

export { PLANT_TIME_ZONE, plantToday, type PlantDateTimeParts };

export const toPlantParts = (value: string | Date | null | undefined): PlantDateTimeParts | null =>
  value === null || value === undefined
    ? null
    : plantPartsAt(value instanceof Date ? value : new Date(value));

export const plantClock = (value: string | null | undefined): string =>
  toPlantParts(value)?.time ?? '';

export const plantMonthDay = (value: string | null | undefined): string =>
  toPlantParts(value)?.date.slice(5) ?? '';

export const plantShortDateTime = (value: string | null | undefined): string => {
  const parts = toPlantParts(value);

  return parts === null ? (value ?? '') : `${parts.date.slice(5)} ${parts.time}`;
};

export const plantDateTime = (value: string | null | undefined): string => {
  const parts = toPlantParts(value);

  return parts === null ? (value ?? '') : `${parts.date} ${parts.time}`;
};

const dayNumberOf = (day: string): number =>
  Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) /
  86_400_000;

export const daysSince = (day: string, today: string): number =>
  Math.max(0, dayNumberOf(today) - dayNumberOf(day));
