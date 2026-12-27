import type { paths } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toShipmentDetail, type ShipmentDetail } from './shipment-types';

type ApprovalQuery = NonNullable<paths['/app/approval-requests']['get']['parameters']['query']>;

export const shipmentConfirmKeys = {
  all: ['shipment-schedule'] as const,
};

export const shipmentDetailPath = (shipmentId: number): string =>
  `/logistics/shipments/${String(shipmentId)}`;

export const useShipmentDetail = (shipmentId: number | null): UseQueryResult<ShipmentDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['shipment-schedule', 'shipment', shipmentId] as const,
    enabled: shipmentId !== null,
    queryFn: async ({ signal }) => {
      if (shipmentId === null) throw new Error('출하를 고르기 전에는 상세를 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId } },
          signal,
        }),
      );
      const request = await client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
        params: { path: { shipmentRequestId: data.shipmentRequestId } },
        signal,
      });

      return toShipmentDetail(
        data,
        request.data === undefined
          ? null
          : { shipmentRequestNo: request.data.shipmentRequestNo, lines: request.data.lines },
      );
    },
  });
};

export type CancelApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | null;

export const useCancelApproval = (
  shipmentId: number | null,
): UseQueryResult<CancelApprovalStatus> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['shipment-schedule', 'cancel-approval', shipmentId] as const,
    enabled: shipmentId !== null,
    queryFn: async ({ signal }) => {
      if (shipmentId === null) throw new Error('출하를 고르기 전에는 결재를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/app/approval-requests', {
          params: {
            query: {
              approvalTypeCode: 'SHIPMENT_CANCEL' as ApprovalQuery['approvalTypeCode'],
              targetTypeCode: 'SHIPMENT' as ApprovalQuery['targetTypeCode'],
              targetId: shipmentId,
              page: 1,
              size: 20,
            },
          },
          signal,
        }),
      );
      const latest = [...data.items].sort((a, b) => b.approvalRequestId - a.approvalRequestId)[0];
      return (latest?.statusCode ?? null) as CancelApprovalStatus;
    },
  });
};

export interface LinkedRequest {
  shipmentRequestId: number;
  shipmentId: number;
}

export const useLinkedRequest = (link: {
  approvalRequestId: number | null;
  shipmentId: number | null;
}): UseQueryResult<LinkedRequest | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['shipment-schedule', 'linked', link.approvalRequestId, link.shipmentId] as const,
    enabled: link.approvalRequestId !== null || link.shipmentId !== null,
    queryFn: async ({ signal }) => {
      let shipmentId = link.shipmentId;

      if (link.approvalRequestId !== null) {
        const approval = await runRequest(() =>
          client.GET('/app/approval-requests/{approvalRequestId}', {
            params: { path: { approvalRequestId: link.approvalRequestId as number } },
            signal,
          }),
        );
        if (approval.request.target.targetTypeCode === 'SHIPMENT') {
          shipmentId = approval.request.target.targetId;
        }
      }

      if (shipmentId === null) return null;

      const shipment = await runRequest(() =>
        client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId: shipmentId as number } },
          signal,
        }),
      );

      return { shipmentRequestId: shipment.shipmentRequestId, shipmentId: shipment.shipmentId };
    },
  });
};
