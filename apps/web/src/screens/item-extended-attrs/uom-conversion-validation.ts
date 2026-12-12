import { messages } from '@omf-mes/i18n';

import { duplicateKeyOf, type UomConversionDraft } from './uom-conversion-draft';

const t = messages.itemExtendedAttrs.uomConversion.validation;

const isNumeric = (value: string): boolean => value.trim() !== '' && !Number.isNaN(Number(value));

export const validateUomConversionDraft = (
  draft: UomConversionDraft,
  others: readonly UomConversionDraft[],
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (draft.fromUomId === '') errors.fromUomId = t.required;
  if (draft.toUomId === '') errors.toUomId = t.required;
  if (draft.effectiveFrom === '') errors.effectiveFrom = t.required;

  if (draft.conversionRate.trim() === '') {
    errors.conversionRate = t.required;
  } else if (!isNumeric(draft.conversionRate) || Number(draft.conversionRate) <= 0) {
    errors.conversionRate = t.conversionRateInvalid;
  }

  if (draft.fromUomId !== '' && draft.fromUomId === draft.toUomId && errors.toUomId === undefined) {
    errors.toUomId = t.sameUom;
  }

  if (
    draft.effectiveFrom !== '' &&
    draft.effectiveTo !== '' &&
    draft.effectiveTo < draft.effectiveFrom
  ) {
    errors.effectiveFrom = t.validRangeReversed;
    errors.effectiveTo = t.validRangeReversed;
  }

  if (errors.fromUomId === undefined && errors.toUomId === undefined) {
    const key = duplicateKeyOf(draft);
    const isDuplicate = others.some(
      (other) => other.draftId !== draft.draftId && duplicateKeyOf(other) === key,
    );

    if (isDuplicate) errors.fromUomId = t.duplicateKey;
  }

  return errors;
};

export const duplicateDraftIds = (drafts: readonly UomConversionDraft[]): Set<string> => {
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
