import type { UserDataScope } from './types';

export interface DataScopeItemPayload {
  businessUnitId: number | null;
  plantId: number | null;
}

export interface DataScopeDraft {
  draftId: string;
  businessUnitId: string;
  plantId: string;
}

const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const toDataScopeDrafts = (items: readonly UserDataScope[]): DataScopeDraft[] =>
  items.map((item) => ({
    draftId: `saved:${String(item.userDataScopeId)}`,
    businessUnitId: optionalNumberToText(item.businessUnitId),
    plantId: optionalNumberToText(item.plantId),
  }));

let newDraftSequence = 0;

export const createDataScopeDraft = (): DataScopeDraft => {
  newDraftSequence += 1;

  return { draftId: `new:${String(newDraftSequence)}`, businessUnitId: '', plantId: '' };
};

export const upsertDataScopeDraft = (
  drafts: readonly DataScopeDraft[],
  draft: DataScopeDraft,
): DataScopeDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const removeDataScopeDraft = (
  drafts: readonly DataScopeDraft[],
  draftId: string,
): DataScopeDraft[] => drafts.filter((draft) => draft.draftId !== draftId);

export const duplicateKeyOf = (draft: DataScopeDraft): string => {
  const businessUnit = draft.businessUnitId === '' ? '0' : draft.businessUnitId;
  const plant = draft.plantId === '' ? '0' : draft.plantId;

  return `${businessUnit}#${plant}`;
};

const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

export const toDataScopesPayload = (drafts: readonly DataScopeDraft[]): DataScopeItemPayload[] =>
  drafts.map((draft) => ({
    businessUnitId: textToOptionalNumber(draft.businessUnitId),
    plantId: textToOptionalNumber(draft.plantId),
  }));

const isSameDraft = (a: DataScopeDraft, b: DataScopeDraft | undefined): boolean =>
  b !== undefined &&
  a.draftId === b.draftId &&
  a.businessUnitId === b.businessUnitId &&
  a.plantId === b.plantId;

export const isSameDataScopeDrafts = (
  a: readonly DataScopeDraft[],
  b: readonly DataScopeDraft[],
): boolean => a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));
