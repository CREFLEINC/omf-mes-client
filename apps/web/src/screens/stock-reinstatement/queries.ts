import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import type {
  DecisionResponse,
  DecisionView,
  LocationResponse,
  LotDetailResponse,
  LotHoldResponse,
  LotStatusResponse,
  NonconformanceResponse,
  PageMeta,
  SelectOption,
  StockReinstatementCreate,
  StockReinstatementResponse,
  WarehouseResponse,
} from './types';
import { toDecisionView } from './types';

type Client = ApiClient['client'];

const ROOT = 'stock-reinstatement';
export const reinstatementKeys = {
  all: [ROOT] as const,
  decision: (id: number | null) => [ROOT, 'decision', id] as const,
  nonconformance: (id: number | null) => [ROOT, 'nonconformance', id] as const,
  lot: (id: number | null) => [ROOT, 'lot', id] as const,
  lotStatus: (id: number | null) => [ROOT, 'lot-status', id] as const,
  holds: (id: number | null) => [ROOT, 'holds', id] as const,
  locations: (id: number | null) => [ROOT, 'locations', id] as const,
  itemType: (id: number | null) => [ROOT, 'item-type', id] as const,
};

export const useDecision = (id: number | null): UseQueryResult<DecisionView> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reinstatementKeys.decision(id),
    enabled: id !== null,
    queryFn: async () => {
      if (id === null) throw new Error('판정을 고르기 전에는 상세를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/quality/disposition-decisions/{dispositionDecisionId}', {
          params: { path: { dispositionDecisionId: id } },
        }),
      );
      return toDecisionView(data);
    },
  });
};

const useSelectedQuery = <TData>(
  key: readonly unknown[],
  enabled: boolean,
  fetcher: (client: Client) => Promise<TData>,
): UseQueryResult<TData> => {
  const { client } = useApiClient();
  return useQuery({ queryKey: key, enabled, queryFn: () => fetcher(client) });
};

export const useNonconformance = (id: number | null): UseQueryResult<NonconformanceResponse> =>
  useSelectedQuery(reinstatementKeys.nonconformance(id), id !== null, async (client) => {
    if (id === null) throw new Error('부적합을 고르기 전에는 조회하지 않습니다.');
    return runRequest(() =>
      client.GET('/quality/nonconformances/{nonconformanceId}', {
        params: { path: { nonconformanceId: id } },
      }),
    );
  });

export const useLotDetail = (lotId: number | null): UseQueryResult<LotDetailResponse> =>
  useSelectedQuery(reinstatementKeys.lot(lotId), lotId !== null, async (client) => {
    if (lotId === null) throw new Error('LOT을 고르기 전에는 조회하지 않습니다.');
    return runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }));
  });

export const useLotStatus = (
  lotId: number | null,
  itemId: number | null,
  lotNo: string | null,
): UseQueryResult<LotStatusResponse | null> =>
  useSelectedQuery(reinstatementKeys.lotStatus(lotId), lotId !== null, async (client) => {
    if (lotId === null || itemId === null || lotNo === null) {
      throw new Error('LOT 식별값이 서기 전에는 상태를 조회하지 않습니다.');
    }
    const data = await runRequest(() =>
      client.GET('/quality/lot-statuses', {
        /*
         * LOT 종류로 거르지 않는다 — 반품 제품도, 특채·처분 정상을 받은 자재도 이 화면에 온다(#207).
         * 처분 유형으로 종류를 짐작하면 「제품 + 특채」·「자재 + 처분 정상」에서 LOT 을 못 찾는다. id 로 고른다.
         */
        params: { query: { itemId, q: lotNo, size: 50 } },
      }),
    );
    return data.items.find((item) => item.lotId === lotId) ?? null;
  });

