import { messages } from '@omf-mes/i18n';

import { planWeek, shiftPlanDate } from './plan-view-model';

const t = messages.erpWoPlanning.period;

export type BoardUnit = 'week' | 'month';

const ymd = (date: string) => ({
  year: Number(date.slice(0, 4)),
  month: Number(date.slice(5, 7)),
  day: Number(date.slice(8, 10)),
});

export const planMonth = (date: string): string[] => {
  if (shiftPlanDate(date, 0) === '') return [];
  const month = date.slice(0, 7);
  const dates: string[] = [];
  for (let day = `${month}-01`; day.slice(0, 7) === month; day = shiftPlanDate(day, 1))
    dates.push(day);
  return dates;
};

export const shiftPlanMonth = (date: string, months: number): string => {
  const { year, month } = ymd(date);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
};

export const weekLabel = (monday: string, shownMonth?: string): string => {
  const thursday = shiftPlanDate(monday, 3);
  const { month, day } = ymd(thursday);
  const nth = Math.ceil(day / 7);
  return shownMonth !== undefined && thursday.slice(0, 7) === shownMonth.slice(0, 7)
    ? t.week(nth)
    : t.monthWeek(month, nth);
};

export const monthLabel = (date: string): string => {
  const { year, month } = ymd(date);
  return t.month(year, month);
};

export const dotDate = (date: string): string => `${date.slice(5, 7)}.${date.slice(8, 10)}`;

export const weeksOf = (dates: readonly string[]): { monday: string; dates: string[] }[] => {
  const weeks: { monday: string; dates: string[] }[] = [];
  for (const date of dates) {
    const monday = planWeek(date)[0] ?? date;
    const last = weeks.at(-1);
    if (last?.monday === monday) last.dates.push(date);
    else weeks.push({ monday, dates: [date] });
  }
  return weeks;
};

export const compactQty = (value: number): string => {
  if (value < 10) return String(Number(value.toFixed(1)));
  if (value < 999.5) return String(Math.round(value));
  if (value < 9950) return `${Number((value / 1000).toFixed(1))}k`;
  return `${Math.round(value / 1000)}k`;
};
