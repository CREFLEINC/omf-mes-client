import { isForbidden, type ApiClient, type components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { codeValueName } from '../../patterns/master-name';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { warehouseLocalName } from '../../patterns/warehouse-name';
import { useMasterWrite, type MasterWriteResult, type WriteHeaders } from '../../patterns/master';
import { runRequest, toApiError, type ApiCallResult } from '../../patterns/request';
import type { Submission } from './approval-progress';
import { CANCEL_FORM_FIELDS } from './cancel-reason-draft';
import type { DetailSelection } from './detail-selection';
import type { CancelableDocumentTypeCode, CancelResource } from './document-types';
import type { DocumentProgressListQuery } from './filters';
import {
  toCancelExecutionView,
  toDocumentProgressDetailView,
  toDocumentProgressView,
  type ApprovalRequestDetailResponse,
  type CancelExecutionView,
  type DocumentProgressDetailView,
  type DocumentProgressListResult,
  type SelectOption,
} from './types';

type Client = ApiClient['client'];

export type CodeNameOf = (code: string) => string;

interface CodeValueRow {
  code: string;
  name: string;
  isActive: boolean;
}

const useCodeValues = (group: string | null): UseQueryResult<CodeValueRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['document-progress', 'code-values', group],
    enabled: group !== null,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: group ?? '',
        includeInactive: true,
      });

      return data.items.map((value) => ({
        code: value.code,
        name: codeValueName(group ?? '', value),
        isActive: value.isActive,
      }));
    },
  });
};

export const useCodeNames = (group: string | null): CodeNameOf => {
  const rows = useCodeValues(group).data;
  const names = useMemo(() => new Map(rows?.map((row) => [row.code, row.name])), [rows]);

  return useCallback((code) => names.get(code) ?? code, [names]);
};

export const useCodeOptions = (group: string): SelectOption[] => {
  const rows = useCodeValues(group).data;

  return useMemo(
    () =>
      (rows ?? [])
        .filter((row) => row.isActive)
        .map((row) => ({ value: row.code, label: row.name })),
    [rows],
  );
};

export interface WarehouseOption extends SelectOption {
  code: string;
}

export const useWarehouseOptions = (selected: string): WarehouseOption[] => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  const rows = useQuery({
    queryKey: ['document-progress', 'warehouses'],
    queryFn: (context) => fetchWarehouseList(context, client, { includeInactive: true }),
  }).data?.items;

  return useMemo(
    () =>
      (rows ?? [])
        .filter(
          (row) =>
            String(row.warehouseId) === selected || (row.isActive && inCurrentPlant(row.plantId)),
        )
        .map((row) => ({
          value: String(row.warehouseId),
          code: row.warehouseCode,
          label: `${row.warehouseCode} ${warehouseLocalName(row.warehouseName)}`,
        })),
    [rows, selected, inCurrentPlant],
  );
};

type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];
export type ApprovalRequestRef = components['schemas']['ApprovalRequestRef'];
type CancelResultResponse = components['schemas']['CancelResult'];
type CancelWithdrawResultResponse = components['schemas']['CancelWithdrawResult'];

const ALL_KEY = ['document-progress'] as const;

type ListQueryKey = Omit<DocumentProgressListQuery, 'documentTypeCode'> & {
  documentTypeCode: DocumentProgressListQuery['documentTypeCode'] | '';
};

export const documentProgressKeys = {
  all: ALL_KEY,
  list: (query: ListQueryKey) => [...ALL_KEY, 'list', query] as const,
  detail: (documentTypeCode: string, documentId: number) =>
    [...ALL_KEY, 'detail', documentTypeCode, documentId] as const,
};

const fetchDocumentProgressList = async (
  client: Client,
  query: DocumentProgressListQuery,
  signal?: AbortSignal,
): Promise<DocumentProgressListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/document-progress', { params: { query }, signal }),
  );

  return { items: data.items.map(toDocumentProgressView), page: data.page };
};

const EMPTY_QUERY: ListQueryKey = { documentTypeCode: '', cancellableOnly: false };

export const useDocumentProgressList = (
  query: DocumentProgressListQuery | null,
): UseQueryResult<DocumentProgressListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: documentProgressKeys.list(query ?? EMPTY_QUERY),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('문서 유형을 고르기 전에는 진행현황을 조회하지 않습니다.');
      }

      return fetchDocumentProgressList(client, query, signal);
    },
  });
};

const fetchDocumentProgressDetail = async (
  client: Client,
  selection: DetailSelection,
  signal?: AbortSignal,
): Promise<DocumentProgressDetailView> => {
  const data = await runRequest(() =>
    client.GET('/logistics/document-progress/{documentTypeCode}/{documentId}', {
      params: {
        path: {
          documentTypeCode: selection.documentTypeCode,
          documentId: selection.documentId,
        },
      },
      signal,
    }),
  );

  return toDocumentProgressDetailView(data);
};

