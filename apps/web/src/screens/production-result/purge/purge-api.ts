import { masterName } from '../../../patterns/master-name';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest, type ApiCallResult } from '../../../patterns/request';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

/**
 * 퍼지 계약(서버 회신 2026-12-11 · `contracts/production-02생산실행.json` 에 들어갈 예정).
 *
 * ⚠ **생성된 타입(api.d.ts)에 아직 없다.** 서버 PR 이 머지되고 계약을 다시 받으면 아래 `LooseClient` 를 걷어내고
 *    `client.GET('/production/purges', …)` 처럼 생성된 경로로 바꾼다. 그때까지 모양은 이 파일 한 곳에만 둔다.
 */
export interface PurgeCreate {
  workOrderId: number;
  lotId: number;
  purgeQty: number;
  uomId: number;
  reasonCode: string;
  occurredAt: string;
  remarks?: string;
}

export interface PurgeRow {
  purgeId: number;
  occurredAt: string;
  workOrderId: number;
  lotId: number;
  lotNo: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  purgeQty: number;
  uomId: number;
  reasonCode: string;
  reasonName?: string | null;
  equipmentId?: number | null;
  workerNo?: string | null;
  cancelledAt?: string | null;
}

interface PurgePage {
  items: PurgeRow[];
}

type Init = {
  params?: {
    path?: Record<string, number>;
    query?: Record<string, string | number>;
    header?: Record<string, string>;
  };
  body?: unknown;
};

interface LooseClient {
  GET: (path: string, init?: Init) => Promise<ApiCallResult<unknown>>;
  POST: (path: string, init?: Init) => Promise<ApiCallResult<unknown>>;
}

export const PURGE_REASON_GROUP_CODE = 'PURGE_REASON';
const REASON_SIZE = 50;
const LIST_SIZE = 200;

export const purgeKeys = {
  all: ['production-purge'] as const,
  list: (workOrderId: number) => ['production-purge', 'list', workOrderId] as const,
  reasons: ['production-purge', 'reasons'] as const,
  lots: (workOrderId: number) => ['production-purge', 'issued-lots', workOrderId] as const,
};

const useLooseClient = (): LooseClient => {
  const { client } = useApiClient();
  return client as unknown as LooseClient;
};

/** 퍼지할 수 있는 LOT — 투입 목록이 아니라 이 W/O 로 나온 LOT(투입 스캔을 끈 공정도 고를 수 있게 · 서버 회신). */
export const usePurgeLots = (workOrderId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.lots(workOrderId),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
        }),
      );
      return data.items;
    },
  });
};

export interface PurgeReason {
  code: string;
  name: string;
}

export const usePurgeReasons = () => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.reasons,
    queryFn: async (): Promise<PurgeReason[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: PURGE_REASON_GROUP_CODE, size: REASON_SIZE } },
        }),
      );
      return data.items.map((item) => ({ code: item.code, name: masterName(item, item.codeName) }));
    },
  });
};

export const usePurgeList = (workOrderId: number) => {
  const client = useLooseClient();
  return useQuery({
    queryKey: purgeKeys.list(workOrderId),
    retry: false,
    queryFn: async (): Promise<PurgeRow[]> => {
      const data = (await runRequest(() =>
        client.GET('/production/purges', {
          params: { query: { workOrderId, size: LIST_SIZE } },
        }),
      )) as PurgePage;
      return data.items;
    },
  });
};

const newKey = (): string => globalThis.crypto.randomUUID();

/*
 * 409 QTY_EXCEEDED 의 `meta.availableQty`(지금 퍼지할 수 있는 양). 공용 오류 정규화가 이 meta 를 버리므로
 * 받은 본문에서 따로 꺼내 던진 오류에 붙여 둔다.
 */
const availableByError = new WeakMap<object, number>();

const rememberAvailable = (error: unknown, raw: unknown): void => {
  if (typeof error !== 'object' || error === null) return;
  if (typeof raw !== 'object' || raw === null) return;
  const meta = (raw as { meta?: unknown }).meta;
  if (typeof meta !== 'object' || meta === null) return;
  const qty = (meta as { availableQty?: unknown }).availableQty;
  if (typeof qty === 'number') availableByError.set(error, qty);
};

export const purgeAvailableOf = (error: unknown): number | null =>
  typeof error === 'object' && error !== null ? (availableByError.get(error) ?? null) : null;

/**
 * 퍼지 등록. 멱등키는 «같은 입력»을 다시 보낼 때 그대로 쓴다 — 응답을 못 받고 다시 누른 것이 두 번 빠지지 않게.
 * 입력이 바뀌면 새 키를 쓴다.
 */
export const useCreatePurge = (workerNo: string | null) => {
  const client = useLooseClient();
  const queryClient = useQueryClient();
  const keyRef = useRef<{ signature: string | null; key: string } | null>(null);

  return useMutation({
    mutationFn: async (body: PurgeCreate) => {
      if (workerNo === null) throw new Error('사번이 없으면 퍼지를 보내지 않습니다.');
      const signature = JSON.stringify({ ...body, occurredAt: undefined });
      if (keyRef.current?.signature !== signature) {
        keyRef.current = { signature, key: newKey() };
      }
      const key = keyRef.current.key;
      let raw: unknown;
      try {
        return (await runRequest(async () => {
          const result = await client.POST('/production/purges', {
            params: { header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo } },
            body,
          });
          raw = result.error;
          return result;
        })) as PurgeRow;
      } catch (error) {
        rememberAvailable(error, raw);
        throw error;
      }
    },
    onSuccess: () => {
      keyRef.current = null;
      void queryClient.invalidateQueries({ queryKey: purgeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['pop-work-steps'] });
    },
  });
};

export const useCancelPurge = (workerNo: string | null) => {
  const client = useLooseClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (purgeId: number) => {
      if (workerNo === null) throw new Error('사번이 없으면 퍼지 취소를 보내지 않습니다.');
      return runRequest(() =>
        client.POST(`/production/purges/${String(purgeId)}:cancel`, {
          params: { header: { 'Idempotency-Key': newKey(), 'X-Worker-No': workerNo } },
        }),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purgeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['pop-work-steps'] });
    },
  });
};
