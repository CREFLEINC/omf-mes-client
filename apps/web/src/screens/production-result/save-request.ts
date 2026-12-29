import type { components } from '@omf-mes/api-client';

import type { ProductionResultCreate, ResultDraft } from './types';

type ProductionResultDefectInput = components['schemas']['ProductionResultDefectInput'];

export interface SaveInput {
  workOrderId: number;
  lotId: number | null;
  makesLot?: boolean;
  uomId: number;
  draft: ResultDraft;
  goodQty: number;
  occurredAt: string;
  defects?: readonly ProductionResultDefectInput[];
  session?: { workSessionId: number; equipmentId?: number; moldId?: number } | null;
}

export const buildSaveBody = (input: SaveInput): ProductionResultCreate => {
  const remarks = input.draft.remarks.trim();

  return {
    workOrderId: input.workOrderId,
    goodQty: input.goodQty,
    uomId: input.uomId,
    occurredAt: input.occurredAt,
    ...(input.goodQty <= 0
      ? {}
      : input.lotId !== null
        ? { lotAllocations: [{ lotId: input.lotId, allocatedQty: input.goodQty }] }
        : input.makesLot === true
          ? { newLot: true }
          : {}),
    ...(input.defects === undefined || input.defects.length === 0
      ? {}
      : { defects: [...input.defects] }),
    ...(input.session == null
      ? {}
      : {
          workSessionId: input.session.workSessionId,
          ...(input.session.equipmentId === undefined
            ? {}
            : { equipmentId: input.session.equipmentId }),
          ...(input.session.moldId === undefined ? {} : { moldId: input.session.moldId }),
        }),
    ...(remarks === '' ? {} : { remarks }),
    resultSourceCode: 'MANUAL',
  };
};
