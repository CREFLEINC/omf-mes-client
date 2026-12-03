import type { ErrorItem, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { masterName } from '../../patterns/master-name';
import { formatQty } from '../../patterns/package-qty';
import { runRequest } from '../../patterns/request';
import type {
  LinkKind,
  Location,
  LotTypeCode,
  PageMeta,
  Registration,
  RegistrationCreate,
  RoutingOperation,
  RowStatus,
  SelectOption,
  Warehouse,
} from './types';

type Item = components['schemas']['Item'];
type PurchaseOrderLine = components['schemas']['PurchaseOrderLineListItem'];
type ProductionOrder = components['schemas']['ProductionOrder'];

const ROOT = 'stock-direct-registration';

export interface ListQuery {
  plantId?: number;
  lotTypeCode?: LotTypeCode;
  statusCode?: RowStatus;
  registrationNo?: string;
  itemId?: number;
  warehouseId?: number;
  locationId?: number;
  lotNo?: string;
  sort?: 'createdAt,asc';
  page?: number;
  size: number;
}

export const registrationKeys = {
  all: [ROOT] as const,
  list: (query: ListQuery) => [ROOT, 'list', query] as const,
  detail: (id: number) => [ROOT, 'detail', id] as const,
  lookups: (plantId: number | null) => [ROOT, 'lookups', plantId] as const,
  locations: (warehouseId: number | null) => [ROOT, 'locations', warehouseId] as const,
  placeOptions: (warehouseIds: readonly number[]) => [ROOT, 'place-options', warehouseIds] as const,
  assignedLocations: (itemId: number | null) => [ROOT, 'assigned-locations', itemId] as const,
  item: (itemId: number | null) => [ROOT, 'item', itemId] as const,
  targetOperations: (itemId: number | null) => [ROOT, 'target-operations', itemId] as const,
  linkCandidates: (kind: LinkKind, plantId: number, itemId: number) =>
    [ROOT, 'link-candidates', kind, plantId, itemId] as const,
};

/** 쓰기 잠금 토큰(ETag)이 앉는 상세 경로 — 다시 상신이 쓴다. */
export const detailPathOf = (id: number): string =>
  `/inventory/stock-direct-registrations/${String(id)}`;

export const useRegistrations = (
  query: ListQuery,
  enabled: boolean,
): UseQueryResult<{
  items: Registration[];
  page: PageMeta;
  statusCounts: Record<RowStatus, number>;
}> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.list(query),
    enabled,
    queryFn: () =>
      runRequest(() => client.GET('/inventory/stock-direct-registrations', { params: { query } })),
  });
};

/**
 * 다시 상신 직전에 상세를 늘 새로 부른다 — 목적은 값이 아니라 `ETag`(잠금 토큰)다(재고조정과 같은 규칙).
 */
export const useDetailFetcher = (): ((id: number) => Promise<Registration>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  return (id) =>
    queryClient.fetchQuery({
      queryKey: registrationKeys.detail(id),
      staleTime: 0,
      queryFn: () =>
        runRequest(() =>
          client.GET('/inventory/stock-direct-registrations/{stockDirectRegistrationId}', {
            params: { path: { stockDirectRegistrationId: id } },
          }),
        ),
    });
};

/** 서버가 준 필드 오류를 칸 아래에 그리는 이름들. */
const FORM_FIELDS = [
  'lotTypeCode',
  'itemId',
  'quantity',
  'warehouseId',
  'locationId',
  'plantId',
  'targetRoutingOperationId',
  'manufacturedOn',
  'packageUomId',
  'packageCount',
  'qtyPerPackage',
  'reasonCode',
  'remarks',
];

