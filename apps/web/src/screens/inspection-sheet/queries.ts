import type { InspectionSheet, InspectionSheetStepCode, paths } from '@omf-mes/api-client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { sheetDetailPath, sheetKeys } from './sheet-queries';

export type InspectionSheetListQuery = NonNullable<
  paths['/quality/inspection-sheets']['get']['parameters']['query']
> & {
  formLayoutCode?: 'OP' | 'PP';
};

export const PAGE_SIZE = 100;

export const listKey = (query: InspectionSheetListQuery) =>
  [...sheetKeys.all, 'list', query] as const;

export const useSheetList = (query: InspectionSheetListQuery, enabled = true) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: listKey(query),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-sheets', {
          params: { query: { size: PAGE_SIZE, ...query } },
          signal,
        }),
      ),
  });
};

export const useScanFilter = (
  scan: string,
): Pick<InspectionSheetListQuery, 'lotNo' | 'serialNo'> | null => {
  const { client } = useApiClient();
  const value = scan.trim();
  const byLot = useQuery({
    queryKey: [...sheetKeys.all, 'scan-kind', value] as const,
    enabled: value !== '',
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-sheets', {
          params: { query: { lotNo: value, page: 1, size: 1 } },
          signal,
        }),
      ),
  });
  if (value === '') return {};
  if (byLot.data === undefined) return byLot.isError ? { lotNo: value } : null;
  return byLot.data.page.total > 0 ? { lotNo: value } : { serialNo: value };
};

export const useWorkOrderFilter = (
  workOrderNo: string,
): Pick<InspectionSheetListQuery, 'workOrderId'> | null => {
  const { client } = useApiClient();
  const value = workOrderNo.trim();
  const found = useQuery({
    queryKey: [...sheetKeys.all, 'work-order-no', value] as const,
    enabled: value !== '',
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders', {
          params: { query: { q: value, size: 200 } },
          signal,
        }),
      ),
  });
  if (value === '') return {};
  if (found.data === undefined) return found.isError ? { workOrderId: 0 } : null;
  const match = found.data.items.find(
    (order) => order.workOrderNo.toLowerCase() === value.toLowerCase(),
  );
  return { workOrderId: match?.workOrderId ?? 0 };
};

export type Decision =
  | { kind: 'sign'; stepCode: InspectionSheetStepCode }
  | { kind: 'approve' }
  | { kind: 'check' }
  | { kind: 'reopen'; reason: string };

export const useDecision = (id: number | null, onDone: (sheet: InspectionSheet) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<Decision, InspectionSheet>({
    request: (decision, headers) => {
      const header = {
        'Idempotency-Key': headers['Idempotency-Key'],
        'If-Match': requireIfMatch(headers),
      };
      const inspectionSheetId = id ?? 0;
      switch (decision.kind) {
        case 'sign':
          return client.POST(
            '/quality/inspection-sheets/{inspectionSheetId}/steps/{stepCode}:sign',
            {
              params: { path: { inspectionSheetId, stepCode: decision.stepCode }, header },
            },
          );
        case 'approve':
          return client.POST('/quality/inspection-sheets/{inspectionSheetId}:approve', {
            params: { path: { inspectionSheetId }, header },
          });
        case 'check':
          return client.POST('/quality/inspection-sheets/{inspectionSheetId}:check', {
            params: { path: { inspectionSheetId }, header },
          });
        case 'reopen':
          return client.POST('/quality/inspection-sheets/{inspectionSheetId}:reopen', {
            params: { path: { inspectionSheetId }, header },
            body: { reason: decision.reason },
          });
      }
    },
    etagPath: id === null ? null : sheetDetailPath(id),
    invalidateKeys: [sheetKeys.all],
    knownFields: ['reason'],
    onSuccess: onDone,
  });
};
