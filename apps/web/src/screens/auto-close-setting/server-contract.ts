import type { ApiClient, components } from '@omf-mes/api-client';

type OperationPolicy = components['schemas']['OperationPolicy'];

// TODO 서버 계약이 반영되면 api.d.ts 를 다시 만들고 이 파일의 형 변환을 지운다
export const INBOUND_POLICY_CODE =
  'INBOUND_LOT_AUTO_FINALIZE_DAYS' as unknown as OperationPolicy['policyCode'];

export const WORK_ORDER_POLICY_CODE = 'WORK_ORDER_AUTO_FINALIZE_DAYS' as const;

type InboundLotQuery = Parameters<typeof getInboundLots>[1];

const getInboundLots = (
  client: ApiClient['client'],
  query: { plantId: number; page: number; size: number },
  signal: AbortSignal,
) => client.GET('/logistics/inbound-lots', { params: { query }, signal });

export const getManualCloseLots = (
  client: ApiClient['client'],
  plantId: number,
  signal: AbortSignal,
) =>
  getInboundLots(
    client,
    { plantId, page: 1, size: 1, autoFinalizeStateCode: 'OFF' } as InboundLotQuery,
    signal,
  );

export const changedAtOf = (policy: OperationPolicy | undefined): string | null =>
  (policy as { updatedAt?: string | null } | undefined)?.updatedAt ?? null;
