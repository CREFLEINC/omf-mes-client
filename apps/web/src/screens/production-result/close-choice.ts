import type { components } from '@omf-mes/api-client';

type WorkOrderClose = components['schemas']['WorkOrderClose'];

export type CloseJudgment = 'UNDER' | 'NORMAL' | 'OVER';
export type Disposition = NonNullable<WorkOrderClose['remainderDispositionCode']>;

export const DIRECT_REASON = 'OTHER';
export const SHIFT_END_REASON = 'SHIFT_END';
const OVER_PRODUCTION_REASON = 'OVER_PRODUCTION';

export interface CloseChoice {
  disposition: Disposition;
  reasonCode: string | null;
  remarks: string;
}

export const needsCloseReason = (judgment: CloseJudgment | null): boolean =>
  judgment === 'UNDER' || judgment === 'OVER';

export const closeReasonProblem = (
  judgment: CloseJudgment | null,
  choice: Pick<CloseChoice, 'reasonCode' | 'remarks'>,
): 'reason' | 'directReason' | null => {
  if (!needsCloseReason(judgment)) return null;
  if (choice.reasonCode === null) return 'reason';

  return choice.reasonCode === DIRECT_REASON && choice.remarks.trim() === ''
    ? 'directReason'
    : null;
};

export const closeBodyOf = (
  judgment: CloseJudgment | null,
  choice: CloseChoice,
): WorkOrderClose | null => {
  if (judgment === null || closeReasonProblem(judgment, choice) !== null) return null;
  if (judgment === 'NORMAL') return {};

  const remarks = choice.remarks.trim();
  const keepsRemarks =
    remarks !== '' &&
    (choice.reasonCode === DIRECT_REASON ||
      (judgment === 'UNDER' && choice.disposition === 'WRITE_OFF'));

  return {
    ...(judgment === 'UNDER' ? { remainderDispositionCode: choice.disposition } : {}),
    reasonCode: choice.reasonCode ?? '',
    ...(keepsRemarks ? { remarks } : {}),
  };
};

export const defaultCloseReason = ({
  judgment,
  saved,
  suggested,
  isHandingOver,
  listed,
}: {
  judgment: CloseJudgment | null;
  saved: string | null;
  suggested: string | null;
  isHandingOver: boolean;
  listed: readonly string[];
}): { code: string | null; isSuggested: boolean } => {
  const isListed = (code: string | null): code is string => code !== null && listed.includes(code);
  if (isListed(saved)) return { code: saved, isSuggested: false };
  if (judgment === 'UNDER' && isHandingOver && isListed(SHIFT_END_REASON))
    return { code: SHIFT_END_REASON, isSuggested: false };

  const fitted =
    judgment === 'OVER'
      ? OVER_PRODUCTION_REASON
      : suggested === OVER_PRODUCTION_REASON
        ? null
        : suggested;

  return isListed(fitted)
    ? { code: fitted, isSuggested: true }
    : { code: null, isSuggested: false };
};

export const projectedJudgment = (goodQty: number, orderQty: number): CloseJudgment =>
  goodQty < orderQty ? 'UNDER' : goodQty > orderQty ? 'OVER' : 'NORMAL';
