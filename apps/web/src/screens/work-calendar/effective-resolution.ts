import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type WorkCalendarEffectiveResponse = components['schemas']['WorkCalendarEffectiveResponse'];
export type WorkCalendarResolutionStep = components['schemas']['WorkCalendarResolutionStep'];

const t = messages.workCalendar.effective;

export const resolutionSummary = (
  effective: WorkCalendarEffectiveResponse,
  levelLabel: (levelCode: string) => string,
): string => {
  const code = effective.calendarCode;

  if (code === null || code === undefined || code.trim() === '') return t.none;

  const level = effective.resolvedFromLevelCode;

  if (level === null || level === undefined || level.trim() === '') return t.unknownLevel;

  return t.follows(code, levelLabel(level));
};

export const levelLabel = (levelCode: string): string => {
  if (levelCode === 'EQUIPMENT_GROUP') return t.levels.equipmentGroup;
  if (levelCode === 'PLANT') return t.levels.plant;

  return levelCode;
};

export const stepNote = (step: WorkCalendarResolutionStep): string =>
  step.hasApplication ? t.hasApplication : t.noApplication;
