import { plantToday } from '../../patterns/plant-time';

export const LOCATION_LINE_PAGE_SIZE = 200;

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

export const toBusinessDate = (at: Date): string => plantToday(at);

const toLocalDate = (at: Date): string =>
  `${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)}`;

export const toOccurredAt = (at: Date): string =>
  `${toLocalDate(at)}T${pad(at.getHours(), 2)}:${pad(at.getMinutes(), 2)}:` +
  `${pad(at.getSeconds(), 2)}${offsetText(at)}`;