export const useCreateRegistration = (
  onSuccess: (data: Registration) => void,
): MasterWriteResult<RegistrationCreate> => {
  const { client } = useApiClient();
  return useMasterWrite<RegistrationCreate, Registration>({
    request: (body, headers) =>
      client.POST('/inventory/stock-direct-registrations', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [registrationKeys.all],
    knownFields: FORM_FIELDS,
    onSuccess,
  });
};

export const useUpdateRegistration = (
  id: number | null,
  onSuccess: (data: Registration) => void,
): MasterWriteResult<RegistrationCreate> => {
  const { client } = useApiClient();
  return useMasterWrite<RegistrationCreate, Registration>({
    request: (body, headers) => {
      /* 없는 번호를 0으로 메우지 않는다 — 남의 등록 건을 고치는 요청이 나갈 수 있다. */
      if (id === null) throw new Error('고칠 등록 건이 없으면 다시 상신하지 않습니다.');
      return client.PUT('/inventory/stock-direct-registrations/{stockDirectRegistrationId}', {
        params: {
          path: { stockDirectRegistrationId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      });
    },
    etagPath: id === null ? null : detailPathOf(id),
    invalidateKeys: [registrationKeys.all],
    knownFields: FORM_FIELDS,
    onSuccess,
  });
};

export interface Lookups {
  warehouses: Warehouse[];
  /** 고를 수 있는 사유(사용 중인 것만). */
  reasonOptions: SelectOption[];
  /** 목록에서 사유 코드를 이름으로 — 사용 안 함 사유도 포함. */
  reasonNames: ReadonlyMap<string, string>;
  uoms: { uomId: number; uomCode: string; uomName: string }[];
}

export const useLookups = (plantId: number | null): UseQueryResult<Lookups> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.lookups(plantId),
    queryFn: async () => {
      const [warehouses, reasons, uoms] = await Promise.all([
        runRequest(() =>
          client.GET('/mdm/warehouses', {
            params: {
              query: {
                ...(plantId === null ? {} : { plantId }),
                isDefect: false,
                includeInactive: false,
                size: 200,
              },
            },
          }),
        ),
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: {
              query: {
                codeGroupCode: 'STOCK_DIRECT_REGISTRATION_REASON',
                includeInactive: true,
                size: 100,
              },
            },
          }),
        ),
        runRequest(() => client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } })),
      ]);
      const labelOf = (item: (typeof reasons.items)[number]): string =>
        masterName(item, item.codeName.trim() === '' ? item.code : item.codeName);
      return {
        warehouses: warehouses.items.filter(
          (warehouse) => warehouse.isActive && !warehouse.isDefect,
        ),
        reasonOptions: reasons.items
          .filter((item) => item.isActive)
          .map((item) => ({ value: item.code, label: labelOf(item) })),
        reasonNames: new Map(reasons.items.map((item) => [item.code, labelOf(item)])),
        uoms: uoms.items.map((uom) => ({
          uomId: uom.uomId,
          uomCode: uom.uomCode,
          uomName: uom.uomName,
        })),
      };
    },
  });
};

/** 고른 창고의 사용 중인 위치 전부(적치 대기 · 창고 전체 포함 — 기본값이 그 위치다). */
export const useLocations = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.locations(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, includeInactive: false, size: 200 } },
        }),
      );
      return data.items.filter(
        (location) => location.isActive && location.warehouseId === warehouseId,
      );
    },
  });
};

/**
 * 품목 지정 위치 — 기준정보 위치의 지정 품목(`GET /mdm/locations?itemId`, omf-all-around#376). 사용 중인 위치만.
 * 반제품은 창고를 받지 않아 부르지 않는다.
 */
export const useAssignedLocations = (
  itemId: number | null,
  enabled: boolean,
): UseQueryResult<Location[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.assignedLocations(itemId),
    enabled: enabled && itemId !== null,
    queryFn: async () => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 지정 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { itemId, includeInactive: false, size: 50 } },
        }),
      );
      return data.items.filter((location) => location.isActive);
    },
  });
};

/**
 * 창고를 고르면 넣을 위치 — 생산지시 도착 위치와 같은 규칙(`production-order/process/arrival-location.ts`):
 * 사람이 만든 위치가 있으면 「적치 대기」, 없으면 「창고 전체」.
 */
export const defaultLocationOf = (locations: readonly Location[]): Location | undefined => {
  const divided = locations.some((location) => location.systemRoleCode === null);
  const role = divided ? 'PUTAWAY_STAGING' : 'WAREHOUSE_WHOLE';
  return locations.find((location) => location.systemRoleCode === role);
};

export const useItem = (itemId: number | null): UseQueryResult<Item> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.item(itemId),
    enabled: itemId !== null,
    queryFn: async () => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
      );
      return data.item;
    },
  });
};

