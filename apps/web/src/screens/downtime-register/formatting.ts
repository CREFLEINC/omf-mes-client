
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';

export const toClockLabel = (isoText: string): string | null => {
  const at = new Date(isoText);
  if (Number.isNaN(at.getTime())) return null;

  return toPlantDateTimeParts(at.toISOString())?.time ?? null;
};

export const toDurationLabel = (minutes: number): string => {
  if (minutes < 0) return messages.downtimeRegister.today.durationInvalid;

  const whole = Math.trunc(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;

  const { duration } = messages.downtimeSummary;

  return hours === 0
    ? duration.minutesOnly(String(rest))
    : duration.hoursMinutes(String(hours), String(rest));
};

export const toRangeLabel = (startedAt: string, endedAt: string | null): string => {
  const from = toClockLabel(startedAt) ?? startedAt;
  if (endedAt === null) return `${from}~`;

  return `${from}~${toClockLabel(endedAt) ?? endedAt}`;
};
