import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { preferPrinter } from '../../patterns/pop-printer-choice';
import { terminalPrinters } from '../../patterns/pop-terminal-printers';
import { runRequest } from '../../patterns/request';
import { fetchFilledCarriedLot } from './carried-lot';
import { CONTRACT_BATCH_SIZE, appliedGoodQty, chunkTargets } from './flow-state';
import { withoutSystemReissueReasons } from '../../patterns/reissue-reasons';

export const COMPLETED_LOT_PAGE_SIZE = 5;

export type Lot = components['schemas']['Lot'];
export type LotDetailResponse = components['schemas']['LotDetailResponse'];
export type Item = components['schemas']['Item'];
export type SerialNumber = components['schemas']['SerialNumber'];
export type Printer = components['schemas']['Printer'];
export type DocumentIssue = components['schemas']['DocumentIssue'];
export type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];
export type CodeValue = components['schemas']['CodeValue'];
export type PageMeta = components['schemas']['PageMeta'];
export type DocumentTypeCode = DocumentIssue['documentTypeCode'];

export interface CompletedLotPage {
  items: Lot[];
  page: PageMeta;
}

export const productionFlowKeys = {
  all: ['production-flow'] as const,
  currentLot: (workOrderId: number) => ['production-flow', 'current-lot', workOrderId] as const,
  lotDetail: (lotId: number) => ['production-flow', 'lot-detail', lotId] as const,
  completedLots: (workOrderId: number, page: number, size: number = COMPLETED_LOT_PAGE_SIZE) =>
    ['production-flow', 'completed-lots', workOrderId, page, size] as const,
  workOrderLots: (workOrderId: number) =>
    ['production-flow', 'work-order-lots', workOrderId] as const,
  item: (itemId: number) => ['production-flow', 'item', itemId] as const,
  serials: (lotId: number) => ['production-flow', 'serials', lotId] as const,
  printers: (documentTypeCode: DocumentTypeCode) =>
    ['production-flow', 'printers', documentTypeCode] as const,
  lotIssues: (lotId: number) => ['production-flow', 'lot-issues', lotId] as const,
  tagIssueSummary: (serialIds: readonly number[]) =>
    ['production-flow', 'tag-issue-summary', ...serialIds] as const,
  reissueReasons: ['production-flow', 'reissue-reasons'] as const,
  varianceReasons: ['production-flow', 'variance-reasons'] as const,
};

export class CurrentLotUnreliableError extends Error {
  readonly lotNos: string[];

  constructor(lotNos: string[]) {
    super('서버가 현재 LOT을 하나로 정하지 못했습니다.');
    this.name = 'CurrentLotUnreliableError';
    this.lotNos = lotNos;
  }
}

export const useCurrentLot = (workOrderId: number | null): UseQueryResult<Lot | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.currentLot(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }): Promise<Lot | null> => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 현재 LOT을 조회하지 않습니다.');

      const [data, filledCarriedLot] = await Promise.all([
        runRequest(() =>
          client.GET('/trace/lots', {
            params: { query: { workOrderId, currentOnly: true } },
            signal,
          }),
        ),
        fetchFilledCarriedLot(client, workOrderId, signal),
      ]);
      if (filledCarriedLot !== null) return filledCarriedLot;
      const [first] = data.items;
      if (data.items.length > 1 || (first?.completedAt ?? null) !== null) {
        throw new CurrentLotUnreliableError(data.items.map((lot) => lot.lotNo));
      }

      return data.items[0] ?? null;
    },
  });
};

export const useLotDetail = (lotId: number | null): UseQueryResult<LotDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.lotDetail(lotId ?? 0),
    enabled: lotId !== null,
    queryFn: ({ signal }) => {
      if (lotId === null) throw new Error('LOT이 없으면 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId }, query: { withProgress: true } },
          signal,
        }),
      );
    },
  });
};

export const useReadLotGoodQty = (): ((lotId: number) => Promise<number | null>) => {
  const { client } = useApiClient();

  return async (lotId) => {
    try {
      const detail = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId }, query: { withProgress: true } },
        }),
      );

      return appliedGoodQty(detail.lot);
    } catch {
      return null;
    }
  };
};

export const useCompletedLots = (
  workOrderId: number | null,
  enabled: boolean,
  page: number,
  size: number = COMPLETED_LOT_PAGE_SIZE,
): UseQueryResult<CompletedLotPage> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.completedLots(workOrderId ?? 0, page, size),
    enabled: enabled && workOrderId !== null,
    queryFn: async ({ signal }): Promise<CompletedLotPage> => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 마감 LOT을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: { query: { workOrderId, completed: true, page, size } },
          signal,
        }),
      );

      return data;
    },
  });
};

