import type { InspectionSheetJudgment, InspectionSheetStep } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

const t = messages.inspectionSheetEntry.step;

export type Judgments = Readonly<Record<number, InspectionSheetJudgment>>;

export const savedJudgments = (step: InspectionSheetStep): Judgments =>
  Object.fromEntries(
    step.items
      .filter((item) => item.judgmentCode !== null)
      .map((item) => [
        item.inspectionSheetTemplateItemId,
        item.judgmentCode as InspectionSheetJudgment,
      ]),
  );

export const firstFromItems = (
  step: InspectionSheetStep,
  judgments: Judgments,
): InspectionSheetJudgment | null => {
  if (step.items.length === 0) return null;
  const full = step.items.filter((item) => item.methodCode === 'FULL');
  if (full.some((item) => judgments[item.inspectionSheetTemplateItemId] === undefined)) return null;
  return step.items.some((item) => judgments[item.inspectionSheetTemplateItemId] === 'NG')
    ? 'NG'
    : 'OK';
};

export const fullProgress = (
  step: InspectionSheetStep,
  judgments: Judgments,
): { done: number; total: number } => {
  const full = step.items.filter((item) => item.methodCode === 'FULL');
  return {
    done: full.filter((item) => judgments[item.inspectionSheetTemplateItemId] !== undefined).length,
    total: full.length,
  };
};

export type StepSave =
  | { mode: 'final'; first: InspectionSheetJudgment }
  | { mode: 'draft' }
  | { mode: 'blocked'; reason: string };

export const stepSave = (
  step: InspectionSheetStep,
  judgments: Judgments,
  manualFirst: InspectionSheetJudgment | null,
): StepSave => {
  if (step.items.length === 0) {
    return manualFirst === null
      ? { mode: 'blocked', reason: t.blocked.first }
      : { mode: 'final', first: manualFirst };
  }
  const first = firstFromItems(step, judgments);
  if (first !== null) return { mode: 'final', first };
  if (step.result !== null) return { mode: 'blocked', reason: t.blocked.fullItems };
  return { mode: 'draft' };
};

export const sameJudgments = (a: Judgments, b: Judgments): boolean => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((key) => a[Number(key)] === b[Number(key)])
  );
};
