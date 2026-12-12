import { messages } from '@omf-mes/i18n';

import type { StatusWord } from '../../patterns/status-words';

export type VersionScreenStatus = 'draft' | 'confirmed' | 'obsolete';

export const VERSION_STATUS_WORDS: Record<VersionScreenStatus, StatusWord> = {
  draft: 'Draft',
  confirmed: 'Final',
  obsolete: 'Off',
};

export type VersionStatusTone = 'success' | 'info' | 'idle';

export interface VersionStatusView {
  status: VersionScreenStatus;
  label: string;
  tone: VersionStatusTone;
  isEditable: boolean;
  isRecognized: boolean;
}

const CONFIRMED_CODES: readonly string[] = ['CONFIRMED', '확정'];
const OBSOLETE_CODES: readonly string[] = ['OBSOLETE', '폐기'];
const DRAFT_CODES: readonly string[] = ['DRAFT', '작성중'];

const t = messages.inspectionStandard.values;

export const resolveVersionStatus = (statusCode: string): VersionStatusView => {
  const trimmed = statusCode.trim();
  const normalized = trimmed.toUpperCase();

  if (CONFIRMED_CODES.includes(normalized)) {
    return {
      status: 'confirmed',
      label: t.confirmed,
      tone: 'success',
      isEditable: false,
      isRecognized: true,
    };
  }

  if (OBSOLETE_CODES.includes(normalized)) {
    return {
      status: 'obsolete',
      label: t.obsolete,
      tone: 'idle',
      isEditable: false,
      isRecognized: true,
    };
  }

  if (DRAFT_CODES.includes(normalized)) {
    return {
      status: 'draft',
      label: t.draft,
      tone: 'info',
      isEditable: true,
      isRecognized: true,
    };
  }

  return {
    status: 'draft',
    label: trimmed === '' ? t.draft : trimmed,
    tone: 'idle',
    isEditable: true,
    isRecognized: false,
  };
};

export const hasConfirmedOn = (
  versions: readonly { statusCode: string; effectiveFrom: string; effectiveTo?: string | null }[],
  today: string,
): boolean =>
  versions.some(
    (version) =>
      resolveVersionStatus(version.statusCode).status === 'confirmed' &&
      version.effectiveFrom.slice(0, 10) <= today &&
      (version.effectiveTo == null || version.effectiveTo.slice(0, 10) >= today),
  );
