import { masterName } from '../../patterns/master-name';
import type { components } from '@omf-mes/api-client';

type ProductionResult = components['schemas']['ProductionResult'];
type WorkSessionWorker = components['schemas']['WorkSessionWorker'];

type WorkSession = components['schemas']['WorkSession'];

export type CrewRole = 'MAIN' | 'SUB';
export type CrewRoleLabel = CrewRole | 'BOTH';

export interface ParticipantRow {
  workSessionWorkerId: number;
  workerId: number;
  workerNo: string | null;
  workerName: string | null;
  role: CrewRole;
  joinedAt: string;
  leftAt: string | null;
  participatedMinutes: number | null;
}

export interface SessionView {
  workSessionId: number;
  sessionNo: number;
  startedAt: string;
  endedAt: string | null;
  participants: ParticipantRow[];
}

export const QTY_KEYS = ['goodQty', 'defectQty', 'holdQty', 'scrapQty', 'reworkQty'] as const;
export type QtyKey = (typeof QTY_KEYS)[number];

export interface WorkerResultRow extends Record<QtyKey, number> {
  workerId: number;
  workerNo: string | null;
  workerName: string | null;
  role: CrewRoleLabel;
}

export const toCrewRole = (code: string): CrewRole => (code === 'MAIN' ? 'MAIN' : 'SUB');

const byJoinedAt = (left: ParticipantRow, right: ParticipantRow): number =>
  left.joinedAt === right.joinedAt
    ? left.workSessionWorkerId - right.workSessionWorkerId
    : left.joinedAt < right.joinedAt
      ? -1
      : 1;

export const toSessionViews = (
  sessions: readonly WorkSession[],
  workersBySession: ReadonlyMap<number, readonly WorkSessionWorker[]>,
): SessionView[] =>
  [...sessions]
    .sort((left, right) => left.sessionNo - right.sessionNo)
    .map((session) => ({
      workSessionId: session.workSessionId,
      sessionNo: session.sessionNo,
      startedAt: session.startedAt,
      endedAt: session.endedAt ?? null,
      participants: (workersBySession.get(session.workSessionId) ?? [])
        .map((worker) => ({
          workSessionWorkerId: worker.workSessionWorkerId,
          workerId: worker.workerId,
          workerNo: worker.workerNo ?? null,
          workerName: worker.workerName ?? null,
          role: toCrewRole(worker.workerRoleCode),
          joinedAt: worker.joinedAt,
          leftAt: worker.leftAt ?? null,
          participatedMinutes: worker.participatedMinutes ?? null,
        }))
        .sort(byJoinedAt),
    }));

export interface DefectTypeRow {
  defectCodeId: number | null;
  label: string | null;
  qty: number;
}

const leafResults = (results: readonly ProductionResult[]): readonly ProductionResult[] => {
  const corrected = new Set(
    results.flatMap((result) =>
      result.correctsProductionResultId === undefined ? [] : [result.correctsProductionResultId],
    ),
  );
  return results.filter((result) => !corrected.has(result.productionResultId));
};

export const toDefectTypes = (results: readonly ProductionResult[]): DefectTypeRow[] => {
  const rows = new Map<number | null, DefectTypeRow>();
  const add = (defectCodeId: number | null, label: string | null, qty: number) => {
    rows.set(defectCodeId, { defectCodeId, label, qty: (rows.get(defectCodeId)?.qty ?? 0) + qty });
  };
  for (const result of leafResults(results)) {
    const defects = result.defects ?? [];
    for (const defect of defects) {
      const name = masterName(defect, defect.defectName);
      add(
        defect.defectCodeId,
        defect.parentDefectName == null
          ? name
          : `${masterName(
              { nameKo: defect.parentNameKo, nameVi: defect.parentNameVi },
              defect.parentDefectName,
            )} › ${name}`,
        defect.qty,
      );
    }
    const untyped = result.defectQty - defects.reduce((sum, defect) => sum + defect.qty, 0);
    if (untyped > 0) add(null, null, untyped);
  }
  return [...rows.values()].sort(
    (left, right) => Number(left.defectCodeId === null) - Number(right.defectCodeId === null),
  );
};

export const toWorkerResults = (
  results: readonly ProductionResult[],
  known: readonly ParticipantRow[],
): WorkerResultRow[] => {
  const rows = new Map<number, WorkerResultRow>();
  const add = (
    workerId: number,
    workerNo: string | null,
    workerName: string | null,
    role: CrewRole,
    qty: Record<QtyKey, number>,
  ) => {
    const current = rows.get(workerId);
    const row: WorkerResultRow = current ?? {
      workerId,
      workerNo,
      workerName,
      role,
      goodQty: 0,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
    };
    if (current !== undefined && current.role !== role) row.role = 'BOTH';
    row.workerNo ??= workerNo;
    row.workerName ??= workerName;
    for (const key of QTY_KEYS) row[key] += qty[key];
    rows.set(workerId, row);
  };

  for (const result of leafResults(results)) {
    const allocations = result.workerAllocations ?? [];
    if (allocations.length === 0) {
      const person = known.find((participant) => participant.workerId === result.workerId);
      add(result.workerId, person?.workerNo ?? null, person?.workerName ?? null, 'MAIN', result);
      continue;
    }
    for (const allocation of allocations) {
      if (QTY_KEYS.every((key) => allocation[key] === 0)) continue;
      add(
        allocation.workerId,
        allocation.workerNo,
        allocation.workerName,
        toCrewRole(allocation.workerRoleCode),
        allocation,
      );
    }
  }

  return [...rows.values()];
};