/**
 * 반제품의 투입할 공정 — 품목의 쓸 수 있는 Routing(기본 개정이 있으면 그것, 없으면 최신)의 공정 중 첫 공정을 뺀 것.
 * 쓸 수 있는 개정이 없으면 빈 목록.
 */
export const useTargetOperations = (
  itemId: number | null,
  enabled: boolean,
): UseQueryResult<RoutingOperation[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.targetOperations(itemId),
    enabled: enabled && itemId !== null,
    queryFn: async () => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 공정을 조회하지 않습니다.');
      const routings = await runRequest(() =>
        client.GET('/planning/routings', { params: { query: { itemId, usableOnly: true } } }),
      );
      const routing =
        routings.items.find((candidate) => candidate.isDefault === true) ?? routings.items[0];
      if (routing === undefined) return [];
      const operations = await runRequest(() =>
        client.GET('/planning/routings/{routingId}/operations', {
          params: { path: { routingId: routing.routingId } },
        }),
      );
      return [...operations.items]
        .sort((left, right) => left.operationSeq - right.operationSeq)
        .slice(1);
    },
  });
};

/**
 * 조회 상자 「창고/위치」 선택지 — 창고마다 「창고 전체」와 그 창고의 위치(사용 중지 포함 · 지난 이력을 찾는 조건)를 묶는다.
 * 값은 `w:<창고 id>` · `l:<위치 id>`. 위치는 창고를 주어야 받으므로 창고마다 한 번씩 부른다(창고 수는 공장당 수십 개 안쪽).
 */
export const usePlaceOptions = (
  warehouses: readonly Warehouse[] | undefined,
): UseQueryResult<{ label: string; options: SelectOption[] }[]> => {
  const { client } = useApiClient();
  const ids = (warehouses ?? []).map((warehouse) => warehouse.warehouseId);
  return useQuery({
    queryKey: registrationKeys.placeOptions(ids),
    enabled: warehouses !== undefined,
    queryFn: async () =>
      Promise.all(
        (warehouses ?? []).map(async (warehouse) => {
          const data = await runRequest(() =>
            client.GET('/mdm/locations', {
              params: {
                query: { warehouseId: warehouse.warehouseId, includeInactive: true, size: 200 },
              },
            }),
          );
          const name = warehouse.warehouseName;
          return {
            label: name,
            options: [
              {
                value: `w:${String(warehouse.warehouseId)}`,
                label: messages.stockDirectRegistration.filters.placeWhole(name),
              },
              ...data.items
                /* 「창고 전체」 시스템 위치는 위 「창고 전체」 선택지와 겹친다. */
                .filter((location) => location.systemRoleCode !== 'WAREHOUSE_WHOLE')
                .map((location) => ({
                  value: `l:${String(location.locationId)}`,
                  label: `${name} / ${location.locationCode}`,
                })),
            ],
          };
        }),
      ),
  });
};

/** [발주 연결] · [작업지시 연결] 후보 한 줄(omf-all-around#383). */
export interface LinkCandidate {
  id: number;
  label: string;
}

/** 소수 수량을 더하고 뺀 끝자리 오차 — 꼭 맞는 한도를 «모자람»으로 보지 않는다. */
const QTY_EPSILON = 1e-9;

/** 받아 둔 후보 — `room` 은 P/O 라인이 더 받을 수 있는 수량(ERP W/O 는 없음). */
interface RoomedCandidate extends LinkCandidate {
  room?: number;
}

const purchaseOrderLabel = (line: PurchaseOrderLine): string =>
  messages.stockDirectRegistration.link.purchaseOrderOption(
    line.erpPurchaseOrderNo ?? '',
    String(line.lineNo),
    formatQty(line.remainingQty),
    line.uomCode,
  );

const productionOrderLabel = (order: ProductionOrder, uomCode: string): string =>
  messages.stockDirectRegistration.link.productionOrderOption(
    order.erpOrderNo ?? '',
    `${formatQty(order.orderQty)} ${uomCode}`,
    order.plannedStartDate ?? order.dueDate ?? null,
  );

