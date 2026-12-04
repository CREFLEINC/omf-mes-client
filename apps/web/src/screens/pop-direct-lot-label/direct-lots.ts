import type { DirectRegistrationLot } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { runRequest } from '../../patterns/request';

/**
 * P-06-03 직접 등록 LOT 라벨 — 목록과 그 판정(omf-all-around#376).
 *
 * ⭐ 재고 직접 등록이 만든 LOT 과 그 라벨 발행 요약은 서버가 준다(`GET /inventory/stock-direct-registration-lots`).
 *    미출력 판정·건수도 서버 것이다 — 화면이 다시 세지 않는다. 자재는 자재 LOT 라벨, 생산·반제품은 생산 LOT 라벨
 *    (`documentTypeCode`).
 */
export type { DirectRegistrationLot };

/** 보기 — 서버 `labelState` 와 같다. 미출력은 반영 오래된 순, 출력됨은 최근 발행 순(서버 차례 그대로). */
export type LabelState = 'UNPRINTED' | 'PRINTED';

/** 인쇄가 실패한 마지막 발행 — 미출력으로 남는다(서버 판정과 같다). */
export const PRINT_FAILED = 'FAILED';

export const directLotKeys = {
  all: ['stock-direct-registration-lots'] as const,
  list: (plantId: number | null, state: LabelState) =>
    ['stock-direct-registration-lots', plantId, state] as const,
};

export interface DirectLotList {
  items: DirectRegistrationLot[];
  /** 이 공장의 미출력 직접 등록 LOT 수 — 서버가 센다. */
  unprintedCount: number;
}

type Client = ReturnType<typeof useApiClient>['client'];

const fetchPage = (
  client: Client,
  plantId: number,
  state: LabelState,
  page: number,
  size: number,
  lotNo?: string,
) =>
  runRequest(() =>
    client.GET('/inventory/stock-direct-registration-lots', {
      params: {
        query: {
          plantId,
          labelState: state,
          page,
          size,
          ...(lotNo === undefined ? {} : { lotNo }),
        },
      },
    }),
  );

/** 직접 등록 LOT 목록 — 쪽을 끝까지 받는다(오래된 미출력이 뒷쪽에 밀려 놓치지 않게). */
export const useDirectRegistrationLots = (
  plantId: number | null,
  state: LabelState,
): UseQueryResult<DirectLotList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: directLotKeys.list(plantId, state),
    enabled: plantId !== null,
    queryFn: async () => {
      let unprintedCount = 0;
      const all = await fetchAllPages(async (page, size) => {
        const data = await fetchPage(client, plantId ?? 0, state, page, size);

        if (page === 1) unprintedCount = data.unprintedCount;

        return data;
      });

      return { items: all.items, unprintedCount };
    },
  });
};

export interface FoundLot {
  state: LabelState;
  lot: DirectRegistrationLot;
}

/**
 * 스캔한 번호로 직접 등록 LOT 을 서버에 묻는다(두 보기 모두 · `lotNo` 부분 일치).
 * 번호가 똑같은 것을 먼저 고르고, 없으면 두 보기를 통틀어 하나만 걸렸을 때 그것. 못 찾으면 `null`.
 */
export const findDirectLot = async (
  client: Client,
  plantId: number,
  code: string,
): Promise<FoundLot | null> => {
  const [unprinted, printed] = await Promise.all(
    (['UNPRINTED', 'PRINTED'] as const).map(async (state) => {
      const data = await fetchPage(client, plantId, state, 1, 50, code);

      return data.items.map((lot): FoundLot => ({ state, lot }));
    }),
  );
  const all = [...(unprinted ?? []), ...(printed ?? [])];
  const exact = all.find((each) => each.lot.lotNo === code);

  if (exact !== undefined) return exact;

  return all.length === 1 ? (all[0] ?? null) : null;
};

/** 라벨 발행 기록이 한 번이라도 있으면 다음은 재발행이라 사유가 필요하다(서버 422). */
export const needsReissueReason = (lot: DirectRegistrationLot): boolean => lot.labelIssue !== null;

/** 찾기 칸 — LOT 번호, 품목코드·품명. 대소문자는 가리지 않는다. */
export const matchesDirectLot = (lot: DirectRegistrationLot, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [lot.lotNo, lot.item.itemCode, lot.item.itemName].some((value) =>
    value.toLocaleLowerCase('en-US').includes(needle),
  );
};

/** 자재 LOT 라벨 면에 실을 값 — 공급사·패키징은 없다(직접 등록은 입하를 거치지 않는다). */
export const toMaterialLabelLot = (lot: DirectRegistrationLot): MaterialLotLabelLot => ({
  itemCode: lot.item.itemCode,
  itemName: lot.item.itemName,
  lotNo: lot.lotNo,
  lotQty: lot.labelQty,
  uomCode: lot.uomCode,
  supplierCode: null,
  supplierName: null,
  package: null,
});
