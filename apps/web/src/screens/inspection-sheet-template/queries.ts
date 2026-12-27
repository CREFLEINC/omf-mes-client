import type { InspectionSheetTemplate } from '@omf-mes/api-client';
import { readEveryPage } from '@omf-mes/api-client';
import { keepPreviousData, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchBusinessUnitList } from '../../patterns/business-unit-list';
import { runRequest } from '../../patterns/request';
import type { VersionAuditEvent } from '../inspection-standard/version-history';

export const PAGE_SIZE = 100;

export type TemplateStatusFilter = InspectionSheetTemplate['statusCode'] | '';

export const templateKeys = {
  all: ['inspection-sheet-template'] as const,
  list: (status: TemplateStatusFilter, itemId: number | null) =>
    ['inspection-sheet-template', 'list', status, itemId] as const,
  detail: (id: number) => ['inspection-sheet-template', 'detail', id] as const,
  businessUnits: ['inspection-sheet-template', 'business-units'] as const,
};

export const templateDetailPath = (id: number): string =>
  `/quality/inspection-sheet-templates/${id}`;

export const useTemplates = (
  status: TemplateStatusFilter,
  itemId: number | null = null,
  enabled = true,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: templateKeys.list(status, itemId),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/quality/inspection-sheet-templates', {
            params: {
              query: {
                ...(status === '' ? {} : { statusCode: status }),
                ...(itemId === null ? {} : { itemId }),
                page,
                size: FETCH_SIZE,
              },
            },
            signal,
          }),
        ),
      );

      return rows;
    },
  });
};

const FETCH_SIZE = 100;

export const useTemplate = (id: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: templateKeys.detail(id ?? 0),
    enabled: id !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}', {
          params: { path: { inspectionSheetTemplateId: id ?? 0 } },
          signal,
        }),
      ),
  });
};

export const useBusinessUnitNames = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: templateKeys.businessUnits,
    staleTime: Infinity,
    queryFn: async (context) => {
      const page = await fetchBusinessUnitList(context, client, { includeInactive: true });
      return new Map(
        page.items.map((unit) => [
          unit.businessUnitId,
          `${unit.businessUnitName} (${unit.businessUnitCode})`,
        ]),
      );
    },
  });
};

export const useUserNames = (
  userIds: readonly (number | null)[],
): ((userId: number) => string | null) => {
  const { client } = useApiClient();
  const ids = [...new Set(userIds.filter((id): id is number => id !== null))];

  const results = useQueries({
    queries: ids.map((appUserId) => ({
      queryKey: ['inspection-sheet-template', 'user-name', appUserId] as const,
      queryFn: async ({ signal }) => {
        const data = await runRequest(() =>
          client.GET('/app/users/{appUserId}', { params: { path: { appUserId } }, signal }),
        );
        return data.appUser.userName;
      },
      retry: false,
      staleTime: Infinity,
    })),
  });

  return (userId) => results[ids.indexOf(userId)]?.data ?? null;
};

const HISTORY_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

export const useTemplateHistory = (
  inspectionSheetTemplateId: number | null,
): UseQueryResult<{ items: VersionAuditEvent[] }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...templateKeys.all, 'history', inspectionSheetTemplateId ?? 0] as const,
    enabled: inspectionSheetTemplateId !== null,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const now = Date.now();
      const data = await runRequest(() =>
        client.GET('/audit/events', {
          params: {
            query: {
              targetTypeCode: 'INSPECTION_SHEET_TEMPLATE',
              targetId: inspectionSheetTemplateId ?? 0,
              occurredFrom: new Date(now - HISTORY_RANGE_MS).toISOString(),
              occurredTo: new Date(now + 60 * 1000).toISOString(),
              size: 100,
            },
          },
          signal,
        }),
      );
      return {
        items: data.items.map((item) => ({
          auditEventId: item.auditEventId,
          occurredAt: item.occurredAt,
          eventTypeCode: item.eventTypeCode,
          beforeValue: (item.beforeValue ?? null) as Record<string, unknown> | null,
          afterValue: (item.afterValue ?? null) as Record<string, unknown> | null,
          performedBy: item.performedBy ?? null,
        })),
      };
    },
  });
};
