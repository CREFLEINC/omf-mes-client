import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  OPEN_ORDER_STATUS,
  type MaterialIssueRequest,
  type PickingLine,
  type PickingOrder,
} from './picking';

export const pickingKeys = {
  orders: () => ['picking-orders'] as const,
  order: (pickingOrderId: number | null) => ['picking-order', pickingOrderId] as const,
  request: (materialIssueRequestId: number | null) =>
    ['picking-issue-request', materialIssueRequestId] as const,
  /** LOT 재고 전부(출고 확정 뒤 무효로 — G2 5차). */
  stocks: () => ['picking-lot-stock'] as const,
  stock: (lotId: number | null, warehouseId: number | null, locationId: number | null) =>
    ['picking-lot-stock', lotId, warehouseId, locationId] as const,
};

/** 피킹 지시의 원천이 자재 출고 요청일 때만 도착 위치가 있다. 출하 요청은 다른 화면 몫이다. */
export const MATERIAL_ISSUE_REQUEST = 'MATERIAL_ISSUE_REQUEST';

const PAGE_SIZE = 100;

/**
 * 이 단말이 집을 수 있는 피킹 지시.
 *
 * ⛔ 담당자로 좁히지 않는다. 좁히면 담당이 빈 지시가 아무에게도 보이지 않고, 다른 공장 사람이
 * 배정된 지시도 현장에서 사라진다 - 둘 다 실기에서 만났다. 단말 토큰의 공장 밖은 서버가
 * 거절하므로 화면이 더 좁힐 까닭이 없다.
 *
 * 아직 출고할 수 있는 것만 받는다. 전기된 지시가 목록에 남으면 작업자가 그것을 다시 열고,
 * 라인의 집은 양이 출고 뒤에도 그대로라 같은 수량이 한 번 더 나간다.
 *
 * 쪽을 이어 받는다. 한 쪽만 받으면 뒤쪽 지시가 통째로 빠지는데, 화면은 그것을 받은 지시가
 * 없다고 말한다 - 모자랐다는 신호 없이 사실과 반대되는 문장이 작업자에게 간다.
 *
 * ⛔ 출하 요청에서 나온 지시는 뺀다. 한 표에 자재 피킹과 제품 출하 피킹이 함께 살고 이 값이
 * 둘을 가른다. 두면 남의 화면 일감을 여기서 자재 출고로 내보낼 수 있다. 조회에는 그 축이 없어
 * 받아서 버린다 - 유형 축을 열어 달라는 요청은 따로 올려 두었다.
 */
export const usePickingOrders = (): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.orders(),
    queryFn: async () => {
      const orders: PickingOrder[] = [];
      /* 쪽 끝은 받은 수로 잰다. 거른 뒤의 수로 재면 버린 만큼 더 돌다가 끝나지 않는다. */
      let received = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              /* 피처 021 — LOT 통째 지시서(생산 창고 W/O 출고)는 「생산창고 출고」(M-01-16) 몫이다(FR-020). */
              query: { statusCode: OPEN_ORDER_STATUS, wholeLot: false, page, size: PAGE_SIZE },
            },
          }),
        );

        received += data.items.length;
        orders.push(
          ...data.items.filter((each) => each.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST),
        );

        /* 빈 쪽도 끝으로 본다. 전체 건수만 믿으면 그 값이 틀렸을 때 영원히 돈다. */
        if (data.items.length === 0 || received >= data.page.total) {
          return orders;
        }
      }
    },
  });
};

export interface PickingOrderDetail {
  order: PickingOrder;
  lines: PickingLine[];
}

/**
 * 지시의 라인들.
 *
 * 보류 여부와 선출 순위를 서버가 함께 내려준다 - 화면이 별도 호출로 세지 않고 다시 계산하지도
 * 않는다. 사람이 읽을 값(품목 코드·LOT 번호·위치 코드)도 응답에 들어 있어 마스터를 되짚지
 * 않는다. 오프라인에서는 그 마스터를 갱신할 수 없기 때문이다.
 */
