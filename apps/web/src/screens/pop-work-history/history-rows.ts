import type { components } from '@omf-mes/api-client';

import { masterName } from '../../patterns/master-name';

type ProductionResult = components['schemas']['ProductionResult'];
type WorkLogEntry = components['schemas']['WorkLogEntry'];

/** 실적 한 줄이 정정 체인에서 놓인 자리 — 정정으로 바뀐 옛 실적 · 앞 실적을 바로잡은 새 실적 · 보통 실적. */
export type ResultKind = 'corrected' | 'correction' | null;

export interface ResultRow {
  productionResultId: number;
  no: number;
  occurredAt: string;
  /** 양품이 배분된 LOT 번호들. 불량만 등록한 실적은 비어 있다. */
  lotNos: string[];
  goodQty: number;
  defectQty: number;
  /** 불량 유형별 수량 — 「대분류 › 이름」과 수량. */
  defects: { label: string; qty: number }[];
  /** 「이름 (사번)」. 작업자 배분이 없으면 비어 있다. */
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

/** 다른 실적이 바로잡은(정정된) 실적의 ID. */
const correctedIdsOf = (results: readonly ProductionResult[]): Set<number> =>
  new Set(
    results
      .map((result) => result.correctsProductionResultId)
      .filter((id): id is number => id !== undefined),
  );

/**
 * 정정 체인의 끝만 — 수량 합계는 이것으로 센다(정정된 옛 실적까지 더하면 두 번 센다).
 * 서버의 `latestOnly` 와 같은 뜻을 받은 전체 목록에서 고른다.
 */
export const latestResultsOf = (results: readonly ProductionResult[]): ProductionResult[] => {
  const corrected = correctedIdsOf(results);

  return results.filter((result) => !corrected.has(result.productionResultId));
};

/** 「실적」 탭 — 등록한 차례대로, 정정된 옛 실적도 흐리게 남긴다. */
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
  /** 기록 종류 — 세션 사건(START · STOP · RESUME · END · FORCE_END · CONTROL_OVERRIDE)과 작업지시 마감(CLOSE). */
  typeCode: string;
  note: string | null;
  worker: string | null;
}

/** 작업지시 마감 줄의 종류 코드. */
export const WORK_LOG_CLOSE = 'CLOSE';

/**
 * 「작업 기록」 탭 — 서버가 시각 차례로 합쳐 준 기록에 번호를 매긴다.
 * ⚠ 받은 차례 그대로 쓴다 — 시각으로 다시 정렬하지 않는다. 단말 시계가 앞서 간 사건이 마감보다 늦게 적힐 수 있어
 *    서버가 마감 줄을 늘 맨 끝에 둔다.
 * 마감 줄의 내용은 화면이 아는 값(양품 · 불량 수량)으로 채운다 — 서버 줄에는 수량이 없다.
 */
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
