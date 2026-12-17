import type { components, InspectionItemSpecUpsertForward } from '@omf-mes/api-client';

import { XRF_DATA_TYPE } from './item-validation';
import type { InspectionItemSpec, ItemDraft } from './types';

type InspectionItemSpecUpsert = InspectionItemSpecUpsertForward;

const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

const optionalText = (value: string): string | null => (value === '' ? null : value);

export const toItemDrafts = (items: InspectionItemSpec[]): ItemDraft[] =>
  items.map((item) => ({
    draftId: `saved:${String(item.inspectionItemSpecId)}`,
    inspectionItemSpecId: item.inspectionItemSpecId,
    inspectionItemCode: item.inspectionItemCode,
    inspectionItemName: item.inspectionItemName,
    dataTypeCode: item.dataTypeCode,
    xrfMaterialId: optionalNumberToText(item.xrfMaterialId),
    uomId: optionalNumberToText(item.uomId),
    targetValue: optionalNumberToText(item.targetValue),
    lowerLimit: optionalNumberToText(item.lowerLimit),
    upperLimit: optionalNumberToText(item.upperLimit),
    measurementCount: String(item.measurementCount),
    inspectionMethodCode: item.inspectionMethodCode ?? '',
    defaultInspectionEquipmentId: optionalNumberToText(item.defaultInspectionEquipmentId),
    requiredFlag: item.requiredFlag,
    automaticJudgment: item.automaticJudgment,
  }));

let newDraftSequence = 0;

export const createItemDraft = (): ItemDraft => {
  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    inspectionItemSpecId: null,
    inspectionItemCode: '',
    inspectionItemName: '',
    dataTypeCode: '',
    xrfMaterialId: '',
    uomId: '',
    targetValue: '',
    lowerLimit: '',
    upperLimit: '',
    measurementCount: '1',
    inspectionMethodCode: '',
    defaultInspectionEquipmentId: '',
    requiredFlag: false,
    automaticJudgment: true,
  };
};

export const moveItemDraft = (drafts: ItemDraft[], from: number, to: number): ItemDraft[] => {
  const isOutOfRange =
    from < 0 || from >= drafts.length || to < 0 || to >= drafts.length || from === to;

  if (isOutOfRange) return drafts;

  const next = [...drafts];
  const [moved] = next.splice(from, 1);

  if (moved === undefined) return drafts;

  next.splice(to, 0, moved);

  return next;
};

export const removeItemDraft = (drafts: ItemDraft[], draftId: string): ItemDraft[] =>
  drafts.filter((draft) => draft.draftId !== draftId);

export const upsertItemDraft = (drafts: ItemDraft[], draft: ItemDraft): ItemDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const toItemsPayload = (
  inspectionPlanVersionId: number,
  drafts: ItemDraft[],
): InspectionItemSpecUpsert[] =>
  drafts.map((draft, index) => ({
    ...(draft.inspectionItemSpecId === null
      ? {}
      : { inspectionItemSpecId: draft.inspectionItemSpecId }),
    inspectionPlanVersionId,
    sequenceNo: index + 1,
    ...(draft.inspectionItemCode.trim() === ''
      ? {}
      : { inspectionItemCode: draft.inspectionItemCode.trim() }),
    inspectionItemName: draft.inspectionItemName.trim(),
    dataTypeCode: draft.dataTypeCode,
    ...(draft.dataTypeCode === XRF_DATA_TYPE
      ? { xrfMaterialId: textToOptionalNumber(draft.xrfMaterialId) }
      : {}),
    uomId: textToOptionalNumber(draft.uomId),
    targetValue: textToOptionalNumber(draft.targetValue),
    lowerLimit: textToOptionalNumber(draft.lowerLimit),
    upperLimit: textToOptionalNumber(draft.upperLimit),
    measurementCount: Number(draft.measurementCount),
    inspectionMethodCode: optionalText(draft.inspectionMethodCode),
    defaultInspectionEquipmentId: textToOptionalNumber(draft.defaultInspectionEquipmentId),
    requiredFlag: draft.requiredFlag,
    automaticJudgment: draft.automaticJudgment,
  }));

const isSameItemDraft = (a: ItemDraft, b: ItemDraft | undefined): boolean =>
  b !== undefined && (Object.keys(a) as (keyof ItemDraft)[]).every((key) => a[key] === b[key]);

export const isSameItemDrafts = (a: ItemDraft[], b: ItemDraft[]): boolean =>
  a.length === b.length && a.every((draft, index) => isSameItemDraft(draft, b[index]));
