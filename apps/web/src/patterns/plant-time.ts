import {
  PLANT_TIME_ZONE,
  plantPartsAt,
  plantToday,
  type PlantDateTimeParts,
} from '@omf-mes/domain';

export { PLANT_TIME_ZONE, plantToday, type PlantDateTimeParts };

export const PLANT_UTC_OFFSET = '+07:00';

export const PLANT_UTC_OFFSET_MINUTES = 7 * 60;

const DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

export const toPlantDateTimeParts = (
  value: string | null | undefined,
): PlantDateTimeParts | null => {
  if (value === null || value === undefined) return null;

  const matched = DATE_TIME_PATTERN.exec(value.trim());
  if (matched === null) return null;

  const [, date = '', time = '', offset] = matched;
  if (offset === undefined) return { date, time };

  return plantPartsAt(new Date(value.trim()));
};

export const formatPlantDateTime = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);

  return parts === null ? null : `${parts.date} ${parts.time}`;
};

export const formatPlantShortDateTime = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  const [year = '', month = '', day = ''] = parts.date.split('-');

  return `${year.slice(-2)}.${month}.${day} ${parts.time}`;
};

export const formatPlantShortDate = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  const [year = '', month = '', day = ''] = parts.date.split('-');

  return `${year.slice(-2)}.${month}.${day}`;
};

const clockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PLANT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export const formatPlantClock = (at: Date): string => clockFormatter.format(at);

export const plantNowLocal = (now: Date = new Date()): string => {
  const parts = toPlantDateTimeParts(now.toISOString());

  return parts === null ? now.toISOString().slice(0, 16) : `${parts.date}T${parts.time}`;
};
