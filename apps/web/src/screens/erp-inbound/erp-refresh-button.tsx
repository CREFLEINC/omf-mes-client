import { Button, Icon, useToast, type ToastOptions } from '@crefle/web-ui';
import { STATE_LOCKED_CODE } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ApiRequestError, runRequest, toApiError } from '../../patterns/request';
import {
  isRunFinished,
  SYNC_POLL_MS,
  SYNC_RESULT,
  syncTableKeys,
  type SyncTableStatus,
  type SyncTablesResult,
} from './sync-tables';

const t = messages.erpRefresh;

/** ERP 에서 내려오는 목록 셋과 그 받기 표. */
export const ERP_REFRESH_INTERFACE = {
  purchaseOrder: 'IF-ERP-PO-RECV',
  productionOrder: 'IF-ERP-PRODORD-RECV',
  salesOrder: 'IF-ERP-SO-RECV',
} as const;

export type ErpRefreshTarget = keyof typeof ERP_REFRESH_INTERFACE;

/**
 * 받기가 끝나길 기다리는 가장 긴 시간. 실행기가 10초마다 요청을 보고 한 회차가 몇 초 걸리므로 넉넉히 잡는다.
 * 넘기면 목록만 다시 불러오고 「아직 끝나지 않았다」고 알린다.
 */
export const ERP_REFRESH_TIMEOUT_MS = 60_000;

type Outcome =
  | { kind: 'finished'; item: SyncTableStatus }
  /** 요청이 실렸다가 결과 기록 없이 사라졌다. */
  | { kind: 'lost' }
  | { kind: 'slow' }
  | { kind: 'requestFailed'; error: unknown };

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const toToast = (target: ErpRefreshTarget, outcome: Outcome): ToastOptions => {
  const name = t.targets[target];

  switch (outcome.kind) {
    case 'finished': {
      const { item } = outcome;
      if (item.lastStatusCode === SYNC_RESULT.failed) {
        return { variant: 'error', description: t.done.failed(name) };
      }
      const applied = item.lastAppliedCount ?? 0;
      const failed = item.lastFailedCount ?? 0;
      if (failed > 0) {
        return { variant: 'warning', description: t.done.withFailures(name, applied, failed) };
      }
      return {
        variant: 'success',
        description: applied > 0 ? t.done.applied(name, applied) : t.done.none(name),
      };
    }
    case 'lost':
      return { variant: 'info', description: t.done.reloaded };
    case 'slow':
      return { variant: 'warning', description: t.done.slow(name) };
    case 'requestFailed': {
      const status =
        outcome.error instanceof ApiRequestError ? outcome.error.httpStatus : undefined;
      if (status === 403) return { variant: 'warning', description: t.requestFailed.forbidden };
      /* ERP 연동이 꺼진 서버는 「지금 읽기」에 STATE_LOCKED(400)를 준다. */
      const error = toApiError(outcome.error);
      if (
        error.kind === 'stateLocked' ||
        (error.kind === 'http' && error.code === STATE_LOCKED_CODE)
      ) {
        return { variant: 'warning', description: t.requestFailed.disabled };
      }
      return { variant: 'error', description: t.requestFailed.other };
    }
  }
};

/**
 * 「ERP 새로고침」 — 다음 받기 주기를 기다리지 않고 그 자료를 ERP 에서 한 번 받고, 다 받으면 목록을 다시 불러온다.
 *
 * 순서는 「ERP 연동 현황·이력 > ERP 수신」의 「지금 읽기」와 같다. 누르기 전 마지막 끝난 시각을 읽어 두고 →
 * 받기를 걸고 → 요청 시각이 비고 마지막 끝난 시각이 바뀔 때까지 몇 초마다 상태를 본다. 받기를 걸지 못하거나 오래 걸려도
 * 목록은 다시 불러온다(단추 이름이 새로고침이다).
 *
 * `reloadKey` 는 그 화면 조회의 앞머리 열쇠다. 목록과 고른 줄의 상세를 함께 다시 읽는다(보이는 조회만).
 * 기다리는 동안 단추는 막고 아이콘을 돌린다.
 */
export const ErpRefreshButton = ({
  target,
  reloadKey,
}: {
  target: ErpRefreshTarget;
  reloadKey: readonly unknown[];
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /* 기다리는 사이 화면을 떠나면 더 묻지 않는다. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const interfaceCode = ERP_REFRESH_INTERFACE[target];

  const readStatus = async (): Promise<SyncTableStatus | null> => {
    const data = await runRequest<SyncTablesResult>(() =>
      client.GET('/integration/erp-sync/tables'),
    );
    /* ERP 수신 탭이 열려 있으면 같은 상태를 보도록 캐시를 맞춘다. */
    queryClient.setQueryData(syncTableKeys.all, data);
    return data.items.find((item) => item.interfaceCode === interfaceCode) ?? null;
  };

  const runAndWait = async (): Promise<Outcome> => {
    let baseline: string | null;
    try {
      const before = await readStatus();
      if (before === null) return { kind: 'lost' };
      baseline = before.lastFinishedAt;
      await runRequest(() =>
        client.POST('/integration/erp-sync/tables/{interfaceCode}:run', {
          params: { path: { interfaceCode } },
        }),
      );
    } catch (error) {
      return { kind: 'requestFailed', error };
    }

    const deadline = Date.now() + ERP_REFRESH_TIMEOUT_MS;
    let seenRequest = false;

    while (alive.current && Date.now() < deadline) {
      await sleep(SYNC_POLL_MS);
      if (!alive.current) break;

      let item: SyncTableStatus | null;
      try {
        item = await readStatus();
      } catch {
        /* 한 번 못 읽은 것은 다음 차례에 다시 본다. */
        continue;
      }

      if (item === null) return { kind: 'lost' };
      if (isRunFinished(item, baseline)) return { kind: 'finished', item };
      if (item.requestedAt !== null || item.running) seenRequest = true;
      else if (seenRequest) return { kind: 'lost' };
    }

    return { kind: 'slow' };
  };

  const refresh = async () => {
    setBusy(true);
    try {
      const outcome = await runAndWait();
      if (!alive.current) return;
      await queryClient.invalidateQueries({ queryKey: reloadKey }).catch(() => undefined);
      if (!alive.current) return;
      toast.show(toToast(target, outcome));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  return (
    <Button
      variant="text"
      size="sm"
      className="erp-refresh-button"
      leadingIcon={<Icon name="refresh" size={18} className="erp-refresh-icon" aria-hidden />}
      aria-busy={busy}
      disabled={busy}
      onClick={() => {
        void refresh();
      }}
    >
      {busy ? t.busy : t.button}
    </Button>
  );
};
