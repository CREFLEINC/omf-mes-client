import type { ApiError, components } from '@omf-mes/api-client';

export type DefectRecord = components['schemas']['DefectRecord'];
export type RepairExecution = components['schemas']['RepairExecution'];
export type RepairExecutionCreate = components['schemas']['RepairExecutionCreate'];
export type RepairExecutionReturn = components['schemas']['RepairExecutionReturn'];

export const SUCCEEDED = 'SUCCEEDED';
export const FAILED = 'FAILED';

export type RepairResult = typeof SUCCEEDED | typeof FAILED;

export const DEFECT_WINDOW_DAYS = 180;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DefectWindow {
  from: string;
  to: string;
}

export const defectWindow = (now: Date, days = DEFECT_WINDOW_DAYS): DefectWindow => ({
  from: new Date(now.getTime() - days * MS_PER_DAY).toISOString(),
  to: new Date(now.getTime() + MS_PER_DAY).toISOString(),
});

export type QtyProblem = 'empty' | 'notNumber' | 'notPositive' | 'overDefect';

export const qtyProblem = (defect: DefectRecord, text: string): QtyProblem | null => {
  const trimmed = text.trim();

  if (trimmed === '') {
    return 'empty';
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value <= 0) {
    return 'notPositive';
  }

  return value > defect.defectQty ? 'overDefect' : null;
};

export const openFor = (
  executions: RepairExecution[],
  defectRecordId: number,
): RepairExecution | null =>
  executions.find(
    (execution) =>
      execution.defectRecordId === defectRecordId &&
      (execution.returnedAt === null || execution.returnedAt === undefined),
  ) ?? null;

export interface DispatchDraft {
  defect: DefectRecord;
  qty: string;
  openExecutions: RepairExecution[];
}

export const canDispatch = (draft: DispatchDraft, hasWorker: boolean): boolean => {
  if (!hasWorker) {
    return false;
  }

  if (openFor(draft.openExecutions, draft.defect.defectRecordId) !== null) {
    return false;
  }

  return qtyProblem(draft.defect, draft.qty) === null;
};

export const canReturn = (
  execution: RepairExecution | null,
  result: RepairResult | null,
  hasWorker: boolean,
  hasScannedLot: boolean,
): boolean => hasScannedLot && execution !== null && result !== null && hasWorker;

export const toDispatchBody = (
  defect: DefectRecord,
  qty: string,
  startedAt: string,
): RepairExecutionCreate => ({
  defectRecordId: defect.defectRecordId,
  uomId: defect.uomId,
  startedAt,
  repairQty: Number(qty.trim()),
});

export const toReturnBody = (returnedAt: string, result: RepairResult): RepairExecutionReturn => ({
  returnedAt,
  repairResultCode: result,
});

export const isAlreadyOpen = (error: ApiError): boolean =>
  error.kind === 'conflict' || (error.kind === 'http' && error.status === 409);
