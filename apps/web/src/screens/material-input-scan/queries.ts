import { createIdempotencyKey, type ApiClient, type components } from '@omf-mes/api-client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { toReceiptLineView, toReceiptView, type ReceiptLineView, type ReceiptView } from './types';

/**
 * 이 슬라이스의 읽기 — **계획 대비 수령 한 구획뿐이다.** 스캔·투입 확정의 오퍼레이션은 뒤 슬라이스다.
 *
 * 경로 리터럴은 이 파일에만 둔다 — `openapi-fetch`가 경로를 리터럴 타입으로 요구해 문자열
 * 변수로 넘기면 타입 검사가 풀린다.
 *
 * **줄을 얻으려면 두 번 물어야 한다.** 목록 응답(`ShopfloorReceipt`)에는 줄이 없고 상세
 * (`ShopfloorReceiptDetailResponse`)에만 있다 — 계약이 그렇게 갈라 두었다. 그래서 목록으로
 * 전표를 찾고 전표마다 상세를 부른다.
 */

type Client = ApiClient['client'];

export const materialInputScanKeys = {
  all: ['material-input-scan'] as const,
  receipts: (workOrderId: number) => ['material-input-scan', 'receipts', workOrderId] as const,
  receiptDetail: (shopfloorReceiptId: number) =>
    ['material-input-scan', 'receipt-detail', shopfloorReceiptId] as const,
  consumptions: (workOrderId: number) =>
    ['material-input-scan', 'consumptions', workOrderId] as const,
  /** 이 W/O 로 출고된 자재 LOT(피처 020 계약 §4). 투입 기록이 늘면 함께 다시 읽는다. */
  issuedLots: (workOrderId: number) => ['material-input-scan', 'issued-lots', workOrderId] as const,
  /** 투입된 LOT 하나의 번호·품목(목록 줄 표시용). */
  lot: (lotId: number) => ['material-input-scan', 'lot', lotId] as const,
  /** 반제품 후보(피처 018 계약 §2) — 정렬·생산일마다 따로 묻는다. */
  wipCandidates: (workOrderId: number, sort: WipCandidateSort, producedOn: string | null) =>
    ['material-input-scan', 'wip-candidates', workOrderId, sort, producedOn] as const,
};

const fetchReceipts = async (client: Client, workOrderId: number): Promise<ReceiptView[]> => {
  const data = await runRequest(() =>
    client.GET('/logistics/shopfloor-receipts', { params: { query: { workOrderId } } }),
  );

  return data.items.map(toReceiptView);
};

const fetchReceiptLines = async (
  client: Client,
  shopfloorReceiptId: number,
): Promise<ReceiptLineView[]> => {
  const data = await runRequest(() =>
    client.GET('/logistics/shopfloor-receipts/{shopfloorReceiptId}', {
      params: { path: { shopfloorReceiptId } },
    }),
  );

  return data.lines.map((line) => toReceiptLineView(line, data.shopfloorReceipt.receivedAt));
};

