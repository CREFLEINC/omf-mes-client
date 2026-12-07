import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toLotHistoryBounds } from '../lot-status-history/request-queries';

/*
 * IQC 이력 상세(omf-all-around#85) — W-03-05 의 LOT 찾기와 상세 창의 이력 구획이 읽는 것.
 * 서버 변경은 결과 목록의 `lotId` 질의·`inspectorName` 하나(P-76)이고, 나머지는 이미 있는 조회를 묶는다.
 */

type DefectRecord = components['schemas']['DefectRecord'];
type Nonconformance = components['schemas']['Nonconformance'];
type DispositionDecision = components['schemas']['DispositionDecision'];
export type InspectionPlanVersion = components['schemas']['InspectionPlanVersion'];

const KEY = ['inspection-result-insights', 'history'] as const;

/** 불량·원인 코드 한 쪽 크기 — 공용 마스터라 수백 줄을 넘지 않는다고 본다(IQC 입력 화면과 같은 값). */
const CODE_PAGE_SIZE = 500;
/** 한 회차의 불량 기록은 많아야 몇 줄이다. */
const DEFECT_PAGE_SIZE = 50;
/** 한 LOT 의 부적합은 많아야 몇 건이다. */
const NONCONFORMANCE_PAGE_SIZE = 50;

/**
 * MES LOT 번호(정확히) → id. 없으면 `null`. 목록은 이 id 로 좁힌다(서버 P-76).
 * ⚠ 번호가 공장마다 겹칠 수 있다는 근거는 없지만, 겹치면 첫 건만 쓴다 — 둘째 건은 `total` 로 드러나지 않게 두지 않는다.
 */
export const useLotIdByNo = (lotNo: string): UseQueryResult<number | null> => {
  const { client } = useApiClient();
  const trimmed = lotNo.trim();
  return useQuery({
    queryKey: [...KEY, 'lot-by-no', trimmed],
    enabled: trimmed !== '',
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo: trimmed, page: 1, size: 1 } } }),
      );
      return data.items[0]?.lotId ?? null;
    },
  });
};

/** 그 회차 검사기준 버전 — 샘플링 방식을 읽는다. 기준이 없는 의뢰면 부르지 않는다. */
export const useInspectionPlanVersion = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionPlanVersion> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'plan-version', inspectionPlanVersionId],
    enabled: inspectionPlanVersionId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
        }),
      ).then((response) => response.inspectionPlanVersion),
  });
};

/**
 * 그 기준 버전의 검사 항목 수 — 측정 요약이 비었을 때 「측정 대상이 없음」(영역을 숨김)과 「측정값 누락」(안내)을 가른다
 * (사용자 2026-11-02). 기준이 없으면 0.
 */
export const usePlanItemCount = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<number> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'plan-items', inspectionPlanVersionId],
    enabled: inspectionPlanVersionId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
        }),
      ).then((response) => response.items.length),
  });
};

export interface DefectReasonRow {
  defectRecordId: number;
  defectCodeLabel: string;
  /** 불량 유형 이름 · 코드 — 상세 창이 이름을 앞에, 코드를 보조로 보인다. 코드 목록에 없으면 null. */
  defectName: string | null;
  defectCode: string | null;
  qty: number;
  description: string | null;
}

const codeLabel = (code: string, name: string): string => `${code} · ${name}`;

/**
 * 그 회차의 불량 사유 — 불량 기록(`inspectionResultId=` · 서버 P-42)에 불량 코드 이름을 붙인다.
 * 이름을 못 찾은 코드는 id 를 숨기지 않고 그대로 보인다.
 */
export const useResultDefectReasons = (
  inspectionResultId: number,
): UseQueryResult<DefectReasonRow[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'defects', inspectionResultId],
    queryFn: async () => {
      const [records, defectCodes] = await Promise.all([
        runRequest(() =>
          client.GET('/quality/defect-records', {
            params: { query: { inspectionResultId, page: 1, size: DEFECT_PAGE_SIZE } },
          }),
        ),
        runRequest(() =>
          client.GET('/quality/defect-codes', {
            params: { query: { includeInactive: true, page: 1, size: CODE_PAGE_SIZE } },
          }),
        ),
      ]);
      const defectName = new Map(
        defectCodes.items.map((code) => [
          code.defectCodeId,
          codeLabel(code.defectCode, code.defectName),
        ]),
      );
      const defectParts = new Map(defectCodes.items.map((code) => [code.defectCodeId, code]));
      return records.items.map((record: DefectRecord) => ({
        defectRecordId: record.defectRecordId,
        defectCodeLabel: defectName.get(record.defectCodeId) ?? String(record.defectCodeId),
        defectName: defectParts.get(record.defectCodeId)?.defectName ?? null,
        defectCode: defectParts.get(record.defectCodeId)?.defectCode ?? null,
        qty: record.defectQty,
        description: record.defectDescription ?? null,
      }));
    },
  });
};

export interface LotRejection {
  nonconformance: Nonconformance;
  decisions: DispositionDecision[];
}

/**
 * 그 LOT 의 부적합마다 처분 판정 이력(폐기·재작업·선별·정상). 부적합 목록은 기간이 필수라 LOT 상태 이력과
 * 같은 «그 LOT 의 전 기간»(W-03-01 `toLotHistoryBounds`)으로 묻는다.
 */
export const useLotRejections = (lotId: number | null): UseQueryResult<LotRejection[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'rejections', lotId],
    enabled: lotId !== null,
    queryFn: async () => {
      const bounds = toLotHistoryBounds(new Date());
      const list = await runRequest(() =>
        client.GET('/quality/nonconformances', {
          params: {
            query: {
              lotId: lotId as number,
              openedFrom: bounds.occurredFrom,
              openedTo: bounds.occurredTo,
              page: 1,
              size: NONCONFORMANCE_PAGE_SIZE,
            },
          },
        }),
      );
      return Promise.all(
        list.items.map(async (nonconformance) => {
          const decisions = await runRequest(() =>
            client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
              params: { path: { nonconformanceId: nonconformance.nonconformanceId } },
            }),
          );
          return { nonconformance, decisions: decisions.items };
        }),
      );
    },
  });
};

/**
 * 새 방식 수입검사 — 그 의뢰의 판정 확정이 만든 부적합 한 건과 처분 판정 이력(사용자 2026-12-07).
 * 의뢰 상세의 `nonconformanceId` 로 바로 부른다. 입하 LOT 으로 찾으면 선별로 떼어 낸 부적합 · 앞선 확정의 닫힌 부적합까지
 * 섞이고, 목록 API 에 입하 LOT 조건도 없다. 번호가 없으면(합격 · 확정 전) 부르지 않는다.
 */
export const useRequestRejection = (
  nonconformanceId: number | null,
): UseQueryResult<LotRejection[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'request-rejection', nonconformanceId],
    enabled: nonconformanceId !== null,
    queryFn: async () => {
      const id = nonconformanceId as number;
      const [nonconformance, decisions] = await Promise.all([
        runRequest(() =>
          client.GET('/quality/nonconformances/{nonconformanceId}', {
            params: { path: { nonconformanceId: id } },
          }),
        ),
        runRequest(() =>
          client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
            params: { path: { nonconformanceId: id } },
          }),
        ),
      ]);
      return [{ nonconformance, decisions: decisions.items }];
    },
  });
};
