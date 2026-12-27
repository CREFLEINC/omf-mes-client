import type { ErrorItem, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { fetchQueryPastCancel } from '../../patterns/fetch-query-past-cancel';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { masterName } from '../../patterns/master-name';
import { formatQty } from '../../patterns/package-qty';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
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
  itemTypeCode?: string[];
  lotTypeCode?: LotTypeCode;
  statusCode?: RowStatus;
  registrationNo?: string;
  itemId?: number;
  warehouseId?: number;
  locationId?: number;
  lotNo?: string;
  stockDirectRegistrationBatchId?: number;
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
  linkCandidates: (
    kind: LinkKind,
    plantId: number,
    itemId: number,
    registrationId: number | null,
  ) => [ROOT, 'link-candidates', kind, plantId, itemId, registrationId] as const,
};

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
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/inventory/stock-direct-registrations', { params: { query }, signal }),
      ),
  });
};

export const useDetailFetcher = (): ((id: number) => Promise<Registration>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  return (id) =>
    fetchQueryPastCancel(queryClient, {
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

export interface RegistrationLot {
  lotId: number;
  lotNo: string;
}

export const useRegistrationLots = (
  id: number,
  enabled: boolean,
): UseQueryResult<RegistrationLot[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.detail(id),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/inventory/stock-direct-registrations/{stockDirectRegistrationId}', {
          params: { path: { stockDirectRegistrationId: id } },
          signal,
        }),
      ),
    select: (detail) => detail.lots,
  });
};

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
  reasonOptions: SelectOption[];
  reasonNames: ReadonlyMap<string, string>;
  uoms: { uomId: number; uomCode: string; uomName: string }[];
}

export const useLookups = (plantId: number | null): UseQueryResult<Lookups> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: registrationKeys.lookups(plantId),
    queryFn: async ({ signal }) => {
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
            signal,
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
            signal,
          }),
        ),
        fetchUomList(queryClient, client),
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

export const useLocations = (warehouseId: number | null): UseQueryResult<Location[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.locations(warehouseId),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, includeInactive: false, size: 200 } },
          signal,
        }),
      );
      return data.items.filter(
        (location) => location.isActive && location.warehouseId === warehouseId,
      );
    },
  });
};

export const useAssignedLocations = (
  itemId: number | null,
  enabled: boolean,
): UseQueryResult<Location[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.assignedLocations(itemId),
    enabled: enabled && itemId !== null,
    queryFn: async ({ signal }) => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 지정 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { itemId, includeInactive: false, size: 50 } },
          signal,
        }),
      );
      return data.items.filter((location) => location.isActive);
    },
  });
};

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
    queryFn: async ({ signal }) => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId } }, signal }),
      );
      return data.item;
    },
  });
};

export const useTargetOperations = (
  itemId: number | null,
  enabled: boolean,
): UseQueryResult<RoutingOperation[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: registrationKeys.targetOperations(itemId),
    enabled: enabled && itemId !== null,
    queryFn: async ({ signal }) => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 공정을 조회하지 않습니다.');
      const routings = await runRequest(() =>
        client.GET('/planning/routings', {
          params: { query: { itemId, usableOnly: true } },
          signal,
        }),
      );
      const routing =
        routings.items.find((candidate) => candidate.isDefault === true) ?? routings.items[0];
      if (routing === undefined) return [];
      const operations = await runRequest(() =>
        client.GET('/planning/routings/{routingId}/operations', {
          params: { path: { routingId: routing.routingId } },
          signal,
        }),
      );
      return operations.items
        .filter((operation) => operation.mesManaged)
        .sort((left, right) => left.operationSeq - right.operationSeq)
        .slice(1);
    },
  });
};

export const usePlaceOptions = (
  warehouses: readonly Warehouse[] | undefined,
): UseQueryResult<{ label: string; options: SelectOption[] }[]> => {
  const { client } = useApiClient();
  const ids = (warehouses ?? []).map((warehouse) => warehouse.warehouseId);
  return useQuery({
    queryKey: registrationKeys.placeOptions(ids),
    enabled: warehouses !== undefined,
    queryFn: async ({ signal }) =>
      Promise.all(
        (warehouses ?? []).map(async (warehouse) => {
          const data = await runRequest(() =>
            client.GET('/mdm/locations', {
              params: {
                query: { warehouseId: warehouse.warehouseId, includeInactive: true, size: 200 },
              },
              signal,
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

export interface LinkCandidate {
  id: number;
  label: string;
}

const QTY_EPSILON = 1e-9;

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

export const useLinkCandidates = (
  kind: LinkKind,
  row: Pick<
    Registration,
    'stockDirectRegistrationId' | 'plantId' | 'itemId' | 'uomId' | 'uomCode' | 'quantity'
  >,
): UseQueryResult<LinkCandidate[]> => {
  const { client } = useApiClient();
  const { stockDirectRegistrationId, plantId, itemId, uomId, uomCode, quantity } = row;
  return useQuery({
    select: (candidates: RoomedCandidate[]): LinkCandidate[] =>
      candidates
        .filter(
          (candidate) => candidate.room === undefined || candidate.room + QTY_EPSILON >= quantity,
        )
        .map(({ id, label }) => ({ id, label })),
    queryKey: registrationKeys.linkCandidates(
      kind,
      plantId,
      itemId,
      kind === 'productionOrder' ? stockDirectRegistrationId : null,
    ),
    queryFn: async ({ signal }) => {
      if (kind === 'purchaseOrder') {
        const lines = await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/purchase-order-lines', {
              params: { query: { itemId, plantId, openOnly: true, page, size } },
              signal,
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
            params: {
              query: {
                itemId,
                plantId,
                stockDirectRegistrationLinkFor: stockDirectRegistrationId,
                page,
                size,
              },
            },
            signal,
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

export const LINK_FIELD: Record<LinkKind, 'purchaseOrderLineId' | 'productionOrderId'> = {
  purchaseOrder: 'purchaseOrderLineId',
  productionOrder: 'productionOrderId',
};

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
