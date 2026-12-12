import { messages } from '@omf-mes/i18n';

import { convertedShots, type ConversionState } from './conversion';
import { COLLECTION_METHOD, type UsageDraft } from './types';

const t = messages.toolUsage;

const parsePositiveInt = (value: string): number | null => {
  const trimmed = value.trim();

  if (trimmed === '') return null;

  const parsed = Number(trimmed);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const parsePositiveNumber = (value: string): number | null => {
  const trimmed = value.trim();

  if (trimmed === '') return null;

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const incrementOf = (draft: UsageDraft, conversion: ConversionState): number | null => {
  if (draft.method === COLLECTION_METHOD.direct) return parsePositiveInt(draft.shotCount);

  if (conversion.kind !== 'ready') return null;

  const baseQty = parsePositiveNumber(draft.baseQty);

  if (baseQty === null) return null;

  const shots = convertedShots(baseQty, conversion.ratio);

  return shots > 0 ? shots : null;
};

export interface SaveGuard {
  hasTool: boolean;
  hasEntry: boolean;
  isOnline: boolean;
  isSaving: boolean;
  increment: number | null;
}

export const canSave = (guard: SaveGuard): boolean =>
  !guard.isSaving && guard.hasEntry && guard.isOnline && guard.hasTool && guard.increment !== null;

export const saveDisabledReason = (guard: SaveGuard): string | undefined => {
  if (guard.isSaving) return t.actionReasons.saving;
  if (!guard.hasEntry) return t.actionReasons.noEntry;
  if (!guard.isOnline) return t.actionReasons.offline;
  if (!guard.hasTool) return undefined;
  if (guard.increment === null) return t.actionReasons.noShot;

  return undefined;
};

export const hasInput = (draft: UsageDraft): boolean =>
  draft.shotCount.trim() !== '' || draft.baseQty.trim() !== '';

export const digitsOnly = (value: string): string =>
  value
    .replace(/[^0-9]/g, '')
    .replace(/^0+(?=\d)/u, '');

export const decimalOnly = (value: string): string => {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const [head, ...rest] = cleaned.split('.');
  const whole = (head ?? '').replace(/^0+(?=\d)/u, '');

  return rest.length === 0 ? whole : `${whole}.${rest.join('')}`;
};
