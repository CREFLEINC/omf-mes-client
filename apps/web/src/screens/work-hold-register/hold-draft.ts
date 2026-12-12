import type { HoldReason } from './reason-options';

export interface HoldDraft {
  reasonCode: string | null;
  remarks: string;
}

export const EMPTY_HOLD_DRAFT: HoldDraft = { reasonCode: null, remarks: '' };

export type HoldDraftError = 'reasonRequired' | 'reasonUnknown';

export const validateHoldDraft = (
  draft: HoldDraft,
  reasons: readonly HoldReason[],
): HoldDraftError | null => {
  if (draft.reasonCode === null || draft.reasonCode === '') return 'reasonRequired';

  const known = reasons.some((reason) => reason.code === draft.reasonCode);

  return known ? null : 'reasonUnknown';
};
