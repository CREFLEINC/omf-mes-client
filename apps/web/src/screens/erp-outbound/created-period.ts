import type { PeriodInput } from '../integration-sync/period';

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const formatDate = (date: Date): string =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;

export type CreatedPreset = 'week' | 'month';

export const presetPeriod = (preset: CreatedPreset, today: Date): PeriodInput => {
  const from =
    preset === 'week'
      ?
        new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)
      :
        new Date(
          today.getFullYear(),
          today.getMonth() - 1,
          Math.min(today.getDate(), new Date(today.getFullYear(), today.getMonth(), 0).getDate()) +
            1,
        );

  return { from: formatDate(from), to: formatDate(today) };
};

export const presetOf = (period: PeriodInput | null, today: Date): CreatedPreset | null => {
  if (period === null) return null;
  const same = (preset: CreatedPreset) => {
    const candidate = presetPeriod(preset, today);
    return candidate.from === period.from && candidate.to === period.to;
  };

  return same('week') ? 'week' : same('month') ? 'month' : null;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const readCreatedPeriod = (params: URLSearchParams): PeriodInput | null => {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';

  return DATE_PATTERN.test(from) && DATE_PATTERN.test(to) && from <= to ? { from, to } : null;
};
