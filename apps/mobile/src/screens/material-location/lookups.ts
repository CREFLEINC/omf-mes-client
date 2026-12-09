import { useQueries, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { InventoryBalance } from './queries';

type Client = ReturnType<typeof useApiClient>['client'];

/**
 * 참조 값 하나의 표기 상태. 다섯 갈래를 뭉개면 본 자료가 이름보다 먼저 온 순간
 * 정상 값이 unknown 으로 보이고, 그 문구는 값이 잘못됐다는 뜻으로 읽힌다.
 * 어느 갈래에도 내부 번호를 담지 않는다 — 담을 자리가 없으면 화면으로 샐 경로도 없다.
 */
export type ReferenceState =
  | { kind: 'empty' }
  | { kind: 'named'; label: string }
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' };

export type ReferenceResolver = (id: number | null | undefined) => ReferenceState;

export interface ReferenceNames {
  warehouse: ReferenceResolver;
  location: ReferenceResolver;
  item: ReferenceResolver;
  /** 품목명. 잔액이 실어 오거나 품목을 되짚어 받은 것 — 아직 모르면 null. */
  itemName: (id: number | null | undefined) => string | null;
  uom: ReferenceResolver;
}

/**
 * 위치 표기 — 이름이 코드와 같으면 한 번만 적는다. 사람이 만든 위치는 이름을 따로 주지 않으면 코드가 이름이라
 * 「RKW9-Z01-R001 (RKW9-Z01-R001)」처럼 같은 값이 두 번 나왔다(PDA 사용성 점검 2-5). 다르면 이름을 앞에 둔다 —
 * 서버가 만든 위치는 「창고 전체」 같은 이름이 뜻이고 코드는 덧붙는 값이다.
 */
export const locationLabelOf = (code: string, name: string | null | undefined): string => {
  const place = placeOf(code, name);

  return place.sub === null ? place.main : `${place.main} (${place.sub})`;
};

/** 위치를 앞(크게) · 뒤(작게)로 가른다 — 이름이 코드와 다르면 이름이 앞, 코드가 뒤. 같으면 코드 하나. */
export const placeOf = (
  code: string,
  name: string | null | undefined,
): { main: string; sub: string | null } => {
  const named = name?.trim() ?? '';

  return named === '' || named === code ? { main: code, sub: null } : { main: named, sub: code };
};

export const lookupKeys = {
  item: (id: number) => ['material-location-item', id] as const,
  uoms: () => ['material-location-uoms'] as const,
};

interface ItemLabel {
  itemCode: string;
  itemName: string;
}

const fetchItem = async (client: Client, itemId: number): Promise<ItemLabel> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  return { itemCode: data.item.itemCode, itemName: data.item.itemName };
};

/** 잔액이 실어 온 이름으로 푼다. 못 찾은 것과 값이 없는 것을 가른다. */
const fromLabels = (labels: Map<number, string>): ReferenceResolver => {
  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const label = labels.get(id);

    return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
  };
};

const useItemNames = (
  ids: number[],
): { code: ReferenceResolver; name: (id: number) => string | null } => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: lookupKeys.item(id),
      queryFn: () => fetchItem(client, id),
    })),
  });
  const byId = new Map<number, UseQueryResult<ItemLabel>>(
    ids
      .map((id, index) => [id, results[index]] as const)
      .filter((entry): entry is [number, UseQueryResult<ItemLabel>] => entry[1] !== undefined),
  );

  const code: ReferenceResolver = (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const result = byId.get(id);

    if (result === undefined) {
      return { kind: 'unknown' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    return result.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: result.data.itemCode };
  };

  return { code, name: (id) => byId.get(id)?.data?.itemName ?? null };
};

