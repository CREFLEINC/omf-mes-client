import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import { dotDate } from './board-period';
import { HOUR } from './plan-timeline';

const MAX_TICKS = 9;

export const clockText = (value: string | null): string => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? '' : `${dotDate(parts.date)} ${parts.time}`;
};

export const timeScaleOf = (times: readonly number[]) => {
  const from = Math.floor(Math.min(...times) / HOUR) * HOUR;
  const to = Math.ceil(Math.max(...times) / HOUR + 1) * HOUR;
  const hours = (to - from) / HOUR;
  const step = Math.max(1, Math.ceil(hours / MAX_TICKS));
  const dayOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
  return {
    at: (seconds: number) => `${((seconds - from) / (to - from)) * 100}%`,
    width: (start: number, end: number) => `${((end - start) / (to - from)) * 100}%`,
    ticks: Array.from({ length: Math.ceil(hours / step) }, (_, index) => {
      const seconds = from + index * step * HOUR;
      const day = dayOf(seconds);
      const isNewDay = index === 0 || day !== dayOf(seconds - step * HOUR);
      const hour = messages.erpWoPlanning.sequence.hour(
        new Date(seconds * 1000).toISOString().slice(11, 13),
      );
      return { seconds, label: isNewDay ? `${dotDate(day)} ${hour}` : hour };
    }),
  };
};
