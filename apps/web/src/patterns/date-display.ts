
const pad2 = (value: number): string => String(value).padStart(2, '0');

export const formatLocalDateTime = (at: Date | number): string => {
  const date = typeof at === 'number' ? new Date(at) : at;

  return (
    `${String(date.getFullYear()).padStart(4, '0')}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    ` ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  );
};

export const formatDateRange = (from: string, to: string): string => `${from} ~ ${to}`;

export const formatShortDate = (date: string): string => {
  const match = /^\d{2}(\d{2})-(\d{2})-(\d{2})$/.exec(date);
  return match === null ? date : `${match[1]}.${match[2]}.${match[3]}`;
};

export const shortenDatesIn = (text: string): string =>
  text.replace(/\b\d{2}(\d{2})-(\d{2})-(\d{2})\b/g, '$1.$2.$3');

export const formatTimeOfDay = (value: string): string =>
  /^(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value)?.[1] ?? value;
