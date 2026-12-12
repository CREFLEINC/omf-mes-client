import { messages } from '@omf-mes/i18n';

import { duplicateKeyOf, type QualificationDraft } from './qualification-draft';

const t = messages.commonCode.qualification.validation;

const CERTIFICATE_NO_MAX = 100;

export const QUALIFICATION_FORM_FIELDS: readonly string[] = [
  'processId',
  'certificateNo',
  'validFrom',
  'validTo',
];

export const validateQualificationDraft = (
  draft: QualificationDraft,
  others: readonly QualificationDraft[],
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (draft.validFrom === '') {
    errors.validFrom = t.required;
  }

  if (draft.certificateNo.trim().length > CERTIFICATE_NO_MAX) {
    errors.certificateNo = t.certificateNoTooLong;
  }

  if (draft.validFrom !== '' && draft.validTo !== '' && draft.validTo < draft.validFrom) {
    errors.validFrom = t.validRangeReversed;
    errors.validTo = t.validRangeReversed;
  }

  const key = duplicateKeyOf(draft);
  const isDuplicate = others.some(
    (other) => other.draftId !== draft.draftId && duplicateKeyOf(other) === key,
  );

  if (isDuplicate) errors.processId = t.duplicatePair;

  return errors;
};

export const duplicateDraftIds = (drafts: readonly QualificationDraft[]): Set<string> => {
  const byKey = new Map<string, string[]>();

  for (const draft of drafts) {
    const key = duplicateKeyOf(draft);
    const ids = byKey.get(key);

    if (ids === undefined) {
      byKey.set(key, [draft.draftId]);
    } else {
      ids.push(draft.draftId);
    }
  }

  const duplicates = new Set<string>();

  for (const ids of byKey.values()) {
    if (ids.length > 1) {
      for (const id of ids) duplicates.add(id);
    }
  }

  return duplicates;
};
