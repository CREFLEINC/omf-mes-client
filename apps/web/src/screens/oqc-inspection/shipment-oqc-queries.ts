import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { INSPECTION_HUB_COUNTS_KEY } from '../../patterns/inspection-hub-counts';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import { iqcInspectionKeys } from '../iqc-inspection/queries';
import { oqcInspectionKeys } from './queries';
import {
  toShipmentResultBody,
  toShipmentResultUpdateBody,
  type ShipmentResultInput,
} from './shipment-oqc';
import type { InspectionRequestResponse } from './types';

type ShipmentRequest = components['schemas']['ShipmentRequest'];
type ShipmentRequestLot = components['schemas']['ShipmentRequestLot'];
type SerialInput = components['schemas']['InspectionSerialJudgmentInput'];
type InspectionResult = components['schemas']['InspectionResult'];

export const shipmentOqcKeys = {
  detail: (inspectionRequestId: number) =>
    [...oqcInspectionKeys.all, 'shipment-detail', inspectionRequestId] as const,
  shipmentRequest: (shipmentRequestId: number) =>
    [...oqcInspectionKeys.all, 'shipment-request', shipmentRequestId] as const,
};

export const useShipmentOqcRequest = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequestResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentOqcKeys.detail(inspectionRequestId ?? 0),
    enabled: inspectionRequestId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: inspectionRequestId as number } },
        }),
      ),
  });
};

export interface ShipmentRequestRef {
  shipmentRequestNo: string;
  customerName: string | null;
  shipToName: string | null;
  itemCode: string | null;
  itemName: string | null;
  targetQty: number;
  pickedQty: number;
  overQty: number;
  lotOf: (lotId: number) => ShipmentRequestLot | null;
  lotPlaceOf: (
    lotId: number,
  ) => { lineNo: number; warehouseName: string | null; plantName: string | null } | null;
}

export const toShipmentRequestRef = (
  request: ShipmentRequest,
  itemId: number,
  names: { customer: string | null; shipTo: string | null },
): ShipmentRequestRef => {
  const lines = (request.lines ?? []).filter((line) => line.itemId === itemId);
  const lots = lines.flatMap((line) => line.lots ?? []);
  const targetQty = lines.reduce((sum, line) => sum + line.allocatedQty, 0);
  const pickedQty = lines.reduce((sum, line) => sum + line.pickedQty, 0);

  return {
    shipmentRequestNo: request.shipmentRequestNo,
    customerName: names.customer,
    shipToName: names.shipTo,
    itemCode: lines[0]?.itemCode ?? null,
    itemName: lines[0]?.itemName ?? null,
    targetQty,
    pickedQty,
    overQty: Math.max(0, pickedQty - targetQty),
    lotOf: (lotId) =>
      lots.find((lot) => lot.lotId === lotId && lot.statusCode !== 'REPLACED') ??
      lots.find((lot) => lot.lotId === lotId) ??
      null,
    lotPlaceOf: (lotId) => {
      const line = lines.find((candidate) =>
        (candidate.lots ?? []).some((lot) => lot.lotId === lotId && lot.statusCode !== 'REPLACED'),
      );
      if (line === undefined) return null;
      return {
        lineNo: line.lineNo,
        warehouseName: line.warehouse?.warehouseName ?? null,
        plantName: line.warehouse?.plantName ?? null,
      };
    },
  };
};

export interface ShipmentRequestRefQuery {
  data: ShipmentRequestRef | undefined;
  isError: boolean;
}

export const useShipmentRequestRef = (
  shipmentRequestId: number | null,
  itemId: number,
): ShipmentRequestRefQuery => {
  const { client } = useApiClient();
  const request = useQuery({
    queryKey: shipmentOqcKeys.shipmentRequest(shipmentRequestId ?? 0),
    enabled: shipmentRequestId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
          params: { path: { shipmentRequestId: shipmentRequestId as number } },
        }),
      ),
  });
  return {
    data:
      request.data === undefined
        ? undefined
        : toShipmentRequestRef(request.data, itemId, {
            customer: request.data.customer?.partnerName ?? null,
            shipTo: request.data.shipTo?.partnerName ?? null,
          }),
    isError: request.isError,
  };
};

export interface SaveShipmentResultVariables extends ShipmentResultInput {
  inspectionRequestId: number;
  uomId: number;
  inspectedAt: string;
  serials: readonly SerialInput[];
  editing: { inspectionResultId: number; versionNo: number } | null;
}

export const useSaveShipmentResult = (
  inspectionRequestId: number | null,
  onSaved: (result: InspectionResult) => void,
  workerNo?: string,
): MasterWriteResult<SaveShipmentResultVariables> => {
  const { client } = useApiClient();
  const id = inspectionRequestId ?? 0;

  return useMasterWrite<SaveShipmentResultVariables, InspectionResult>({
    request: (variables, headers): Promise<ApiCallResult<InspectionResult>> => {
      const workerHeaders = workerNo === undefined ? {} : { headers: { 'X-Worker-No': workerNo } };
      if (variables.editing !== null) {
        return client.PUT('/quality/inspection-results/{inspectionResultId}', {
          params: {
            path: { inspectionResultId: variables.editing.inspectionResultId },
            header: {
              'Idempotency-Key': headers['Idempotency-Key'],
              'If-Match': String(variables.editing.versionNo),
            },
          },
          ...workerHeaders,
          body: toShipmentResultUpdateBody(variables),
        });
      }
      return client.POST('/quality/inspection-results', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        ...workerHeaders,
        body: toShipmentResultBody(variables),
      });
    },
    etagPath: null,
    invalidateKeys: [
      shipmentOqcKeys.detail(id),
      oqcInspectionKeys.detail(id),
      oqcInspectionKeys.rounds(id),
      oqcInspectionKeys.queues(),
      oqcInspectionKeys.serialRecords(id),
      [...iqcInspectionKeys.all, 'measurements'],
      INSPECTION_HUB_COUNTS_KEY,
      ['inspection-history', id],
    ],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: onSaved,
  });
};
