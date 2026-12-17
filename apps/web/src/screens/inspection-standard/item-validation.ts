import { messages } from '@omf-mes/i18n';

import type { ItemDraft } from './types';

const t = messages.inspectionStandard.validation;

export const ITEM_FORM_FIELDS: readonly string[] = [
  'inspectionItemCode',
  'inspectionItemName',
  'dataTypeCode',
  'xrfMaterialId',
  'uomId',
  'targetValue',
  'lowerLimit',
  'upperLimit',
  'measurementCount',
  'inspectionMethodCode',
  'defaultInspectionEquipmentId',
];

const isBlank = (value: string): boolean => value === '';

const POSITIVE_INTEGER = /^\d+$/;

export const NUMERIC_DATA_TYPE = 'NUMERIC';

export const XRF_DATA_TYPE = 'XRF';

export const validateItemDraft = (
  draft: ItemDraft,
  siblings: ItemDraft[],
): Record<string, string> => {
  const errors: Record<string, string> = {};

  const code = draft.inspectionItemCode.trim();

  if (
    code !== '' &&
    siblings.some(
      (sibling) => sibling.draftId !== draft.draftId && sibling.inspectionItemCode.trim() === code,
    )
  ) {
    errors.inspectionItemCode = t.itemCodeDuplicated;
  }

  if (draft.inspectionItemName.trim() === '') {
    errors.inspectionItemName = t.required;
  }

  if (isBlank(draft.dataTypeCode)) {
    errors.dataTypeCode = t.required;
  }

  if (draft.dataTypeCode === NUMERIC_DATA_TYPE && isBlank(draft.uomId)) {
    errors.uomId = t.required;
  }

  if (draft.dataTypeCode === XRF_DATA_TYPE && isBlank(draft.xrfMaterialId)) {
    errors.xrfMaterialId = t.required;
  }

  if (!isBlank(draft.lowerLimit) && !isBlank(draft.upperLimit)) {
    const lower = Number(draft.lowerLimit);
    const upper = Number(draft.upperLimit);

    if (Number.isFinite(lower) && Number.isFinite(upper) && upper < lower) {
      errors.lowerLimit = t.limitsReversed;
      errors.upperLimit = t.limitsReversed;
    }
  }

  if (isBlank(draft.measurementCount)) {
    errors.measurementCount = t.required;
  } else if (
    !POSITIVE_INTEGER.test(draft.measurementCount.trim()) ||
    Number(draft.measurementCount) < 1
  ) {
    errors.measurementCount = t.measurementCountInvalid;
  }

  return errors;
};

export const warnItemDraft = (draft: ItemDraft): Record<string, string> => {
  if (isBlank(draft.targetValue)) return {};

  const target = Number(draft.targetValue);

  if (!Number.isFinite(target)) return {};

  const belowLower = !isBlank(draft.lowerLimit) && target < Number(draft.lowerLimit);
  const aboveUpper = !isBlank(draft.upperLimit) && target > Number(draft.upperLimit);

  return belowLower || aboveUpper ? { targetValue: t.targetOutOfRange } : {};
};

export const hasInvalidItemDraft = (drafts: ItemDraft[]): boolean =>
  drafts.some((draft) => Object.keys(validateItemDraft(draft, drafts)).length > 0);