export const useWorkOrderLots = (
  workOrderId: number | null,
): UseQueryResult<{ items: Lot[]; truncated: boolean }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.workOrderLots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 LOT 을 조회하지 않습니다.');

      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/trace/lots', { params: { query: { workOrderId, page, size } }, signal }),
        ),
      );

      return { items: data.items, truncated: data.truncated };
    },
  });
};

export const useItem = (itemId: number | null): UseQueryResult<Item> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.item(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: async ({ signal }): Promise<Item> => {
      if (itemId === null) throw new Error('품목이 없으면 인식표 대상을 판정하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId } }, signal }),
      );

      return data.item;
    },
  });
};

export const useSerials = (lotId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.serials(lotId ?? 0),
    enabled: enabled && lotId !== null,
    queryFn: async ({ signal }) => {
      if (lotId === null) throw new Error('LOT이 없으면 인식표 개체를 조회하지 않습니다.');

      const first = await runRequest(() =>
        client.GET('/trace/serial-numbers', {
          params: { query: { lotId, page: 1, size: CONTRACT_BATCH_SIZE } },
          signal,
        }),
      );
      const totalPages = Math.ceil(first.page.total / Math.max(1, first.page.size));
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) => index + 2).map(
          async (page) =>
            runRequest(() =>
              client.GET('/trace/serial-numbers', {
                params: { query: { lotId, page, size: CONTRACT_BATCH_SIZE } },
                signal,
              }),
            ),
        ),
      );

      return {
        items: [first, ...rest].flatMap((response) => response.items),
        page: first.page,
      };
    },
  });
};

export const useTagIssueSummary = (
  serials: readonly SerialNumber[],
  enabled: boolean,
): UseQueryResult<DocumentIssueSummary[]> => {
  const { client } = useApiClient();
  const serialIds = serials
    .map((serial) => serial.serialNumberId)
    .sort((left, right) => left - right);

  return useQuery({
    queryKey: productionFlowKeys.tagIssueSummary(serialIds),
    enabled: enabled && serialIds.length > 0,
    queryFn: async ({ signal }) => {
      const chunks = chunkTargets(serialIds);
      const responses = await Promise.all(
        chunks.map(async (targetIds) =>
          runRequest(() =>
            client.GET('/app/document-issues/summary', {
              params: {
                query: {
                  targetTypeCode: 'SERIAL_NUMBER',
                  targetIds,
                  documentTypeCode: 'IDENTIFICATION_TAG',
                },
              },
              signal,
            }),
          ),
        ),
      );

      return responses.flatMap((response) => response.items);
    },
  });
};

export const useReissueReasons = (enabled: boolean): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.reissueReasons,
    enabled,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, { codeGroupCode: 'REISSUE_REASON' });

      return withoutSystemReissueReasons(data.items);
    },
  });
};

export const useVarianceReasons = (enabled: boolean): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.varianceReasons,
    enabled,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: 'WORK_ORDER_COMPLETION_VARIANCE_REASON',
      });

      return data.items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder);
    },
  });
};

export const useLotIssues = (lotId: number | null): UseQueryResult<DocumentIssue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.lotIssues(lotId ?? 0),
    enabled: lotId !== null,
    queryFn: async ({ signal }): Promise<DocumentIssue[]> => {
      if (lotId === null) throw new Error('LOT이 없으면 라벨 발행 이력을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/app/document-issues', {
          params: {
            query: {
              documentTypeCode: 'PRODUCTION_LOT_LABEL',
              targetTypeCode: 'LOT',
              targetId: lotId,
              page: 1,
              size: 100,
            },
          },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const LOT_PRINTER_STORAGE_KEY = 'omf-mes.production-result.lot-printer';

export const usePrinters = (documentTypeCode: DocumentTypeCode): UseQueryResult<Printer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionFlowKeys.printers(documentTypeCode),
    queryFn: async ({ signal }): Promise<Printer[]> => {
      const local = await terminalPrinters();
      if (local !== null) {
        const verified = local.filter((printer) =>
          printer.supportedDocumentTypeCodes?.includes(documentTypeCode),
        );
        const hasCapabilityData = local.some(
          (printer) => printer.supportedDocumentTypeCodes !== undefined,
        );

        if (hasCapabilityData) return verified;
        if (documentTypeCode === 'PRODUCTION_LOT_LABEL') return local;
      }

      const data = await runRequest(() =>
        client.GET('/app/printers', {
          params: { query: { documentTypeCode } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const defaultPrinter = (printers: readonly Printer[] | undefined): Printer | null => {
  if (printers === undefined || printers.length === 0) return null;

  return preferPrinter(printers);
};

export const latestIssue = (issues: readonly DocumentIssue[] | undefined): DocumentIssue | null =>
  issues?.reduce<DocumentIssue | null>(
    (latest, issue) => (latest === null || issue.issueSeq > latest.issueSeq ? issue : latest),
    null,
  ) ?? null;