/** 품목유형 — 대상 창고를 그 유형에 맞는 창고로 좁힌다(omf-all-around#375 · PDA 적치와 같은 규칙). */
export const useItemType = (itemId: number | null): UseQueryResult<string> =>
  useSelectedQuery(reinstatementKeys.itemType(itemId), itemId !== null, async (client) => {
    if (itemId === null) throw new Error('품목을 알기 전에는 품목유형을 조회하지 않습니다.');
    const data = await runRequest(() =>
      client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
    );
    return data.item.itemTypeCode;
  });

export const useOpenHolds = (lotId: number | null): UseQueryResult<LotHoldResponse[]> =>
  useSelectedQuery(reinstatementKeys.holds(lotId), lotId !== null, async (client) => {
    if (lotId === null) throw new Error('LOT을 고르기 전에는 보류를 조회하지 않습니다.');
    const data = await runRequest(() =>
      client.GET('/quality/lot-holds', { params: { query: { lotId, open: true } } }),
    );
    return data.items;
  });

export interface Lookups {
  warehouses: WarehouseResponse[];
  releaseReasons: SelectOption[];
  /** 보류 사유 이름 — 「해제할 보류」 선택지에 코드 대신 이름을 쓴다. 끈 코드도 지난 보류에 남아 있어 모두 받는다. */
  holdReasons: SelectOption[];
  reinstatementReasons: SelectOption[];
  uoms: SelectOption[];
}

const nameOf = (value: string | null | undefined, fallback: string): string =>
  value === undefined || value === null || value.trim() === '' ? fallback : value;

export const useLookups = (): UseQueryResult<Lookups> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [ROOT, 'lookups'],
    queryFn: async () => {
      const [warehouses, releaseReasons, reinstatementReasons, uoms, holdReasons] =
        await Promise.all([
          runRequest(() =>
            client.GET('/mdm/warehouses', {
              params: { query: { includeInactive: false, size: 200 } },
            }),
          ),
          runRequest(() =>
            client.GET('/mdm/code-values', {
              params: { query: { codeGroupCode: 'LOT_HOLD_RELEASE_REASON' } },
            }),
          ),
          runRequest(() =>
            client.GET('/mdm/code-values', {
              params: { query: { codeGroupCode: 'STOCK_REINSTATEMENT_REASON' } },
            }),
          ),
          runRequest(() =>
            client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
          ),
          runRequest(() =>
            client.GET('/mdm/code-values', {
              params: { query: { codeGroupCode: 'LOT_HOLD_REASON' } },
            }),
          ),
        ]);
      const codeOptions = (items: typeof releaseReasons.items): SelectOption[] =>
        items
          .filter((item) => item.isActive)
          .map((item) => ({
            value: item.code,
            /* 표시명은 고른 언어의 다국어 컬럼이 먼저, 기본 이름이 fallback(G-33). */
            label: masterName(item, nameOf(item.codeName, item.code)),
          }));
      return {
        warehouses: warehouses.items,
        releaseReasons: codeOptions(releaseReasons.items),
        reinstatementReasons: codeOptions(reinstatementReasons.items),
        holdReasons: holdReasons.items.map((item) => ({
          value: item.code,
          label: masterName(item, nameOf(item.codeName, item.code)),
        })),
        uoms: uoms.items.map((uom) => ({ value: String(uom.uomId), label: uom.uomCode })),
      };
    },
  });
};

export const useLocations = (warehouseId: number | null): UseQueryResult<LocationResponse[]> =>
  useSelectedQuery(
    reinstatementKeys.locations(warehouseId),
    warehouseId !== null,
    async (client) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, includeInactive: false, size: 200 } },
        }),
      );
      return data.items;
    },
  );

export const useReinstate = (
  onSuccess: (data: StockReinstatementResponse) => void,
): MasterWriteResult<StockReinstatementCreate> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/stock-reinstatements', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [reinstatementKeys.all],
    knownFields: [
      'dispositionDecisionId',
      'lot',
      'lotHoldId',
      'toWarehouseId',
      'toLocationId',
      'qty',
      'uomId',
      'releaseReasonCode',
      'reasonCode',
      'businessDate',
      'occurredAt',
      'remarks',
    ],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