export const useDocumentProgressDetail = (
  selection: DetailSelection | null,
): UseQueryResult<DocumentProgressDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: documentProgressKeys.detail(
      selection?.documentTypeCode ?? '',
      selection?.documentId ?? 0,
    ),
    enabled: selection !== null,
    queryFn: ({ signal }) => {
      if (selection === null) {
        throw new Error('고른 문서가 없으면 진행현황 상세를 조회하지 않습니다.');
      }

      return fetchDocumentProgressDetail(client, selection, signal);
    },
  });
};

export const isDocumentProgressNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const isUnsupportedDocumentType = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 400;
};

export interface CancelTarget {
  documentTypeCode: CancelableDocumentTypeCode;
  resource: CancelResource;
  documentId: number;
}

const CANCEL_RESOURCE_KEY = ['document-cancel-resource'] as const;

export const cancelResourceKeys = {
  all: CANCEL_RESOURCE_KEY,
  detail: (resource: CancelResource, documentId: number) =>
    [...CANCEL_RESOURCE_KEY, resource, documentId] as const,
};

const NO_CANCEL_TARGET: CancelTarget = {
  documentTypeCode: 'GOODS_RECEIPT',
  resource: 'goods-receipts',
  documentId: 0,
};

export const cancelResourceDetailPath = (resource: CancelResource, documentId: number): string =>
  `/logistics/${resource}/${String(documentId)}`;

interface CancelResourceApi {
  fetchDetail: () => Promise<ApiCallResult<unknown>>;
}

const cancelResourceApiOf = (
  client: Client,
  resource: CancelResource,
  documentId: number,
  signal?: AbortSignal,
): CancelResourceApi => {
  switch (resource) {
    case 'goods-receipts':
      return {
        fetchDetail: () =>
          client.GET('/logistics/goods-receipts/{goodsReceiptId}', {
            params: { path: { goodsReceiptId: documentId } },
            signal,
          }),
      };
    case 'inbound-receipts':
      return {
        fetchDetail: () =>
          client.GET('/logistics/inbound-receipts/{inboundReceiptId}', {
            params: { path: { inboundReceiptId: documentId } },
            signal,
          }),
      };
    case 'goods-issues':
      return {
        fetchDetail: () =>
          client.GET('/logistics/goods-issues/{goodsIssueId}', {
            params: { path: { goodsIssueId: documentId } },
            signal,
          }),
      };
  }
};

const cancelHeaders = (headers: WriteHeaders) => ({
  'Idempotency-Key': headers['Idempotency-Key'],
  'If-Match': headers['If-Match'] ?? '',
});

const requestDocumentCancel = (
  client: Client,
  target: CancelTarget,
  body: ApprovalRequestCreate,
  headers: WriteHeaders,
): Promise<ApiCallResult<ApprovalRequestRef>> =>
  client.POST('/logistics/document-progress/{documentTypeCode}/{documentId}:request-cancel', {
    params: {
      path: {
        documentTypeCode: target.documentTypeCode,
        documentId: target.documentId,
      },
      header: cancelHeaders(headers),
    },
    body,
  });

const executeDocumentCancel = (
  client: Client,
  target: CancelTarget,
  headers: WriteHeaders,
): Promise<ApiCallResult<CancelResultResponse>> =>
  client.POST('/logistics/document-progress/{documentTypeCode}/{documentId}:cancel', {
    params: {
      path: {
        documentTypeCode: target.documentTypeCode,
        documentId: target.documentId,
      },
      header: cancelHeaders(headers),
    },
  });

const withdrawDocumentCancel = (
  client: Client,
  target: CancelTarget,
  headers: WriteHeaders,
): Promise<ApiCallResult<CancelWithdrawResultResponse>> =>
  client.POST('/logistics/document-progress/{documentTypeCode}/{documentId}:withdraw-cancel', {
    params: {
      path: {
        documentTypeCode: target.documentTypeCode,
        documentId: target.documentId,
      },
      header: cancelHeaders(headers),
    },
  });

export interface SupplierReturnSummary {
  returnPlanCode: string | null;
  replacedQty: number;
}

export type CancelResourceLock = CancelTarget & { supplierReturn?: SupplierReturnSummary };

const supplierReturnOf = (detail: unknown): SupplierReturnSummary | undefined => {
  const issue = (detail as { goodsIssue?: components['schemas']['GoodsIssue'] } | null | undefined)
    ?.goodsIssue;

  return issue?.issueTypeCode === 'SUPPLIER_RETURN'
    ? { returnPlanCode: issue.returnPlanCode ?? null, replacedQty: issue.replacedQty ?? 0 }
    : undefined;
};

const fetchCancelResourceLock = async (
  client: Client,
  target: CancelTarget,
  signal?: AbortSignal,
): Promise<CancelResourceLock> => {
  const detail = await runRequest(() =>
    cancelResourceApiOf(client, target.resource, target.documentId, signal).fetchDetail(),
  );
  const supplierReturn = supplierReturnOf(detail);

  return supplierReturn === undefined ? target : { ...target, supplierReturn };
};

