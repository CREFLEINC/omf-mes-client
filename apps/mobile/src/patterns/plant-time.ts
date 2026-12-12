export const PLANT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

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

export const toPlantParts = (
  value: string | Date | null | undefined,
): PlantDateTimeParts | null => {
  if (value === null || value === undefined) return null;

  const at = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(at.getTime())) return null;

  const parts = formatter.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
};

export const plantClock = (value: string | null | undefined): string =>
  toPlantParts(value)?.time ?? '';

export const plantShortDateTime = (value: string | null | undefined): string => {
  const parts = toPlantParts(value);

  return parts === null ? (value ?? '') : `${parts.date.slice(5)} ${parts.time}`;
};

export const plantDateTime = (value: string | null | undefined): string => {
  const parts = toPlantParts(value);

  return parts === null ? (value ?? '') : `${parts.date} ${parts.time}`;
};

export const plantToday = (now: Date = new Date()): string =>
  toPlantParts(now)?.date ?? now.toISOString().slice(0, 10);
