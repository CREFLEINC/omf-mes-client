export const PLANT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export interface PlantDateTimeParts {
  date: string;
  time: string;
}

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLANT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const plantPartsAt = (at: Date): PlantDateTimeParts | null => {
  if (Number.isNaN(at.getTime())) return null;

  const parts = formatter.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
};

export const plantToday = (now: Date = new Date()): string =>
  plantPartsAt(now)?.date ?? now.toISOString().slice(0, 10);
