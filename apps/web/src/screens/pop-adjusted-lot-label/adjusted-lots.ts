import type { AdjustedLotLabel } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { runRequest } from '../../patterns/request';

/**
 * P-06-04 수량 변경 라벨 — 목록과 그 판정(omf-all-around#408).
 *
 * ⭐ 이 단말 창고에서 재고 조정·실사로 수량이 바뀐 LOT 과 라벨 상태는 서버가 준다(`GET /inventory/adjusted-lot-labels`).
 *    창고는 서버가 단말의 것으로 정한다 — 화면이 창고를 보내지 않는다. 출력 대기 판정·건수·라벨 수량도 서버 것이다.
 */
export type { AdjustedLotLabel };

/** 보기 — 서버 `labelState` 와 같다. 출력 대기는 최근 조정 순, 출력 완료는 최근 출력 순(서버 차례 그대로). */
export type LabelState = 'PENDING' | 'DONE';

export const adjustedLotKeys = {
  all: ['adjusted-lot-labels'] as const,
  list: (state: LabelState) => ['adjusted-lot-labels', state] as const,
};

export interface AdjustedLotList {
  items: AdjustedLotLabel[];
  /** 이 창고의 출력 대기 LOT 수 — 서버가 센다. */
  pendingCount: number;
}

type Client = ReturnType<typeof useApiClient>['client'];

const fetchPage = (client: Client, state: LabelState, page: number, size: number, lotNo?: string) =>
  runRequest(() =>
    client.GET('/inventory/adjusted-lot-labels', {
      params: {
        query: { labelState: state, page, size, ...(lotNo === undefined ? {} : { lotNo }) },
      },
    }),
  );

/** 수량 변경 LOT 목록 — 쪽을 끝까지 받는다. 창고 없는 단말이면 부르지 않는다(서버가 401). */
export const useAdjustedLots = (
  enabled: boolean,
  state: LabelState,
): UseQueryResult<AdjustedLotList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adjustedLotKeys.list(state),
    enabled,
    queryFn: async () => {
      let pendingCount = 0;
      const all = await fetchAllPages(async (page, size) => {
        const data = await fetchPage(client, state, page, size);

        if (page === 1) pendingCount = data.pendingCount;

        return data;
      });

      return { items: all.items, pendingCount };
    },
  });
};

export interface FoundLot {
  state: LabelState;
  lot: AdjustedLotLabel;
}

/**
 * 스캔한 번호로 두 보기를 서버에 묻는다(`lotNo` 부분 일치). 번호가 똑같은 것을 먼저, 없으면 하나만 걸렸을 때 그것.
 */
export const findAdjustedLot = async (client: Client, code: string): Promise<FoundLot | null> => {
  const [pending, done] = await Promise.all(
    (['PENDING', 'DONE'] as const).map(async (state) => {
      const data = await fetchPage(client, state, 1, 50, code);

      return data.items.map((lot): FoundLot => ({ state, lot }));
    }),
  );
  const all = [...(pending ?? []), ...(done ?? [])];
  const exact = all.find((each) => each.lot.lotNo === code);

  if (exact !== undefined) return exact;

  return all.length === 1 ? (all[0] ?? null) : null;
};

/** 찾기 칸 — LOT 번호, 품목코드·품명. 대소문자는 가리지 않는다. */
export const matchesAdjustedLot = (lot: AdjustedLotLabel, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [lot.lotNo, lot.item.itemCode, lot.item.itemName].some((value) =>
    value.toLocaleLowerCase('en-US').includes(needle),
  );
};

/**
 * 자재 LOT 라벨 면에 실을 값. 수량은 지금 창고 재고(`qty`)다.
 * ⭐ 패키징 줄(「봉지 수 × 봉지당 수량」)은 뺀다 — 조정 뒤에는 맞지 않는다(명세 규칙).
 */
export const toMaterialLabelLot = (
  lot: AdjustedLotLabel,
  qty: number = lot.qty,
): MaterialLotLabelLot => ({
  itemCode: lot.item.itemCode,
  itemName: lot.item.itemName,
  lotNo: lot.lotNo,
  lotQty: qty,
  uomCode: lot.uomCode,
  supplierCode: lot.supplier?.supplierCode ?? null,
  supplierName: lot.supplier?.supplierName ?? null,
  package: null,
});
