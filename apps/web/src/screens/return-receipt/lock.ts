import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type CheckTone = 'idle' | 'error' | 'warning' | 'ready';

export interface Check {
  tone: CheckTone;
  text: string;
  items: string[];
  canSubmit: boolean;
  isUncertain: boolean;
}

export const isUncertainOutcome = (error: ApiError | null): boolean =>
  error !== null && (error.kind === 'network' || (error.kind === 'http' && error.status >= 500));

export interface CheckInput {
  isDirect: boolean;
  isCancelled: boolean;
  lineCount: number;
  activeLineCount: number;
  totalText: string | null;
  lineErrors: readonly { lineNo: number; reason: string }[];
  warehouse: { code: string; isDefect: boolean } | null;
  locationCode: string | null;
  needsReason: boolean;
  isSaving: boolean;
  writeError: ApiError | null;
}

const blocked = (tone: CheckTone, text: string, items: string[] = []): Check => ({
  tone,
  text,
  items,
  canSubmit: false,
  isUncertain: false,
});

export const toCheck = (input: CheckInput): Check => {
  const t = messages.returnReceipt;

  if (isUncertainOutcome(input.writeError)) {
    return { ...blocked('error', t.check.uncertain), isUncertain: true };
  }
  if (input.isSaving) return blocked('idle', t.check.saving);
  if (input.isCancelled) return blocked('error', t.target.cancelled);
  if (input.lineCount === 0) {
    return blocked('idle', input.isDirect ? t.check.noLotYet : t.check.noLines);
  }
  const firstError = input.lineErrors[0];
  if (firstError !== undefined) {
    return blocked('error', t.check.lineErrors(input.lineErrors.length), [
      t.check.lineError(firstError.lineNo, firstError.reason),
    ]);
  }
  if (input.activeLineCount === 0) return blocked('idle', t.check.noQty);
  if (input.warehouse === null) return blocked('idle', t.check.noWarehouse);
  if (input.locationCode === null) return blocked('idle', t.check.noLocation);
  if (input.needsReason) return blocked('idle', t.check.noReason);

  return {
    tone: input.warehouse.isDefect ? 'ready' : 'warning',
    text: t.check.ready(input.activeLineCount),
    items: [
      ...(input.totalText === null ? [] : [input.totalText]),
      `${input.warehouse.code} › ${input.locationCode}`,
      ...(input.warehouse.isDefect ? [] : [t.check.notDefect]),
      t.check.hold,
    ],
    canSubmit: true,
    isUncertain: false,
  };
};
