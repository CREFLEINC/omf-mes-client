import type {
  MaterialLotPair,
  MaterialLotPurchaseOrder,
  MaterialLotSupplier,
  MaterialLotTab,
} from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import {
  fetchMaterialLotPairs,
  fetchMaterialLotPurchaseOrders,
  fetchMaterialLotSuppliers,
  fetchMaterialLots,
  isMissingRoute,
  materialLotKeys,
  type LotsPage,
  type LotsTarget,
} from '../../patterns/material-lot-precreate';
import { masterName } from '../../patterns/master-name';
import { shellSelectsPrinter, terminalPrinters } from '../../patterns/pop-terminal-printers';
import { runRequest } from '../../patterns/request';
import { REISSUE_REASON_CODE_GROUP } from './codes';
import { toPrinterView, type PrinterView } from './types';
import { withoutSystemReissueReasons } from '../../patterns/reissue-reasons';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { isInPeriod, type Period } from '../pop-work-history/period';

export const usePrinters = (): UseQueryResult<PrinterView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-material-lot-label', 'printers'],
    queryFn: async () => {
      const local = await terminalPrinters();

      if (local !== null) return local.map(toPrinterView);

      const data = await runRequest(() => client.GET('/app/printers', {}));

      return data.items.map(toPrinterView);
    },
  });
};

export const useShellSelectsPrinter = (): UseQueryResult<boolean> =>
  useQuery({
    queryKey: ['pop-material-lot-label', 'printer-selectable'],
    queryFn: shellSelectsPrinter,
  });

export interface ReissueReasonOption {
  code: string;
  name: string;
}

export const useReissueReasons = (enabled: boolean): UseQueryResult<ReissueReasonOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-material-lot-label', 'reissue-reasons'],
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: REISSUE_REASON_CODE_GROUP } },
        }),
      );

      return withoutSystemReissueReasons(
        data.items.map((item) => ({ code: item.code, name: masterName(item, item.codeName) })),
      );
    },
  });
};

const LIST_SIZE = 50;

// 미출력 LOT 은 조회한 건수만큼 서버가 새로 만들므로 크게 받지 않는다
export const LOT_LIST_SIZE = 15;

interface ListPage<Item> {
  items: Item[];
  total: number;
}

const nextPageOf =
  (size: number) =>
  (last: ListPage<unknown>, pages: readonly unknown[]): number | undefined =>
    last.items.length > 0 && pages.length * size < last.total ? pages.length + 1 : undefined;

const joinPages =
  <Item>(keyOf: (item: Item) => number) =>
  ({ pages }: { pages: ListPage<Item>[] }): ListPage<Item> => ({
    items: [
      ...new Map(
        pages.flatMap((page) => page.items).map((item) => [keyOf(item), item] as const),
      ).values(),
    ],
    total: pages.at(-1)?.total ?? 0,
  });

export interface FindQuery {
  plantId: number;
  q: string;
}

const listKey = (name: string, ...parts: readonly unknown[]) =>
  [...materialLotKeys.all, `${name}-list`, ...parts] as const;

export const useSupplierList = (query: FindQuery | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: listKey('suppliers', query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      if (query === null) throw new Error('공장 없음');

      return fetchMaterialLotSuppliers(client, { ...query, page: pageParam, size: LIST_SIZE });
    },
    getNextPageParam: nextPageOf(LIST_SIZE),
    select: joinPages((row: MaterialLotSupplier) => row.supplier.supplierId),
  });
};

export const useSupplierItemList = (query: (FindQuery & { supplierId: number }) | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: listKey('pairs', query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      if (query === null) throw new Error('공장 없음');

      return fetchMaterialLotPairs(client, { ...query, page: pageParam, size: LIST_SIZE });
    },
    getNextPageParam: nextPageOf(LIST_SIZE),
    select: joinPages((row: MaterialLotPair) => row.item.itemId),
  });
};

export const usePurchaseOrderList = (query: FindQuery | null, due: Period | null = null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: listKey('purchase-orders', query, due?.from, due?.to),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    retry: (count, error) => !isMissingRoute(error) && count < 2,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      if (query === null) throw new Error('공장 없음');
      if (due !== null) {
        const all = await fetchAllPages(async (page, size) => {
          const { items, total } = await fetchMaterialLotPurchaseOrders(client, {
            ...query,
            page,
            size,
          });

          return { items, page: { page, size, total } };
        });
        const items = all.items.filter((po) => isInPeriod(po.expectedReceiptDate, due));

        return { items, total: items.length };
      }

      return fetchMaterialLotPurchaseOrders(client, { ...query, page: pageParam, size: LIST_SIZE });
    },
    getNextPageParam: due === null ? nextPageOf(LIST_SIZE) : () => undefined,
    select: joinPages((row: MaterialLotPurchaseOrder) => row.purchaseOrderId),
  });
};

export const useLotList = (target: LotsTarget | null, tab: MaterialLotTab) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: listKey('lots', target, tab),
    enabled: target !== null,
    retry: false,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      if (target === null) throw new Error('대상 없음');

      return fetchMaterialLots(client, target, tab, pageParam, LOT_LIST_SIZE);
    },
    getNextPageParam: nextPageOf(LOT_LIST_SIZE),
    select: (data): LotsPage => ({
      ...joinPages((row: LotsPage['items'][number]) => row.lotId)(data),
      generation: data.pages.at(-1)?.generation ?? null,
    }),
  });
};
