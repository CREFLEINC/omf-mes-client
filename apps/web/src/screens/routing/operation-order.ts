import type { components } from '@omf-mes/api-client';

import type { OperationDraft, RoutingOperation } from './types';

type RoutingOperationUpsert = components['schemas']['RoutingOperationUpsert'];

export type OperationFlagKey =
  | 'mesManaged'
  | 'materialInputManaged'
  | 'productionResultManaged'
  | 'inspectionManaged'
  | 'outputLotRequired'
  | 'equipmentRequired'
  | 'moldRequired'
  | 'isOutsourced';

export const OPERATION_FLAG_KEYS: readonly OperationFlagKey[] = [
  'mesManaged',
  'materialInputManaged',
  'productionResultManaged',
  'inspectionManaged',
  'outputLotRequired',
  'equipmentRequired',
  'moldRequired',
  'isOutsourced',
];

export const SHOWN_OPERATION_FLAG_KEYS: readonly OperationFlagKey[] = OPERATION_FLAG_KEYS.filter(
  (key) => key !== 'inspectionManaged',
);

const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

export const ratioToPercentText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(Number((value * 100).toFixed(4)));

const percentTextToRatio = (value: string): number | null =>
  value === '' ? null : Number((Number(value) / 100).toFixed(6));

export const toOperationDrafts = (operations: RoutingOperation[]): OperationDraft[] =>
  operations.map((operation) => ({
    draftId: `saved:${String(operation.routingOperationId)}`,
    routingOperationId: operation.routingOperationId,
    processId: String(operation.processId),
    operationName: operation.operationName,
    mesManaged: operation.mesManaged,
    materialInputManaged: operation.materialInputManaged,
    productionResultManaged: operation.productionResultManaged,
    inspectionManaged: operation.inspectionManaged,
    outputLotRequired: operation.outputLotRequired,
    equipmentRequired: operation.equipmentRequired,
    moldRequired: operation.moldRequired,
    isOutsourced: operation.isOutsourced ?? false,
    standardCycleTimeSec: optionalNumberToText(operation.standardCycleTimeSec),
    standardYieldRate: ratioToPercentText(operation.standardYieldRate),
  }));

let newDraftSequence = 0;

export const createOperationDraft = (): OperationDraft => {
  newDraftSequence += 1;

  return {
    draftId: `new:${String(newDraftSequence)}`,
    routingOperationId: null,
    processId: '',
    operationName: '',
    mesManaged: true,
    materialInputManaged: true,
    productionResultManaged: true,
    inspectionManaged: false,
    outputLotRequired: false,
    equipmentRequired: false,
    moldRequired: false,
    isOutsourced: false,
    standardCycleTimeSec: '',
    standardYieldRate: '',
  };
};

export const moveDraft = (drafts: OperationDraft[], from: number, to: number): OperationDraft[] => {
  const isOutOfRange =
    from < 0 || from >= drafts.length || to < 0 || to >= drafts.length || from === to;

  if (isOutOfRange) return drafts;

  const next = [...drafts];
  const [moved] = next.splice(from, 1);

  if (moved === undefined) return drafts;

  next.splice(to, 0, moved);

  return next;
};

export const removeDraft = (drafts: OperationDraft[], draftId: string): OperationDraft[] =>
  drafts.filter((draft) => draft.draftId !== draftId);

export const upsertDraft = (drafts: OperationDraft[], draft: OperationDraft): OperationDraft[] => {
  const index = drafts.findIndex((item) => item.draftId === draft.draftId);

  if (index === -1) return [...drafts, draft];

  const next = [...drafts];
  next[index] = draft;

  return next;
};

export const toOperationsPayload = (
  routingId: number,
  drafts: OperationDraft[],
): RoutingOperationUpsert[] =>
  drafts.map((draft, index) => ({
    ...(draft.routingOperationId === null ? {} : { routingOperationId: draft.routingOperationId }),
    routingId,
    operationSeq: index + 1,
    processId: Number(draft.processId),
    operationName: draft.operationName.trim(),
    mesManaged: draft.mesManaged,
    materialInputManaged: draft.materialInputManaged,
    productionResultManaged: draft.productionResultManaged,
    inspectionManaged: draft.inspectionManaged,
    isOutsourced: draft.isOutsourced,
    outputLotRequired: draft.outputLotRequired,
    equipmentRequired: draft.equipmentRequired,
    moldRequired: draft.moldRequired,
    standardCycleTimeSec: textToOptionalNumber(draft.standardCycleTimeSec),
    standardYieldRate: percentTextToRatio(draft.standardYieldRate),
  }));

const isSameDraft = (a: OperationDraft, b: OperationDraft | undefined): boolean =>
  b !== undefined &&
  a.draftId === b.draftId &&
  a.routingOperationId === b.routingOperationId &&
  a.processId === b.processId &&
  a.operationName === b.operationName &&
  a.standardCycleTimeSec === b.standardCycleTimeSec &&
  a.standardYieldRate === b.standardYieldRate &&
  OPERATION_FLAG_KEYS.every((key) => a[key] === b[key]);

export const isSameDrafts = (a: OperationDraft[], b: OperationDraft[]): boolean =>
  a.length === b.length && a.every((draft, index) => isSameDraft(draft, b[index]));
