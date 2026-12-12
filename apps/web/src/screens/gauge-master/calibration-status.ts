import type { Equipment } from './types';

export type CalibrationStatus = 'notRequired' | 'never' | 'valid' | 'expired';

export type CalibrationJudgment =
  | { status: Extract<CalibrationStatus, 'notRequired' | 'never'>; days: null }
  | { status: Extract<CalibrationStatus, 'valid' | 'expired'>; days: number };

const toDayNumber = (isoDate: string): number | null => {
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);

  return Number.isNaN(parsed) ? null : Math.floor(parsed / 86_400_000);
};

export const judgeCalibration = (
  equipment: Pick<Equipment, 'calibrationRequired' | 'lastCalibrationDate' | 'calibrationDueDate'>,
  today: string,
): CalibrationJudgment => {
  if (!equipment.calibrationRequired) return { status: 'notRequired', days: null };

  const last = equipment.lastCalibrationDate;
  if (last === null || last === undefined || last === '') {
    return { status: 'never', days: null };
  }

  const due = equipment.calibrationDueDate;
  const dueDay = due === null || due === undefined || due === '' ? null : toDayNumber(due);
  const todayDay = toDayNumber(today);

  if (dueDay === null || todayDay === null) return { status: 'never', days: null };

  return dueDay >= todayDay
    ? { status: 'valid', days: dueDay - todayDay }
    : { status: 'expired', days: todayDay - dueDay };
};
