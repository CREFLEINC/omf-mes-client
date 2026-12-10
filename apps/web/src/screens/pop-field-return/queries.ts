import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { CloseAdjustment, IssuedLotRow, TransferTargets } from './lines';

/**
 * P-02-16 반납 처리의 읽기(피처 020 계약 §4 · §6).
 *
 * | 무엇 | 경로 |
 * | --- | --- |
 * | W/O 고르기 — 진행 중 · 마감(최종 마감 전) | `GET /production/work-orders?open=true&fieldReturn=true` · `?statusCode=CLOSED&finalized=false&fieldReturn=true` |
 * | 고른 W/O | `GET /production/work-orders/{id}` |
 * | 그 W/O 로 나간 자재 LOT(반납 가능 양) | `GET /production/work-orders/{id}/issued-lots`(`can_return_material`) |
 * | 그 LOT 을 이관 받을 수 있는 W/O | `GET /production/work-orders/{id}/transfer-targets?lotId=`(서버 #1326) |
 * | 그 W/O 의 이관(이관한 것 · 이관 받은 것) | `GET /production/work-orders/{id}/close-adjustments?workHistory=true&kind=TRANSFER` |
 * | 마감 뒤 「남은 자재」 — LOT 별 남는 양 · 이관 예정 | `issued-lots` 의 `leftoverQty`(서버 #1367) · `transferPlan`(서버 회신 2026-12-10 ⑤) |
 */

type WorkOrder = components['schemas']['WorkOrder'];

export const fieldReturnKeys = {
  all: ['field-return'] as const,
  workOrders: (q: string) => ['field-return', 'work-orders', q] as const,
  workOrder: (workOrderId: number) => ['field-return', 'work-order', workOrderId] as const,
  lots: (workOrderId: number) => ['field-return', 'lots', workOrderId] as const,
  transferTargets: (workOrderId: number, lotId: number) =>
    ['field-return', 'transfer-targets', workOrderId, lotId] as const,
  transfers: (workOrderId: number) => ['field-return', 'transfers', workOrderId] as const,
};

const WORK_ORDER_PAGE_SIZE = 20;

/** 고를 W/O 목록. `partial` — 두 질의 중 하나만 읽혀 나머지 쪽 W/O 가 빠졌을 수 있다. */
export interface FieldReturnWorkOrderList {
  items: WorkOrder[];
  partial: boolean;
}

/**
 * 고를 W/O — 진행 중(배포됐고 끝나지 않음)과 마감(최종 마감 전)을 함께, 번호 일부(`q`)로 거른다. 두 축이라 두 번
 * 묻고 합친다(서버가 한 질의로 받지 않는다). 한쪽이 거절돼도(단말 읽기 범위 등) 읽힌 쪽은 보인다 — 둘 다 실패할 때만
 * 오류다(020 검증 F1).
 */
export const useFieldReturnWorkOrders = (q: string) => {
  const { client } = useApiClient();
  const query = q.trim();

  return useQuery({
    queryKey: fieldReturnKeys.workOrders(query),
    queryFn: async (): Promise<FieldReturnWorkOrderList> => {
      /* `fieldReturn` — 반납 단말이면 공장 전체로 넓혀 읽는다(계약 §7). 이 화면 목록에만 붙인다. */
      const common = {
        ...(query === '' ? {} : { q: query }),
        fieldReturn: true,
        page: 1,
        size: WORK_ORDER_PAGE_SIZE,
      };
      const settled = await Promise.allSettled([
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: { query: { statusCode: 'CLOSED', finalized: false, ...common } },
          }),
        ),
        runRequest(() =>
          client.GET('/production/work-orders', { params: { query: { open: true, ...common } } }),
        ),
      ]);
      const read = settled.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value.items] : [],
      );
      if (read.length === 0) {
        const [first] = settled;
        throw first.status === 'rejected' ? first.reason : new Error('No work order list read.');
      }
      const seen = new Set<number>();
      const items = read.flat().filter((item) => {
        if (seen.has(item.workOrderId)) return false;
        seen.add(item.workOrderId);
        return true;
      });
      return { items, partial: read.length < settled.length };
    },
  });
};

export const useFieldReturnWorkOrder = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      ),
  });
};

export const useFieldReturnLots = (workOrderId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.lots(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async (): Promise<IssuedLotRow[]> => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      );
      return data.items;
    },
  });
};

/**
 * 그 LOT 을 이관 받을 수 있는 W/O — 같은 라인 · 배포됨 · 최종 마감 전 · 자재 명세에 그 품목이 있는 것(서버가 고른다).
 * 계획 시작이 이른 순. `surplusQty` 는 이관할 수량 칸의 처음 값이다.
 */
export const useTransferTargets = (workOrderId: number, lotId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.transferTargets(workOrderId, lotId),
    queryFn: (): Promise<TransferTargets> =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/transfer-targets', {
          params: { path: { workOrderId }, query: { lotId } },
        }),
      ),
  });
};

/**
 * 「남은 자재」 단계 — LOT 마다 이관 받을 수 있는 W/O(같은 열쇠라 반납 처리의 이관 단계와 캐시를 함께 쓴다).
 * 품목이 같은 LOT 은 답도 같지만 서버가 LOT 으로 묻게 되어 있어 LOT 마다 묻는다(한 단계의 LOT 은 많지 않다).
 */
export const useTransferTargetsOfLots = (workOrderId: number, lotIds: readonly number[]) => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: fieldReturnKeys.transferTargets(workOrderId, lotId),
      queryFn: (): Promise<TransferTargets> =>
        runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}/transfer-targets', {
            params: { path: { workOrderId }, query: { lotId } },
          }),
        ),
    })),
  });
};

/**
 * 그 W/O 의 이관 기록 — 이관한 것과 이관 받은 것이 함께 온다(취소한 줄 포함). 단말은 `workHistory=true` 로만 읽는다.
 * ⚠ 이 읽기는 단말에 배정된 공정의 W/O 만 열려 있어 반납 단말이 못 읽는 W/O 가 있다 — 못 읽으면 목록 없이 간다
 *    (이 단말이 방금 이관한 것은 화면이 따로 들고 있다).
 */
export const useFieldReturnTransfers = (workOrderId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.transfers(workOrderId),
    retry: false,
    queryFn: async (): Promise<CloseAdjustment[]> => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/close-adjustments', {
          params: { path: { workOrderId }, query: { workHistory: true, kind: 'TRANSFER' } },
        }),
      );
      return data.items;
    },
  });
};
