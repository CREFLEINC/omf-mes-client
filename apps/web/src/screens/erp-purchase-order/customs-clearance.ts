import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { purchaseOrderKeys } from './queries';

const t = messages.erpPurchaseOrder;

export const CUSTOMS_RESULT = {
  saved: 'SAVED',
  notFound: 'NOT_FOUND',
  multiple: 'MULTIPLE',
} as const;

export type CustomsClearanceFetchResult = components['schemas']['CustomsClearanceFetchResult'];

export const useFetchCustomsClearances = (): UseMutationResult<
  CustomsClearanceFetchResult,
  Error,
  number
> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (purchaseOrderId: number) =>
      runRequest(() =>
        client.POST(
          '/integration/erp-sync/purchase-orders/{purchaseOrderId}/customs-clearances:fetch',
          { params: { path: { purchaseOrderId } } },
        ),
      ),
    onSuccess: (data) =>
      queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.detail(data.purchaseOrderId) }),
  });
};

export interface CustomsCandidate {
  customsClearanceNo: string;
  customsClearanceSeq: number;
}

export type CustomsClearanceSelected = components['schemas']['CustomsClearanceSelected'];

export const useSelectCustomsClearance = (): UseMutationResult<
  CustomsClearanceSelected,
  Error,
  { purchaseOrderLineId: number; candidate: CustomsCandidate }
> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ purchaseOrderLineId, candidate }) =>
      runRequest(() =>
        client.PUT(
          '/integration/erp-sync/purchase-order-lines/{purchaseOrderLineId}/customs-clearance',
          { params: { path: { purchaseOrderLineId } }, body: candidate },
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all }),
  });
};

export const formatCustomsClearance = (
  no: string | null | undefined,
  seq: number | null | undefined,
): string | null => {
  if (no === null || no === undefined || no.trim() === '') return null;
  return seq === null || seq === undefined ? no : `${no} / ${String(seq)}`;
};

export const summarizeCustomsResult = (result: CustomsClearanceFetchResult): string => {
  const count = (code: string) => result.lines.filter((line) => line.result === code).length;
  return t.customs.summary(
    result.lines.length,
    count(CUSTOMS_RESULT.saved),
    count(CUSTOMS_RESULT.notFound),
    count(CUSTOMS_RESULT.multiple),
  );
};

export const customsErrorMessage = (error: ApiError, httpStatus: number | undefined): string => {
  if (error.kind === 'stateLocked' || error.kind === 'validation') {
    const first = error.errors[0]?.message;
    if (first !== undefined && first !== '') return first;
  }
  if (error.kind === 'http' && error.message !== undefined && error.message !== '') {
    return error.message;
  }
  if (httpStatus === 404 || (error.kind === 'http' && error.status === 404)) {
    return t.customs.notFoundOrder;
  }
  return t.loadFailedDescription;
};
