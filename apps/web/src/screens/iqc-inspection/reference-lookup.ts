import { getInboundLot, getItem, getLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { partnerOptionLabel } from '../../patterns/partner-select';
import { runRequest, toApiError } from '../../patterns/request';
import { useAllPartners } from '../../patterns/all-partners';
import type { InspectionQueueRow } from './types';

const t = messages.common.reference;

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export interface NameLookup {
  labelOf: (id: number | null | undefined) => string;
}

export interface ItemNameParts {
  code: string;
  name: string;
}

export interface ItemNameLookup extends NameLookup {
  partsOf: (itemId: number | null | undefined) => ItemNameParts | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

const describe = (
  result: { isPending: boolean; isError: boolean; error: unknown } | undefined,
  label: string | undefined,
): string => {
  if (result === undefined || result.isPending) return t.loading;
  if (result.isError) return isNotFound(result.error) ? t.unknown : t.failed;

  return label ?? t.unknown;
};

const uniqueOf = (ids: readonly (number | null | undefined)[]): number[] =>
  [...new Set(ids.filter((id): id is number => id !== null && id !== undefined))].sort(
    (left, right) => left - right,
  );

export const useItemNames = (itemIds: readonly (number | null | undefined)[]): ItemNameLookup => {
  const { client } = useApiClient();
  const ids = uniqueOf(itemIds);

  const results = useQueries({
    queries: ids.map((itemId) => ({
      queryKey: ['iqc-inspection', 'item-name', itemId] as const,
      queryFn: () => fetchItemParts(client, itemId),
      retry: false,
      staleTime: Infinity,
    })),
  });

  const resultOf = (id: number | null | undefined) => {
    if (id === null || id === undefined) return undefined;

    const index = ids.indexOf(id);

    return index === -1 ? undefined : results[index];
  };

  return {
    labelOf: (id) => {
      if (id === null || id === undefined) return t.empty;

      const result = resultOf(id);
      const parts = result?.data;

      return describe(result, parts === undefined ? undefined : `${parts.code} · ${parts.name}`);
    },
    partsOf: (id) => resultOf(id)?.data ?? null,
  };
};

const fetchItemParts = async (client: Client, itemId: number): Promise<ItemNameParts> => {
  const data = await runRequest(() => getItem(client, itemId));

  const item = data.item;

  return { code: item.itemCode, name: masterName(item, item.itemName) };
};

export const useLotNumbers = (lotIds: readonly (number | null | undefined)[]): NameLookup => {
  const { client } = useApiClient();
  const ids = uniqueOf(lotIds);

  const results = useQueries({ queries: ids.map((lotId) => lotNoQuery(client, lotId)) });

  return {
    labelOf: (id) => {
      if (id === null || id === undefined) return t.empty;

      const index = ids.indexOf(id);
      const result = index === -1 ? undefined : results[index];

      return describe(result, result?.data);
    },
  };
};

const lotNoQuery = (client: Client, lotId: number) => ({
  queryKey: ['iqc-inspection', 'lot-no', lotId] as const,
  queryFn: async () => (await runRequest(() => getLot(client, lotId))).lot.lotNo,
  retry: false,
  staleTime: Infinity,
});

const lotQuery = (client: Client, lotId: number) => ({
  queryKey: ['iqc-inspection', 'lot', lotId] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const data = await runRequest(() =>
      client.GET('/trace/lots/{lotId}', { params: { path: { lotId } }, signal }),
    );
    return data.lot;
  },
  retry: false,
  staleTime: Infinity,
});

const INBOUND_RECEIPT = 'INBOUND_RECEIPT';

export const useLotSuppliers = (lotIds: readonly (number | null | undefined)[]): NameLookup => {
  const { client } = useApiClient();
  const ids = uniqueOf(lotIds);
  const lots = useQueries({ queries: ids.map((lotId) => lotQuery(client, lotId)) });

  const inboundLotOf = (index: number): number | null => lots[index]?.data?.inboundLotId ?? null;
  const inboundLotIds = uniqueOf(ids.map((_, index) => inboundLotOf(index)));
  const inboundLots = useQueries({
    queries: inboundLotIds.map((inboundLotId) => ({
      queryKey: ['iqc-inspection', 'inbound-lot-supplier', inboundLotId] as const,
      queryFn: async () => {
        const data = await runRequest(() => getInboundLot(client, inboundLotId));
        return data.supplierName;
      },
      retry: false,
      staleTime: Infinity,
    })),
  });

  const receiptOf = (index: number): number | null => {
    const lot = lots[index]?.data;
    if (lot === undefined || inboundLotOf(index) !== null) return null;
    return lot.sourceTypeCode === INBOUND_RECEIPT ? lot.sourceId : null;
  };
  const receiptIds = uniqueOf(ids.map((_, index) => receiptOf(index)));
  const receipts = useQueries({
    queries: receiptIds.map((inboundReceiptId) => ({
      queryKey: ['iqc-inspection', 'inbound-receipt', inboundReceiptId] as const,
      queryFn: async ({ signal }) => {
        const data = await runRequest(() =>
          client.GET('/logistics/inbound-receipts/{inboundReceiptId}', {
            params: { path: { inboundReceiptId } },
            signal,
          }),
        );
        return data.inboundReceipt.supplierId;
      },
      retry: false,
      staleTime: Infinity,
    })),
  });

  const partnerIds = uniqueOf(receipts.map((result) => result.data));
  const partners = useQueries({
    queries: partnerIds.map((partnerId) => partnerQuery(client, partnerId)),
  });

  return {
    labelOf: (id) => {
      if (id === null || id === undefined) return t.empty;
      const lotIndex = ids.indexOf(id);
      const lot = lotIndex === -1 ? undefined : lots[lotIndex];
      if (lot === undefined || lot.isPending || lot.isError) return describe(lot, undefined);
      const inboundLotId = inboundLotOf(lotIndex);
      if (inboundLotId !== null) {
        const inboundLot = inboundLots[inboundLotIds.indexOf(inboundLotId)];
        return describe(inboundLot, inboundLot?.data);
      }
      const receiptId = receiptOf(lotIndex);
      if (receiptId === null) return t.empty;
      const receipt = receipts[receiptIds.indexOf(receiptId)];
      if (receipt === undefined || receipt.isPending || receipt.isError) {
        return describe(receipt, undefined);
      }
      const partner = partners[partnerIds.indexOf(receipt.data)];
      return describe(partner, partner?.data?.partnerName);
    },
  };
};

export interface QueueNames {
  itemNames: ItemNameLookup;
  lotNumbers: NameLookup;
  suppliers: NameLookup;
}

export const useQueueNames = (rows: readonly InspectionQueueRow[]): QueueNames => {
  const servedItems = new Map<number, ItemNameParts>();
  const servedLots = new Map<number, string>();
  const servedSuppliers = new Map<number, string | null>();

  for (const row of rows) {
    const served = row.served;
    if (served === undefined || served === null) continue;
    servedItems.set(row.itemId, {
      code: served.item.code,
      name: masterName(
        { nameKo: served.item.nameKo, nameVi: served.item.nameVi },
        served.item.name,
      ),
    });
    if (row.lotId === null) continue;
    if (served.lotNo !== null) servedLots.set(row.lotId, served.lotNo);
    servedSuppliers.set(row.lotId, served.supplierName);
  }

  const items = useItemNames(
    rows.filter((row) => !servedItems.has(row.itemId)).map((row) => row.itemId),
  );
  const lots = useLotNumbers(
    rows.filter((row) => row.lotId !== null && !servedLots.has(row.lotId)).map((row) => row.lotId),
  );
  const suppliers = useLotSuppliers(
    rows
      .filter((row) => row.lotId !== null && !servedSuppliers.has(row.lotId))
      .map((row) => row.lotId),
  );

  const servedItemOf = (id: number | null | undefined): ItemNameParts | undefined =>
    id === null || id === undefined ? undefined : servedItems.get(id);

  return {
    itemNames: {
      labelOf: (id) => {
        const parts = servedItemOf(id);
        return parts === undefined ? items.labelOf(id) : `${parts.code} · ${parts.name}`;
      },
      partsOf: (id) => servedItemOf(id) ?? items.partsOf(id),
    },
    lotNumbers: {
      labelOf: (id) =>
        (id === null || id === undefined ? undefined : servedLots.get(id)) ?? lots.labelOf(id),
    },
    suppliers: {
      labelOf: (id) =>
        id !== null && id !== undefined && servedSuppliers.has(id)
          ? (servedSuppliers.get(id) ?? t.empty)
          : suppliers.labelOf(id),
    },
  };
};

const partnerQuery = (client: Client, partnerId: number) => ({
  queryKey: ['iqc-inspection', 'partner', partnerId] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    runRequest(() =>
      client.GET('/mdm/partners/{partnerId}', { params: { path: { partnerId } }, signal }),
    ),
  retry: false,
  staleTime: Infinity,
});

export const useSupplierName = (partnerId: number | null): string => {
  const { client } = useApiClient();
  const result = useQuery({
    ...partnerQuery(client, partnerId ?? 0),
    enabled: partnerId !== null,
  });

  if (partnerId === null) return t.empty;
  const partner = result.data;
  return describe(result, partner === undefined ? undefined : partnerOptionLabel(partner));
};

export interface SupplierOptions {
  options: { value: string; label: string }[];
  isLoading: boolean;
  isError: boolean;
}

export const useSupplierOptions = (): SupplierOptions => {
  const query = useAllPartners({ retry: false });

  return {
    options:
      query.data?.items.map((partner) => ({
        value: String(partner.partnerId),
        label: `${partner.partnerCode} · ${partner.partnerName}`,
      })) ?? [],
    isLoading: query.isPending,
    isError: query.isError,
  };
};
