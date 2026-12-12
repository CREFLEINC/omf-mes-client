import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { WriteHeaders } from '../../patterns/master';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import { defectToHierarchyCode, toWritePayload, type CodeWritePayload } from './mappers';
import type {
  CodeDetailResult,
  CodeFilters,
  CodeFormValues,
  CodeKind,
  CodeListResult,
  HierarchyCode,
  ServerFieldNames,
} from './types';

type Client = ApiClient['client'];

export interface CodeCacheKeys {
  all: readonly unknown[];
  list: (filters: CodeFilters) => readonly unknown[];
  detail: (id: number) => readonly unknown[];
  options: readonly unknown[];
}

export interface CodeLabels {
  tab: string;
  code: string;
  name: string;
  listCode: string;
  listName: string;
  codePlaceholder: string;
  namePlaceholder: string;
  parent: string;
  searchLabel: string;
  searchPlaceholder: string;
}

export interface CodeAdapter {
  kind: CodeKind;
  detailPath: (id: number) => string;
  keys: CodeCacheKeys;
  serverFields: ServerFieldNames;
  labels: CodeLabels;
  serverProcessFilter: boolean;
  fetchList: (client: Client, filters: CodeFilters) => Promise<CodeListResult>;
  fetchAllForOptions: (client: Client) => Promise<CodeListResult>;
  fetchDetail: (client: Client, id: number) => Promise<CodeDetailResult>;
  create: (
    client: Client,
    values: CodeFormValues,
    headers: WriteHeaders,
  ) => Promise<ApiCallResult<HierarchyCode>>;
  update: (
    client: Client,
    id: number,
    values: CodeFormValues,
    preservedProcessId: number | null,
    headers: WriteHeaders,
  ) => Promise<ApiCallResult<HierarchyCode>>;
  deactivate: (
    client: Client,
    id: number,
    headers: WriteHeaders,
  ) => Promise<ApiCallResult<HierarchyCode>>;
  activate: (
    client: Client,
    id: number,
    headers: WriteHeaders,
  ) => Promise<ApiCallResult<HierarchyCode>>;
}

const t = messages.defectCauseCode;

type DefectCodeCreate = components['schemas']['DefectCodeCreate'];
type DefectCodeUpdate = components['schemas']['DefectCodeUpdate'];

const toWriteResult = <TRaw>(
  result: { data?: TRaw; error?: unknown; response: Response },
  toCode: (raw: TRaw) => HierarchyCode,
): ApiCallResult<HierarchyCode> => ({
  data: result.data === undefined ? undefined : toCode(result.data),
  error: result.error,
  response: result.response,
});

const toDefectCreate = (payload: CodeWritePayload): DefectCodeCreate => ({
  defectCode: payload.code,
  defectName: payload.name,
  ...(payload.nameKo === null ? {} : { nameKo: payload.nameKo }),
  ...(payload.nameVi === null ? {} : { nameVi: payload.nameVi }),
  ...(payload.parentId === null ? {} : { parentDefectCodeId: payload.parentId }),
});

const toDefectUpdate = (payload: CodeWritePayload): DefectCodeUpdate => ({
  defectCode: payload.code,
  defectName: payload.name,
  nameKo: payload.nameKo,
  nameVi: payload.nameVi,
  parentDefectCodeId: payload.parentId,
  ...(payload.processId === null ? {} : { processId: payload.processId }),
});

const listQuery = (
  filters: CodeFilters,
): { q?: string; includeInactive?: boolean; processId?: number; page: number; size: number } => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(filters.processId === '' ? {} : { processId: Number(filters.processId) }),
  page: filters.page,
  size: filters.size,
});

export const defectCodeAdapter: CodeAdapter = {
  kind: 'defect',
  detailPath: (id) => `/quality/defect-codes/${String(id)}`,
  keys: {
    all: ['defect-codes'],
    list: (filters) => ['defect-codes', 'list', filters],
    detail: (id) => ['defect-codes', 'detail', id],
    options: ['defect-codes', 'options'],
  },
  serverFields: { code: 'defectCode', name: 'defectName', parentId: 'parentDefectCodeId' },
  serverProcessFilter: true,
  labels: {
    tab: t.tabs.defect,
    code: t.fields.defectCode,
    name: t.fields.defectName,
    listCode: t.listColumns.defectCode,
    listName: t.listColumns.defectName,
    parent: t.fields.parent,
    searchLabel: t.filters.defectSearchLabel,
    searchPlaceholder: t.filters.defectSearchPlaceholder,
    codePlaceholder: t.dialog.defectCodePlaceholder,
    namePlaceholder: t.dialog.defectNamePlaceholder,
  },
  fetchList: async (client, filters) => {
    const data = await runRequest(() =>
      client.GET('/quality/defect-codes', { params: { query: listQuery(filters) } }),
    );

    return { items: data.items.map(defectToHierarchyCode), page: data.page };
  },
  fetchAllForOptions: async (client) => {
    const data = await fetchAllPages((page, size) =>
      runRequest(() =>
        client.GET('/quality/defect-codes', {
          params: { query: { includeInactive: true, page, size } },
        }),
      ),
    );

    return { items: data.items.map(defectToHierarchyCode), page: data.page };
  },
  fetchDetail: async (client, id) => {
    const data = await runRequest(() =>
      client.GET('/quality/defect-codes/{defectCodeId}', {
        params: { path: { defectCodeId: id } },
      }),
    );

    return {
      code: defectToHierarchyCode(data.defectCode),
      editability: data.editability,
      processId: data.defectCode.processId ?? null,
    };
  },
  create: async (client, values, headers) =>
    toWriteResult(
      await client.POST('/quality/defect-codes', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toDefectCreate(toWritePayload(values, null)),
      }),
      defectToHierarchyCode,
    ),
  update: async (client, id, values, preservedProcessId, headers) =>
    toWriteResult(
      await client.PUT('/quality/defect-codes/{defectCodeId}', {
        params: {
          path: { defectCodeId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toDefectUpdate(toWritePayload(values, preservedProcessId)),
      }),
      defectToHierarchyCode,
    ),
  deactivate: async (client, id, headers) =>
    toWriteResult(
      await client.POST('/quality/defect-codes/{defectCodeId}:deactivate', {
        params: {
          path: { defectCodeId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
      defectToHierarchyCode,
    ),
  activate: async (client, id, headers) =>
    toWriteResult(
      await client.POST('/quality/defect-codes/{defectCodeId}:activate', {
        params: {
          path: { defectCodeId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
      defectToHierarchyCode,
    ),
};
