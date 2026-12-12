import type { components, ConflictCause } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import {
  summarizeOutcomes,
  toFailureKind,
  type ConfirmOutcome,
  type ConfirmSummary,
} from './confirm-run';
import { shipmentConfirmKeys, shipmentDetailPath } from './shipment-queries';
import type { ShipmentRow } from './shipment-types';

type ShipmentCancelRequestBody = components['schemas']['ShipmentCancelRequest'];
type ShipmentCancelBody = components['schemas']['ShipmentCancel'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const codeOf = (error: unknown): string | undefined => {
  if (!isRecord(error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
};

const CONFLICT_CAUSES: readonly ConflictCause[] = ['user', 'erpSync', 'workerLease'];

const causeOf = (error: unknown): ConflictCause | undefined => {
  if (!isRecord(error)) return undefined;
  return CONFLICT_CAUSES.includes(error.conflictCause as ConflictCause)
    ? (error.conflictCause as ConflictCause)
    : undefined;
};

export interface ConfirmRunState {
  isRunning: boolean;
  summary: ConfirmSummary | null;
}

export interface ConfirmRunner extends ConfirmRunState {
  run: (rows: readonly ShipmentRow[]) => Promise<void>;
  reset: () => void;
}

export const useConfirmRunner = (): ConfirmRunner => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [state, setState] = useState<ConfirmRunState>({ isRunning: false, summary: null });
  const keys = useRef(new Map<number, string>());

  const reset = useCallback(() => {
    setState({ isRunning: false, summary: null });
  }, []);

  const run = useCallback(
    async (rows: readonly ShipmentRow[]) => {
      setState({ isRunning: true, summary: null });
      const outcomes: ConfirmOutcome[] = [];

      for (const row of rows) {
        const key = keys.current.get(row.shipmentId) ?? createIdempotencyKey();
        keys.current.set(row.shipmentId, key);

        const detail = await client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId: row.shipmentId } },
        });
        const ifMatch = etags.ifMatch(shipmentDetailPath(row.shipmentId));

        if (detail.error !== undefined || ifMatch === undefined) {
          outcomes.push({
            shipmentId: row.shipmentId,
            shipmentNo: row.shipmentNo,
            failure: 'lock-unavailable',
          });
          continue;
        }

        const result = await client.POST('/logistics/shipments/{shipmentId}:confirm', {
          params: {
            path: { shipmentId: row.shipmentId },
            header: { 'Idempotency-Key': key, 'If-Match': ifMatch },
          },
        });

        if (result.error === undefined) {
          keys.current.delete(row.shipmentId);
          outcomes.push({ shipmentId: row.shipmentId, shipmentNo: row.shipmentNo, failure: null });
          continue;
        }

        const cause = causeOf(result.error);
        outcomes.push({
          shipmentId: row.shipmentId,
          shipmentNo: row.shipmentNo,
          failure: toFailureKind(result.response.status, codeOf(result.error)),
          ...(cause === undefined ? {} : { conflictCause: cause }),
        });
      }

      await queryClient.invalidateQueries({ queryKey: shipmentConfirmKeys.all });
      setState({ isRunning: false, summary: summarizeOutcomes(outcomes) });
    },
    [client, etags, queryClient],
  );

  return { ...state, run, reset };
};

const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

export interface CancelRequestOptions {
  shipmentId: number | null;
  onSuccess: () => void;
}

export const useCancelRequestMutation = (
  options: CancelRequestOptions,
): MasterWriteResult<ShipmentCancelRequestBody> => {
  const { client } = useApiClient();
  const { shipmentId } = options;

  return useMasterWrite<ShipmentCancelRequestBody, unknown>({
    request: (body, headers) => {
      if (shipmentId === null) {
        throw new Error('출하를 고르기 전에는 취소 요청을 보내지 않습니다.');
      }

      return client.POST('/logistics/shipments/{shipmentId}:request-cancel', {
        params: {
          path: { shipmentId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      });
    },
    etagPath: shipmentId === null ? null : shipmentDetailPath(shipmentId),
    invalidateKeys: [shipmentConfirmKeys.all, APPROVAL_INBOX_KEY],
    knownFields: ['reason'],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};

export const useCancelExecuteMutation = (
  options: CancelRequestOptions,
): MasterWriteResult<ShipmentCancelBody> => {
  const { client } = useApiClient();
  const { shipmentId } = options;

  return useMasterWrite<ShipmentCancelBody, unknown>({
    request: (body, headers) => {
      if (shipmentId === null) {
        throw new Error('출하를 고르기 전에는 취소를 실행하지 않습니다.');
      }

      return client.POST('/logistics/shipments/{shipmentId}:cancel', {
        params: {
          path: { shipmentId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      });
    },
    etagPath: shipmentId === null ? null : shipmentDetailPath(shipmentId),
    invalidateKeys: [shipmentConfirmKeys.all],
    knownFields: ['remarks', 'businessDate', 'occurredAt'],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};
