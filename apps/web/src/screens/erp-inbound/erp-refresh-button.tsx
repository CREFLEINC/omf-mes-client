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

export const ERP_REFRESH_INTERFACE = {
  purchaseOrder: 'IF-ERP-PO-RECV',
  productionOrder: 'IF-ERP-PRODORD-RECV',
  salesOrder: 'IF-ERP-SO-RECV',
} as const;

export type ErpRefreshTarget = keyof typeof ERP_REFRESH_INTERFACE;

export const ERP_REFRESH_TIMEOUT_MS = 60_000;

export const ERP_REFRESH_NOTICE_MS = 10_000;

type Outcome =
  | { kind: 'finished'; item: SyncTableStatus }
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

    const startedAt = Date.now();
    const deadline = startedAt + ERP_REFRESH_TIMEOUT_MS;
    let seenRequest = false;
    let noticed = false;

    while (alive.current && Date.now() < deadline) {
      await sleep(SYNC_POLL_MS);
      if (!alive.current) break;
      if (!noticed && Date.now() - startedAt >= ERP_REFRESH_NOTICE_MS) {
        noticed = true;
        toast.show({ variant: 'info', description: t.done.running(t.targets[target]) });
      }

      let item: SyncTableStatus | null;
      try {
        item = await readStatus();
      } catch {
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
