export const PLANT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export const PLANT_UTC_OFFSET = '+07:00';

export const PLANT_UTC_OFFSET_MINUTES = 7 * 60;

const DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLANT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface PlantDateTimeParts {
  date: string;
  time: string;
}

export const toPlantDateTimeParts = (
  value: string | null | undefined,
): PlantDateTimeParts | null => {
  if (value === null || value === undefined) return null;

  const matched = DATE_TIME_PATTERN.exec(value.trim());
  if (matched === null) return null;

  const [, date = '', time = '', offset] = matched;
  if (offset === undefined) return { date, time };

  const instant = new Date(value.trim());
  if (Number.isNaN(instant.getTime())) return null;

  const parts = formatter.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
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

export const plantToday = (now: Date = new Date()): string =>
  toPlantDateTimeParts(now.toISOString())?.date ?? now.toISOString().slice(0, 10);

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