export const useCancelResourceLock = (
  target: CancelTarget | null,
): UseQueryResult<CancelResourceLock> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: cancelResourceKeys.detail(
      (target ?? NO_CANCEL_TARGET).resource,
      (target ?? NO_CANCEL_TARGET).documentId,
    ),
    enabled: target !== null,
    queryFn: ({ signal }) => {
      if (target === null) {
        throw new Error('취소 대상이 없으면 잠금 토큰을 조회하지 않습니다.');
      }

      return fetchCancelResourceLock(client, target, signal);
    },
  });
};

export const isCancelResourceForbidden = (error: unknown): boolean => {
  return isForbidden(toApiError(error));
};

export const isCancelResourceNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

const APPROVAL_KEY = ['document-progress-approval'] as const;
const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

export const approvalKeys = {
  all: APPROVAL_KEY,
  detail: (approvalRequestId: number) => [...APPROVAL_KEY, 'detail', approvalRequestId] as const,
};

const NO_APPROVAL_REQUEST_ID = 0;

export const useCancelApprovalRequest = (
  submission: Submission,
): UseQueryResult<ApprovalRequestDetailResponse> => {
  const { client } = useApiClient();
  const approvalRequestId = submission.kind === 'submitted' ? submission.approvalRequestId : null;

  return useQuery({
    queryKey: approvalKeys.detail(approvalRequestId ?? NO_APPROVAL_REQUEST_ID),
    enabled: approvalRequestId !== null,
    queryFn: ({ signal }) => {
      if (approvalRequestId === null) {
        throw new Error('조회할 수 있는 승인 요청이 없으면 승인 진행을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId } },
          signal,
        }),
      );
    },
  });
};

export const isApprovalForbidden = (error: unknown): boolean => {
  return isForbidden(toApiError(error));
};

export const isApprovalNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export interface RequestDocumentCancelOptions {
  target: CancelTarget | null;
  onSuccess: (data: ApprovalRequestRef) => void;
}

export const useRequestDocumentCancel = (
  options: RequestDocumentCancelOptions,
): MasterWriteResult<ApprovalRequestCreate> => {
  const { client } = useApiClient();
  const { target } = options;

  return useMasterWrite<ApprovalRequestCreate, ApprovalRequestRef>({
    request: (body, headers) => {
      if (target === null) {
        throw new Error('취소할 문서를 고르기 전에는 취소 요청을 올리지 않습니다.');
      }

      return requestDocumentCancel(client, target, body, headers);
    },
    etagPath: target === null ? null : cancelResourceDetailPath(target.resource, target.documentId),
    invalidateKeys: [
      documentProgressKeys.all,
      cancelResourceKeys.all,
      approvalKeys.all,
      APPROVAL_INBOX_KEY,
    ],
    knownFields: CANCEL_FORM_FIELDS,
    onSuccess: options.onSuccess,
  });
};

export interface ExecuteDocumentCancelOptions {
  target: CancelTarget | null;
  onSuccess: (data: CancelExecutionView) => void;
}

export const useExecuteDocumentCancel = (
  options: ExecuteDocumentCancelOptions,
): MasterWriteResult<void> => {
  const { client } = useApiClient();
  const { target } = options;

  return useMasterWrite<void, CancelResultResponse>({
    request: (_variables, headers) => {
      if (target === null) {
        throw new Error('취소할 문서를 고르기 전에는 취소를 실행하지 않습니다.');
      }

      return executeDocumentCancel(client, target, headers);
    },
    etagPath: target === null ? null : cancelResourceDetailPath(target.resource, target.documentId),
    invalidateKeys: [documentProgressKeys.all, cancelResourceKeys.all, approvalKeys.all],
    knownFields: [],
    onSuccess: (data) => {
      options.onSuccess(toCancelExecutionView(data));
    },
  });
};

export interface WithdrawDocumentCancelOptions {
  target: CancelTarget | null;
  onSuccess: () => void;
}

export const useWithdrawDocumentCancel = (
  options: WithdrawDocumentCancelOptions,
): MasterWriteResult<void> => {
  const { client } = useApiClient();
  const { target } = options;

  return useMasterWrite<void, CancelWithdrawResultResponse>({
    request: (_variables, headers) => {
      if (target === null) {
        throw new Error('취소 요청을 회수할 문서를 고르기 전에는 회수하지 않습니다.');
      }

      return withdrawDocumentCancel(client, target, headers);
    },
    etagPath: target === null ? null : cancelResourceDetailPath(target.resource, target.documentId),
    invalidateKeys: [
      documentProgressKeys.all,
      cancelResourceKeys.all,
      approvalKeys.all,
      APPROVAL_INBOX_KEY,
    ],
    knownFields: [],
    onSuccess: () => {
      options.onSuccess();
    },
  });
};
