import type { components } from '@omf-mes/api-client';

import { masterName } from '../../patterns/master-name';

type ProductionResult = components['schemas']['ProductionResult'];
type WorkLogEntry = components['schemas']['WorkLogEntry'];

export type ResultKind = 'corrected' | 'correction' | null;

export interface ResultRow {
  productionResultId: number;
  no: number;
  occurredAt: string;
  lotNos: string[];
  goodQty: number;
  defectQty: number;
  defects: { label: string; qty: number }[];
  workers: string[];
  kind: ResultKind;
}

const defectLabelOf = (defect: components['schemas']['ProductionResultDefect']): string => {
  const name = masterName(defect, defect.defectName);
  const parent = masterName(
    { nameKo: defect.parentNameKo, nameVi: defect.parentNameVi },
    defect.parentDefectName ?? '',
  );

  return parent === '' ? name : `${parent} › ${name}`;
};

export const workerText = (name: string | undefined, no: string | undefined): string | null => {
  const trimmedName = (name ?? '').trim();
  const trimmedNo = (no ?? '').trim();

  if (trimmedName === '' && trimmedNo === '') return null;
  if (trimmedNo === '') return trimmedName;
  if (trimmedName === '') return trimmedNo;

  return `${trimmedName} (${trimmedNo})`;
};

const correctedIdsOf = (results: readonly ProductionResult[]): Set<number> =>
  new Set(
    results
      .map((result) => result.correctsProductionResultId)
      .filter((id): id is number => id !== undefined),
  );

export const latestResultsOf = (results: readonly ProductionResult[]): ProductionResult[] => {
  const corrected = correctedIdsOf(results);

  return results.filter((result) => !corrected.has(result.productionResultId));
};

export const buildResultRows = (results: readonly ProductionResult[]): ResultRow[] => {
  const corrected = correctedIdsOf(results);

  return [...results]
    .sort(
      (a, b) =>
        Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
        a.productionResultId - b.productionResultId,
    )
    .map((result, index) => ({
      productionResultId: result.productionResultId,
      no: index + 1,
      occurredAt: result.occurredAt,
      lotNos: (result.lotAllocations ?? []).map((allocation) => allocation.lotNo),
      goodQty: result.goodQty,
      defectQty: result.defectQty,
      defects: (result.defects ?? []).map((defect) => ({
        label: defectLabelOf(defect),
        qty: defect.qty,
      })),
      workers: (result.workerAllocations ?? [])
        .map((worker) => workerText(worker.workerName, worker.workerNo))
        .filter((text): text is string => text !== null),
      kind: corrected.has(result.productionResultId)
        ? 'corrected'
        : result.correctsProductionResultId !== undefined
          ? 'correction'
          : null,
    }));
};

export interface EventRow {
  key: string;
  no: number;
  at: string;
  typeCode: string;
  note: string | null;
  worker: string | null;
}

export const WORK_LOG_CLOSE = 'CLOSE';

export const buildEventRows = (
  entries: readonly WorkLogEntry[],
  closedNote: string | null,
): EventRow[] =>
  entries.map((entry, index) => ({
    key: `${entry.entryTypeCode}-${entry.occurredAt}-${String(index)}`,
    no: index + 1,
    at: entry.occurredAt,
    typeCode: entry.entryTypeCode,
    note:
      entry.reasonName ??
      entry.remarks ??
      (entry.entryTypeCode === WORK_LOG_CLOSE ? closedNote : null),
    worker: workerText(entry.performedByName, entry.performedByWorkerNo),
  }));