const useUomNames = (enabled: boolean): ReferenceResolver => {
  const { client } = useApiClient();
  // 단위는 단건 조회가 없어 목록으로 받는다. 미사용 단위를 참조하는 과거 재고가 오면
  // 기본 조회로는 이름이 비어 보인다.
  const results = useQueries({
    queries: [
      {
        queryKey: lookupKeys.uoms(),
        enabled,
        queryFn: async () => {
          const data = await runRequest(() =>
            client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
          );

          return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
        },
      },
    ],
  });
  const result = results[0];

  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    if (result === undefined || result.isError) {
      return { kind: 'failed' };
    }

    if (result.data === undefined) {
      return { kind: 'loading' };
    }

    const label = result.data.get(id);

    return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
  };
};

/**
 * 잔액 응답의 내부 번호를 이름으로 푼다.
 *
 * 창고·위치·품목의 이름이 응답에 실려 온다 - 되짚어 부르지 않는다. 줄마다 단건 조회를 하면
 * 잔액이 있는 자리 수만큼 요청이 늘고, 이름이 본 자료보다 늦게 와 그 사이 화면이 값을 못
 * 읽은 것처럼 보인다.
 *
 * 이름은 위치 축이 접히면 비어 온다(`groupBy` 가 LOCATION 이 아닐 때). 이 화면은 위치별로
 * 물으므로 채워져 오지만, 비어 오는 것을 오류로 읽지 않는다.
 */
export const useReferenceNames = (
  balances: InventoryBalance[],
  itemId?: number | null,
): ReferenceNames => {
  const warehouseNames = new Map<number, string>();
  const locationLabels = new Map<number, string>();
  const itemCodes = new Map<number, string>();
  const itemNames = new Map<number, string>();

  for (const balance of balances) {
    if (
      balance.warehouseId !== null &&
      balance.warehouseId !== undefined &&
      balance.warehouseName !== null &&
      balance.warehouseName !== undefined
    ) {
      warehouseNames.set(balance.warehouseId, balance.warehouseName);
    }

    if (
      balance.locationId !== null &&
      balance.locationId !== undefined &&
      balance.locationCode !== null &&
      balance.locationCode !== undefined
    ) {
      /* 코드만으로는 어느 위치인지 사람이 못 읽는다. 이름이 코드와 다르면 함께 보인다. */
      locationLabels.set(
        balance.locationId,
        locationLabelOf(balance.locationCode, balance.locationName),
      );
    }

    if (balance.itemName !== undefined) {
      itemNames.set(balance.itemId, balance.itemName);
    }

    if (balance.itemCode !== undefined) {
      itemCodes.set(balance.itemId, balance.itemCode);
    }
  }

  /*
   * 스캔한 LOT 의 품목만 되짚어 부른다 - 그 LOT 의 잔액이 한 자리도 없으면 응답에 품목 코드가
   * 실려 올 곳이 없다.
   *
   * 잔액이 LOT 보다 늦게 오면 그 사이에 한 번 나갈 수 있다. 잔액이 온 뒤에는 멈추고, 나간
   * 요청도 같은 코드를 돌려준다 - 로딩 여부를 여기서 가르려면 부르는 쪽이 그 상태를 함께
   * 넘겨야 해서 이 정도로 둔다.
   */
  const missingItemIds =
    itemId === null || itemId === undefined || itemCodes.has(itemId) ? [] : [itemId];
  const fetchedItem = useItemNames(missingItemIds);
  const fromBalances = fromLabels(itemCodes);
  // 단위 목록은 LOT 을 찾기 전에는 쓸 자리가 없다. 스캔 전에 부르면 오프라인 기동에서
  // 아무도 읽지 않을 실패가 하나 생긴다.
  const scanned = balances.length > 0 || missingItemIds.length > 0;

  return {
    warehouse: fromLabels(warehouseNames),
    location: fromLabels(locationLabels),
    item: (id) => {
      const found = fromBalances(id);

      return found.kind === 'unknown' ? fetchedItem.code(id) : found;
    },
    itemName: (id) =>
      id === null || id === undefined ? null : (itemNames.get(id) ?? fetchedItem.name(id)),
    uom: useUomNames(scanned),
  };
};