/** 계획 대비 수령 구획이 읽는 것 전부. */
export interface ReceiptLinesResult {
  lines: ReceiptLineView[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * 이 작업지시로 라인에 내려온 자재를 줄 단위로 모은다.
 *
 * **부분 실패를 성공으로 접지 않는다.** 전표 셋 중 하나의 상세가 실패하면 그 전표의 줄만
 * 통째로 빠지는데, 남은 둘만 그려 두면 화면은 「이게 전부」라고 말하게 된다 — 작업자는 없는
 * 자재를 못 받은 것으로 읽고 결품 처리를 시작한다. 그래서 하나라도 실패하면 **실패로 낸다.**
 *
 * `workOrderId`가 `null`이면 부르지 않는다 — 주소에 작업지시가 없는 상태다.
 */
export const useReceiptLines = (workOrderId: number | null): ReceiptLinesResult => {
  const { client } = useApiClient();

  const receipts = useQuery({
    queryKey: materialInputScanKeys.receipts(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('작업지시 없이는 수령 내역을 조회하지 않습니다.');
      }

      return fetchReceipts(client, workOrderId);
    },
  });

  const receiptIds = receipts.data?.map((receipt) => receipt.shopfloorReceiptId) ?? [];

  const details = useQueries({
    queries: receiptIds.map((shopfloorReceiptId) => ({
      queryKey: materialInputScanKeys.receiptDetail(shopfloorReceiptId),
      queryFn: () => fetchReceiptLines(client, shopfloorReceiptId),
    })),
  });

  const detailError = details.find((detail) => detail.isError);

  return {
    lines: details.flatMap((detail) => detail.data ?? []),
    /*
     * 전표를 찾는 중이거나, 찾은 전표의 상세가 아직 오지 않은 동안은 **불러오는 중**이다.
     * 상세가 하나라도 비어 있는데 「없습니다」로 내면 있는 자재가 없는 것으로 보인다.
     */
    isPending:
      (workOrderId !== null && receipts.isPending) || details.some((detail) => detail.isPending),
    isError: receipts.isError || detailError !== undefined,
    error: receipts.isError ? receipts.error : detailError?.error,
    refetch: () => {
      void receipts.refetch();
      details.forEach((detail) => {
        void detail.refetch();
      });
    },
  };
};

/** 이 W/O에 이미 기록된 투입의 LOT별 합. 수량은 저장 단위(`uomId`) 그대로다. */
export interface RecordedLot {
  qty: number;
  uomId: number;
  /** 기록마다 단위가 달라 합(`qty`)을 믿을 수 없다. */
  hasMixedUom: boolean;
  /** 합에 들어간 투입 기록 번호. 화면이 방금 기록한 건이 이미 들어 있는지 가른다. */
  consumptionIds: readonly number[];
  /** 건별 기록(편집 영역의 투입 기록 목록). 수량은 저장 단위 그대로다. */
  items: readonly RecordedItem[];
}

export interface RecordedItem {
  materialConsumptionId: number;
  qty: number;
  uomId: number;
  occurredAt: string;
}

export interface RecordedConsumptions {
  byLot: ReadonlyMap<number, RecordedLot>;
  isPending: boolean;
  isError: boolean;
}

const EMPTY_RECORDED: ReadonlyMap<number, RecordedLot> = new Map();

/**
 * 이 W/O에 이미 기록된 투입(`GET /production/material-consumptions?workOrderId=`, 사용자 화면 확인
 * 결정 2026-10-23, PI-13). 화면을 다시 열어도 기록된 LOT이 「스캔 전」으로 보이지 않게 하고, 스캔한
 * LOT의 투입 수량 기본값(수령 − 기록)에 쓴다.
 *
 * ⛔ 판정에 쓰지 않는다. 표시와 기본값뿐이다. 못 받으면 비어 있는 것으로 두고 화면은 그대로 선다.
 */
export const useRecordedConsumptions = (workOrderId: number | null): RecordedConsumptions => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: materialInputScanKeys.consumptions(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시 없이는 투입 기록을 조회하지 않습니다.');

      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/material-consumptions', {
            params: { query: { workOrderId, page, size } },
          }),
        ),
      );

      const byLot = new Map<number, RecordedLot>();
      for (const item of data.items) {
        const prev = byLot.get(item.lotId);
        byLot.set(item.lotId, {
          qty: (prev?.qty ?? 0) + item.inputQty,
          uomId: item.uomId,
          hasMixedUom: prev !== undefined && (prev.hasMixedUom || prev.uomId !== item.uomId),
          consumptionIds: [...(prev?.consumptionIds ?? []), item.materialConsumptionId],
          items: [
            ...(prev?.items ?? []),
            {
              materialConsumptionId: item.materialConsumptionId,
              qty: item.inputQty,
              uomId: item.uomId,
              occurredAt: item.occurredAt,
            },
          ],
        });
      }

      return byLot;
    },
  });

  return {
    byLot: query.data ?? EMPTY_RECORDED,
    isPending: workOrderId !== null && query.isPending,
    isError: query.isError,
  };
};

export type IssuedLotRow = components['schemas']['IssuedLotRow'];

/**
 * 이 W/O 로 출고된 자재 LOT(피처 020 계약 §4, POP `can_input_material`). 셈(남은 양 · 투입 상태)은 서버가 한다 —
 * 관리웹 최종 마감 화면과 같은 값이다. `enabled` 가 거짓이면(스캔 미사용 공정 등) 부르지 않는다.
 */
/** 목록 줄에 쓰는 LOT 번호·품목. */
export interface RecordedLotLabel {
  lotId: number;
  lotNo: string;
  itemId: number;
}

