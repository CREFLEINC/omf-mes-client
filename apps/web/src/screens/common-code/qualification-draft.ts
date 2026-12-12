import type { components } from '@omf-mes/api-client';

type WorkerQualification = components['schemas']['WorkerQualification'];

export interface QualificationItemPayload {
  processId?: number | null;
  certificateNo?: string | null;
  validFrom: string;
  validTo?: string | null;
  certifiedBy?: number | null;
}

export interface QualificationDraft {
  draftId: string;
  processId: string;
  certificateNo: string;
  validFrom: string;
  validTo: string;
  certifiedBy: number | null;
}

const optionalText = (value: string | null | undefined): string => value ?? '';

export const toQualificationDrafts = (
  items: readonly WorkerQualification[],
): QualificationDraft[] =>
  items.map((item) => ({
    draftId: `saved:${String(item.workerQualificationId)}`,
    processId:
      item.processId === null || item.processId === undefined ? '' : String(item.processId),
    certificateNo: optionalText(item.certificateNo),
    validFrom: item.validFrom,
    validTo: optionalText(item.validTo),
    certifiedBy: item.certifiedBy ?? null,
  }));

let newDraftSequence = 0;

const localDate = (now: Date): string =>
  [
    String(now.getFullYear()).padStart(4, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

export const createQualificationDraft = (now: Date = new Date()): QualificationDraft => {
  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    processId: '',
    certificateNo: '',
    validFrom: localDate(now),
    validTo: '',
    certifiedBy: null,
  };
};

export const upsertQualificationDraft = (
  drafts: QualificationDraft[],
  draft: QualificationDraft,
): QualificationDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const removeQualificationDraft = (
  drafts: QualificationDraft[],
  draftId: string,
): QualificationDraft[] => drafts.filter((draft) => draft.draftId !== draftId);

const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

const textToOptionalText = (value: string): string | null =>
  value.trim() === '' ? null : value.trim();

export const toQualificationsPayload = (
  drafts: readonly QualificationDraft[],
): QualificationItemPayload[] =>
  drafts.map((draft) => ({
    processId: textToOptionalNumber(draft.processId),
    certificateNo: textToOptionalText(draft.certificateNo),
    validFrom: draft.validFrom,
    validTo: textToOptionalText(draft.validTo),
    ...(draft.draftId.startsWith('saved:') || draft.certifiedBy !== null
      ? { certifiedBy: draft.certifiedBy }
      : {}),
  }));

export const duplicateKeyOf = (draft: QualificationDraft): string =>
  String(draft.processId === '' ? 0 : Number(draft.processId));

const isSameDraft = (a: QualificationDraft, b: QualificationDraft | undefined): boolean =>
  b !== undefined &&
  a.draftId === b.draftId &&
  a.processId === b.processId &&
  a.certificateNo === b.certificateNo &&
  a.validFrom === b.validFrom &&
  a.validTo === b.validTo &&
  a.certifiedBy === b.certifiedBy;

export const isSameQualificationDrafts = (
  a: readonly QualificationDraft[],
  b: readonly QualificationDraft[],
): boolean => a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));