export const usePickingOrder = (
  pickingOrderId: number | null,
): UseQueryResult<PickingOrderDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.order(pickingOrderId),
    enabled: pickingOrderId !== null,
    /*
     * 열 때마다 서버에 다시 묻는다. 이 값에 담긴 것을 더해 얼마를 집을지 정하고, 그 결과가
     * 되돌릴 수 없는 재고 차감이다 - 목록으로 나가 있는 사이 셸이 큐를 비우면 담긴 것이
     * 셈에서 빠지는데, 낡은 응답이 남아 있으면 화면이 안 집은 것으로 보인다.
     */
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (pickingOrderId === null) {
        throw new Error('지시를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId } },
        }),
      );

      return { order: data.pickingOrder, lines: data.lines };
    },
  });
};

/**
 * 이 피킹이 나온 자재 출고 요청.
 *
 * 집은 것을 어디로 가져가는지가 여기에만 있다 - 피킹 지시에는 도착 위치가 없다. 화면이
 * 말하지 않으면 어디에 두는지가 사람의 기억에만 남는다.
 */
export const useIssueRequest = (
  materialIssueRequestId: number | null,
): UseQueryResult<MaterialIssueRequest> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.request(materialIssueRequestId),
    enabled: materialIssueRequestId !== null,
    queryFn: async () => {
      if (materialIssueRequestId === null) {
        throw new Error('지시를 고르기 전에는 출고 요청을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
          params: { path: { materialIssueRequestId } },
        }),
      );

      return data.materialIssueRequest;
    },
  });
};

/**
 * 스캔한 LOT 의 지금 재고(기본 단위) — 「LOT 재고 700 EA (7봉지)」와 남은 봉지 검사가 쓴다(005 US6 · FR-034).
 *
 * 재고 줄의 현재고(`onHandQty`)를 더한다. 피킹만으로는 현재고가 줄지 않으므로 화면이 집어 둔 양을
 * 빼서 보인다(`screen.tsx`). 받지 못하면 재고 줄을 세우지 않을 뿐 피킹은 막지 않는다 — 판정은 서버다.
 * 열 때마다 다시 묻는다 — 출고 뒤의 값이 앞 응답에 남으면 남은 봉지를 많게 보인다.
 */
/**
 * 피킹 위치의 LOT 재고 — 라인의 출발 창고 · 위치(`warehouseId` · `locationId`) 한 곳만 센다(G2 M-a). 모든 위치를 더하면 다른 위치나
 * 이미 다른 라인으로 나간 양까지 피킹할 수 있는 재고로 보인다.
 */
export const useLotStock = (
  lotId: number | null,
  place: { warehouseId: number; locationId: number } | null = null,
): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.stock(lotId, place?.warehouseId ?? null, place?.locationId ?? null),
    enabled: lotId !== null,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      if (lotId === null) {
        throw new Error('LOT 을 확인하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query:
              place === null
                ? { lotId, groupBy: 'LOT', size: PAGE_SIZE }
                : {
                    lotId,
                    groupBy: 'LOCATION',
                    warehouseId: place.warehouseId,
                    locationId: place.locationId,
                    size: PAGE_SIZE,
                  },
          },
        }),
      );

      /* 위치를 주었으면 그 위치 줄만(위치 칸이 없는 줄은 서버가 이미 거른 것으로 본다). */
      const rows = data.items.filter(
        (balance) =>
          balance.lotId === lotId &&
          (place === null ||
            balance.locationId === undefined ||
            balance.locationId === null ||
            balance.locationId === place.locationId),
      );

      /* 줄이 없는 것을 0 으로 읽으면 남은 봉지가 0 이 되어 피킹이 막힌다. 모르는 것으로 둔다. */
      return rows.length === 0 ? null : rows.reduce((total, row) => total + row.onHandQty, 0);
    },
  });
};