/**
 * 수령·스캔 목록에 없는 «투입된» LOT 의 번호·품목(omf-all-around#479 실검증 — 화면을 다시 열어도 투입된 자재가
 * 목록에 다 보여야 한다). 투입 목록 응답에는 LOT 번호가 없어(I-10 §5-1 표시 라벨 미적재) LOT 을 따로 읽는다.
 * 못 읽은 LOT 은 줄을 만들지 않는다(표시만).
 */
export const useRecordedLotLabels = (lotIds: readonly number[]): RecordedLotLabel[] => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: materialInputScanKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: async (): Promise<RecordedLotLabel> => {
        const data = await runRequest(() =>
          client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
        );
        return { lotId, lotNo: data.lot.lotNo, itemId: data.lot.itemId };
      },
    })),
    combine: (results) =>
      results.flatMap((result) => (result.data === undefined ? [] : [result.data])),
  });
};

export const useIssuedLots = (workOrderId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputScanKeys.issuedLots(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async (): Promise<IssuedLotRow[]> => {
      if (workOrderId === null) throw new Error('작업지시 없이는 출고 LOT 을 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
        }),
      );
      return data.items;
    },
  });
};

export type WipCandidateListResponse = components['schemas']['WipCandidateListResponse'];
export type WipCandidate = components['schemas']['WipCandidate'];
/** 생산일 정렬 방향(계약 §2 — 기본 desc, 방금 만든 앞 공정 LOT 이 위). */
export type WipCandidateSort = 'desc' | 'asc';

/**
 * 「반제품 목록에서 고르기」 후보(피처 018 FR-009b · 계약 §2, POP `can_input_material`). 같은 품목 · 바로 앞 공정 · 정상 ·
 * 남은 수량 > 0 을 서버가 거르고 센다 — 화면은 보이기만 한다. 생산일(`producedOn`)을 비우면 전체. 창이 열렸을 때만
 * 부르고, 열 때마다 다시 읽는다(다른 단말이 방금 넣었을 수 있다).
 */
export const useWipCandidates = (
  workOrderId: number | null,
  sort: WipCandidateSort,
  producedOn: string | null,
  enabled: boolean,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputScanKeys.wipCandidates(workOrderId ?? 0, sort, producedOn),
    enabled: enabled && workOrderId !== null,
    staleTime: 0,
    queryFn: async (): Promise<WipCandidateListResponse> => {
      if (workOrderId === null) throw new Error('작업지시 없이는 반제품 후보를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/wip-candidates', {
          params: {
            path: { workOrderId },
            query: { sort, ...(producedOn === null ? {} : { producedOn }) },
          },
        }),
      );
    },
  });
};

/** 투입 취소 사유(계약 `MaterialConsumptionCancel.reasonCode`). */
export type CancelReasonCode = components['schemas']['MaterialConsumptionCancel']['reasonCode'];

export interface CancelConsumptionInput {
  workOrderId: number;
  materialConsumptionId: number;
  reasonCode: CancelReasonCode;
  remarks: string | null;
  workerNo: string;
  occurredAt: string;
}

/**
 * 보낸 투입 취소(omf-all-around#479). 원 투입은 취소됨, 취소 기록이 덧붙는다 — 투입 기록 목록에서 둘 다 빠진다.
 * 오프라인 큐를 타지 않는다 — 바로 보내고 실패하면 창에 그대로 알린다. 같은 건을 다시 누르면 같은 멱등 키다.
 */
export const useCancelConsumption = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ target: number; key: string } | null>(null);

  return useMutation({
    mutationFn: async (input: CancelConsumptionInput) => {
      if (attempt.current === null || attempt.current.target !== input.materialConsumptionId)
        attempt.current = { target: input.materialConsumptionId, key: createIdempotencyKey() };
      const key = attempt.current.key;
      const result = await runRequest(() =>
        client.POST('/production/material-consumptions/{materialConsumptionId}:cancel', {
          params: {
            path: { materialConsumptionId: input.materialConsumptionId },
            header: { 'Idempotency-Key': key, 'X-Worker-No': input.workerNo },
          },
          body: {
            reasonCode: input.reasonCode,
            remarks: input.remarks,
            occurredAt: input.occurredAt,
          },
        }),
      );
      attempt.current = null;

      return result;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({
        queryKey: materialInputScanKeys.consumptions(input.workOrderId),
      });
      void queryClient.invalidateQueries({
        queryKey: materialInputScanKeys.issuedLots(input.workOrderId),
      });
    },
  });
};