/**
 * 연결 후보 — 등록의 공장 · 품목으로 찾는다(omf-all-around#383).
 * - 발주: 남은 P/O 라인 중 ERP 발주번호가 있는 것.
 * - 작업지시: ERP W/O 번호 · 공정번호가 있고 취소가 아닌 것.
 * 둘 다 서버가 단위가 다르면 받지 않으므로 등록과 같은 단위만 남긴다.
 * 발주는 서버와 같은 한도(발주 + 초과 허용치 − 받은 수량)가 등록 수량 이상인 라인만 — 고르면 막힐 라인은 후보가 아니다.
 * 받아 둔 목록(공장 · 품목 하나)은 같이 쓰고, 수량 거르기는 등록마다 한다.
 */
export const useLinkCandidates = (
  kind: LinkKind,
  row: Pick<Registration, 'plantId' | 'itemId' | 'uomId' | 'uomCode' | 'quantity'>,
): UseQueryResult<LinkCandidate[]> => {
  const { client } = useApiClient();
  const { plantId, itemId, uomId, uomCode, quantity } = row;
  return useQuery({
    select: (candidates: RoomedCandidate[]): LinkCandidate[] =>
      candidates
        .filter(
          (candidate) => candidate.room === undefined || candidate.room + QTY_EPSILON >= quantity,
        )
        .map(({ id, label }) => ({ id, label })),
    queryKey: registrationKeys.linkCandidates(kind, plantId, itemId),
    queryFn: async () => {
      if (kind === 'purchaseOrder') {
        const lines = await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/purchase-order-lines', {
              params: { query: { itemId, plantId, openOnly: true, page, size } },
            }),
          ),
        );
        return lines.items
          .filter((line) => line.erpPurchaseOrderNo !== null && line.uomId === uomId)
          .map((line) => ({
            id: line.purchaseOrderLineId,
            label: purchaseOrderLabel(line),
            room: line.orderedQty + line.toleranceOverQty - line.receivedQty,
          }));
      }
      const orders = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/planning/production-orders', {
            params: { query: { itemId, plantId, page, size } },
          }),
        ),
      );
      return orders.items
        .filter(
          (order) =>
            (order.erpOrderNo ?? '') !== '' &&
            (order.erpOperationNo ?? '').trim() !== '' &&
            order.statusCode !== 'CANCELLED' &&
            order.uomId === uomId,
        )
        .map((order) => ({
          id: order.productionOrderId,
          label: productionOrderLabel(order, uomCode),
        }));
    },
  });
};

type LinkBody = { purchaseOrderLineId: number } | { productionOrderId: number };

/** 연결 칸 이름 — 서버가 이 이름으로 칸 오류를 준다. */
export const LINK_FIELD: Record<LinkKind, 'purchaseOrderLineId' | 'productionOrderId'> = {
  purchaseOrder: 'purchaseOrderLineId',
  productionOrder: 'productionOrderId',
};

/**
 * [발주 연결] · [작업지시 연결] — 다시 상신과 같이 상세의 `ETag` 를 If-Match 에 싣는다.
 * 받은 수량 · ERP 송신이 따라붙는 되돌릴 수 없는 쓰기라 멱등 키는 적용될 때까지 지킨다(고른 대상이 바뀌면 새 키).
 */
export const useLinkRegistration = (
  kind: LinkKind,
  id: number,
  restateFieldError: (item: ErrorItem) => string | undefined,
  onSuccess: (data: Registration) => void,
): MasterWriteResult<LinkBody> => {
  const { client } = useApiClient();
  return useMasterWrite<LinkBody, Registration>({
    request: (body, headers) => {
      const params = {
        path: { stockDirectRegistrationId: id },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };
      return 'purchaseOrderLineId' in body
        ? client.POST(
            '/inventory/stock-direct-registrations/{stockDirectRegistrationId}:link-purchase-order',
            { params, body },
          )
        : client.POST(
            '/inventory/stock-direct-registrations/{stockDirectRegistrationId}:link-production-order',
            { params, body },
          );
    },
    etagPath: detailPathOf(id),
    invalidateKeys: [registrationKeys.all],
    knownFields: [LINK_FIELD[kind]],
    restateFieldError,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
