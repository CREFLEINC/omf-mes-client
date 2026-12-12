import type {
  ApiClient,
  MaterialLotGeneration,
  MaterialLotPair,
  MaterialLotPairItem,
  MaterialLotPairSupplier,
  MaterialLotPurchaseOrder,
  MaterialLotPurchaseOrderLine,
  MaterialLotSupplier,
  MaterialLotTab,
  MaterialLotTabRow,
} from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { ApiRequestError, runRequest } from './request';

type Client = ApiClient['client'];

export const MATERIAL_LOT_PAGE_MAX = 200;

export const TAB_ORDER: readonly MaterialLotTab[] = ['UNPRINTED', 'PRINTED', 'RECEIVED', 'VOIDED'];

export const materialLotKeys = {
  all: ['material-lot-precreate'] as const,
  suppliers: (plantId: number, q: string, page: number, size: number) =>
    ['material-lot-precreate', 'suppliers', plantId, q, page, size] as const,
  pairs: (plantId: number, supplierId: number | null, q: string, page: number, size: number) =>
    ['material-lot-precreate', 'pairs', plantId, supplierId, q, page, size] as const,
  lots: (
    plantId: number,
    supplierId: number,
    itemId: number,
    tab: MaterialLotTab,
    page: number,
    size: number,
    purchaseOrderLineId: number | null = null,
  ) =>
    [
      'material-lot-precreate',
      'lots',
      plantId,
      supplierId,
      itemId,
      tab,
      page,
      size,
      purchaseOrderLineId,
    ] as const,
  purchaseOrders: (plantId: number, q: string, page: number, size: number) =>
    ['material-lot-precreate', 'purchase-orders', plantId, q, page, size] as const,
  purchaseOrderLines: (plantId: number, purchaseOrderId: number) =>
    ['material-lot-precreate', 'purchase-order-lines', plantId, purchaseOrderId] as const,
};

export interface PairsQuery {
  plantId: number;
  supplierId?: number | null;
  q: string;
  page: number;
  size: number;
}

export interface PairsPage {
  items: MaterialLotPair[];
  total: number;
  unprintedSummary: number;
}

const clampSize = (size: number): number =>
  Math.min(MATERIAL_LOT_PAGE_MAX, Math.max(1, Math.floor(size)));

export const fetchMaterialLotPairs = async (
  client: Client,
  query: PairsQuery,
): Promise<PairsPage> => {
  const q = query.q.trim();
  const data = await runRequest(() =>
    client.GET('/logistics/material-lot-pairs', {
      params: {
        query: {
          plantId: query.plantId,
          ...(query.supplierId === undefined || query.supplierId === null
            ? {}
            : { supplierId: query.supplierId }),
          ...(q === '' ? {} : { q }),
          page: query.page,
          size: clampSize(query.size),
        },
      },
    }),
  );

  return {
    items: data.items,
    total: data.page.total,
    unprintedSummary: data.summary.unprintedCount,
  };
};

export const useMaterialLotPairs = (query: PairsQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null
        ? [...materialLotKeys.all, 'pairs', 'none']
        : materialLotKeys.pairs(
            query.plantId,
            query.supplierId ?? null,
            query.q.trim(),
            query.page,
            query.size,
          ),
    enabled: query !== null,
    placeholderData: (previous) => previous,
    queryFn: () => {
      if (query === null) throw new Error('공장 없음');

      return fetchMaterialLotPairs(client, query);
    },
  });
};

export interface SuppliersQuery {
  plantId: number;
  q: string;
  page: number;
  size: number;
}

export interface SuppliersPage {
  items: MaterialLotSupplier[];
  total: number;
}

export const fetchMaterialLotSuppliers = async (
  client: Client,
  query: SuppliersQuery,
): Promise<SuppliersPage> => {
  const q = query.q.trim();
  const data = await runRequest(() =>
    client.GET('/logistics/material-lot-suppliers', {
      params: {
        query: {
          plantId: query.plantId,
          ...(q === '' ? {} : { q }),
          page: query.page,
          size: clampSize(query.size),
        },
      },
    }),
  );

  return { items: data.items, total: data.page.total };
};

export const useMaterialLotSuppliers = (query: SuppliersQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null
        ? [...materialLotKeys.all, 'suppliers', 'none']
        : materialLotKeys.suppliers(query.plantId, query.q.trim(), query.page, query.size),
    enabled: query !== null,
    placeholderData: (previous) => previous,
    queryFn: () => {
      if (query === null) throw new Error('공장 없음');

      return fetchMaterialLotSuppliers(client, query);
    },
  });
};

export interface LotsTarget {
  plantId: number;
  supplierId: number;
  itemId: number;
  purchaseOrderLineId?: number;
}

