import type { components } from '@omf-mes/api-client';

import { toDecimalText } from './decimal-text';

type ItemUomConversion = components['schemas']['ItemUomConversion'];

export interface UomConversionItemPayload {
  fromUomId: number;
  toUomId: number;
  conversionRate: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface UomConversionDraft {
  draftId: string;
  fromUomId: string;
  toUomId: string;
  conversionRate: string;
  effectiveFrom: string;
  effectiveTo: string;
}

const optionalText = (value: string | null | undefined): string => value ?? '';

export const toUomConversionDrafts = (items: readonly ItemUomConversion[]): UomConversionDraft[] =>
  items.map((item) => ({
    draftId: `saved:${String(item.itemUomConversionId)}`,
    fromUomId: String(item.fromUomId),
    toUomId: String(item.toUomId),
    conversionRate: toDecimalText(item.conversionRate),
    effectiveFrom: item.effectiveFrom,
    effectiveTo: optionalText(item.effectiveTo),
  }));

let newDraftSequence = 0;

export const createUomConversionDraft = (): UomConversionDraft => {
  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    fromUomId: '',
    toUomId: '',
    conversionRate: '',
    effectiveFrom: '',
    effectiveTo: '',
  };
};

export const upsertUomConversionDraft = (
  drafts: UomConversionDraft[],
  draft: UomConversionDraft,
): UomConversionDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const removeUomConversionDraft = (
  drafts: UomConversionDraft[],
  draftId: string,
): UomConversionDraft[] => drafts.filter((draft) => draft.draftId !== draftId);

const textToOptionalText = (value: string): string | null =>
  value.trim() === '' ? null : value.trim();

export const toUomConversionsPayload = (
  drafts: readonly UomConversionDraft[],
): UomConversionItemPayload[] =>
  drafts.map((draft) => ({
    fromUomId: Number(draft.fromUomId),
    toUomId: Number(draft.toUomId),
    conversionRate: Number(draft.conversionRate),
    effectiveFrom: draft.effectiveFrom,
    effectiveTo: textToOptionalText(draft.effectiveTo),
  }));

export const duplicateKeyOf = (draft: UomConversionDraft): string =>
  `${draft.fromUomId}#${draft.toUomId}#${draft.effectiveFrom}`;

const isSameDraft = (a: UomConversionDraft, b: UomConversionDraft | undefined): boolean =>
  b !== undefined &&
  a.draftId === b.draftId &&
  a.fromUomId === b.fromUomId &&
  a.toUomId === b.toUomId &&
  a.conversionRate === b.conversionRate &&
  a.effectiveFrom === b.effectiveFrom &&
  a.effectiveTo === b.effectiveTo;

export const isSameUomConversionDrafts = (
  a: readonly UomConversionDraft[],
  b: readonly UomConversionDraft[],
): boolean => a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));