export interface LotsPage {
  items: MaterialLotTabRow[];
  total: number;
  generation: MaterialLotGeneration | null;
}

export const fetchMaterialLots = async (
  client: Client,
  target: LotsTarget,
  tab: MaterialLotTab,
  page: number,
  size: number,
): Promise<LotsPage> => {
  const data = await runRequest(() =>
    client.GET('/logistics/material-lots', {
      params: {
        query: {
          plantId: target.plantId,
          supplierId: target.supplierId,
          itemId: target.itemId,
          ...(target.purchaseOrderLineId === undefined
            ? {}
            : { purchaseOrderLineId: target.purchaseOrderLineId }),
          tab,
          page,
          size: clampSize(size),
        },
      },
    }),
  );

  return { items: data.items, total: data.page.total, generation: data.generation };
};

export const useMaterialLots = (
  target: LotsTarget | null,
  tab: MaterialLotTab,
  page: number,
  size: number,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      target === null
        ? [...materialLotKeys.all, 'lots', 'none']
        : materialLotKeys.lots(
            target.plantId,
            target.supplierId,
            target.itemId,
            tab,
            page,
            size,
            target.purchaseOrderLineId ?? null,
          ),
    enabled: target !== null,
    retry: false,
    queryFn: () => {
      if (target === null) throw new Error('대상 없음');

      return fetchMaterialLots(client, target, tab, page, size);
    },
  });
};

export interface PurchaseOrdersQuery {
  plantId: number;
  q: string;
  page: number;
  size: number;
}

export interface PurchaseOrdersPage {
  items: MaterialLotPurchaseOrder[];
  total: number;
}

export const fetchMaterialLotPurchaseOrders = async (
  client: Client,
  query: PurchaseOrdersQuery,
): Promise<PurchaseOrdersPage> => {
  const q = query.q.trim();
  const data = await runRequest(() =>
    client.GET('/logistics/material-lot-purchase-orders', {
      params: {
        query: {
          plantId: query.plantId,
          ...(q === '' ? {} : { q }),
          page: query.page,
          size: clampSize(query.size),
        },
      },
    }),
  );

  return { items: data.items, total: data.page.total };
};

export const useMaterialLotPurchaseOrders = (query: PurchaseOrdersQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null
        ? [...materialLotKeys.all, 'purchase-orders', 'none']
        : materialLotKeys.purchaseOrders(query.plantId, query.q.trim(), query.page, query.size),
    enabled: query !== null,
    placeholderData: (previous) => previous,
    retry: (count, error) => !isMissingRoute(error) && count < 2,
    queryFn: () => {
      if (query === null) throw new Error('공장 없음');

      return fetchMaterialLotPurchaseOrders(client, query);
    },
  });
};

export const useMaterialLotPurchaseOrderLines = (
  target: { plantId: number; purchaseOrderId: number } | null,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      target === null
        ? [...materialLotKeys.all, 'purchase-order-lines', 'none']
        : materialLotKeys.purchaseOrderLines(target.plantId, target.purchaseOrderId),
    enabled: target !== null,
    queryFn: async (): Promise<MaterialLotPurchaseOrderLine[]> => {
      if (target === null) throw new Error('P/O 없음');

      const data = await runRequest(() =>
        client.GET('/logistics/material-lot-purchase-order-lines', {
          params: { query: { plantId: target.plantId, purchaseOrderId: target.purchaseOrderId } },
        }),
      );

      return data.items;
    },
  });
};

export const isMissingRoute = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.httpStatus === 404;

export const lineUnprintedOf = (line: MaterialLotPurchaseOrderLine): number =>
  line.unprintedCount + line.creatableCount;

export const isLineUnitMismatch = (line: MaterialLotPurchaseOrderLine): boolean =>
  line.uomCode !== line.item.baseUomCode;

export const isLineAutoCreatable = (line: MaterialLotPurchaseOrderLine): boolean =>
  !isLineUnitMismatch(line);

export interface LookupResult {
  lot: MaterialLotTabRow;
  supplier: MaterialLotPairSupplier;
  item: MaterialLotPairItem;
  tab: MaterialLotTab;
}

export const lookupMaterialLot = async (
  client: Client,
  plantId: number,
  lotNo: string,
): Promise<LookupResult | null> => {
  try {
    return await runRequest(() =>
      client.GET('/logistics/material-lots/lookup', {
        params: { query: { plantId, lotNo } },
      }),
    );
  } catch (cause) {
    if (cause instanceof ApiRequestError && cause.httpStatus === 404) return null;
    throw cause;
  }
};

export const isMaterialLotNoText = (value: string): boolean => value.trim().includes('|');

export const creatableRemainingOf = (generation: MaterialLotGeneration | null): number =>
  generation?.creatableRemaining ?? 0;
