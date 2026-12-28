import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
import { useFitToViewport } from '../../patterns/po-board';
import { toApiError } from '../../patterns/request';
import { describeLoadError, LoadErrorBanner } from '../../patterns/load-error-banner';
import { formatDateTime } from '../integration-sync/message-status';
import {
  isRunFinished,
  laneNameOf,
  SYNC_RESULT,
  tableNameOf,
  toSyncStateView,
  useRequestSyncRun,
  useSyncTables,
  type SyncTableStatus,
} from './sync-tables';

const t = messages.erpInbound;

const orEmptyMark = (value: string | number | null): ReactNode =>
  value === null ? t.values.empty : value;

const StateChip = ({ item }: { item: SyncTableStatus }) => {
  const view = toSyncStateView(item);

  return (
    <Chip variant="status" size="sm" status={view.tone}>
      {view.label}
    </Chip>
  );
};

interface PendingRun {
  baseline: string | null;
  seenRequest: boolean;
}

export const ErpInboundScreen = () => {
  const disabledReasonId = useId();
  const hubTarget = useHubActionsTarget();
  const toast = useToast();
  const status = useSyncTables();
  const run = useRequestSyncRun();
  const [pending, setPending] = useState<Record<string, PendingRun>>({});
  const { splitRef } = useFitToViewport();

  const items = status.data?.items ?? [];
  const enabled = status.data?.enabled ?? false;
  useEffect(() => {
    const waits = Object.entries(pending);
    if (status.data === undefined || waits.length === 0) return;

    const next = { ...pending };
    let changed = false;

    for (const [code, wait] of waits) {
      const item = status.data.items.find((candidate) => candidate.interfaceCode === code);

      if (item === undefined) {
        delete next[code];
        changed = true;
        continue;
      }

      if (isRunFinished(item, wait.baseline)) {
        delete next[code];
        changed = true;
        toast.show(finishedToast(item));
        continue;
      }

      if (item.requestedAt !== null && !wait.seenRequest) {
        next[code] = { ...wait, seenRequest: true };
        changed = true;
        continue;
      }

      if (wait.seenRequest && item.requestedAt === null && !item.running) {
        delete next[code];
        changed = true;
      }
    }

    if (changed) setPending(next);
  }, [pending, status.data, toast]);

  const requestRun = (item: SyncTableStatus) => {
    run.reset();
    run.mutate(item.interfaceCode, {
      onSuccess: () => {
        setPending((current) => ({
          ...current,
          [item.interfaceCode]: { baseline: item.lastFinishedAt, seenRequest: false },
        }));
      },
    });
  };

  const countColumn = (
    key: 'lastReadCount' | 'lastAppliedCount' | 'lastFailedCount' | 'lastHeldCount',
    header: string,
  ): Column<SyncTableStatus> => ({
    key,
    header,
    align: 'center',
    width: '72px',
    render: (item) => orEmptyMark(item[key]),
  });
  const columns: Column<SyncTableStatus>[] = [
    {
      key: 'name',
      header: t.table.name,
      width: '112px',
      render: (item) => (
        <CutHint className="cut-hint-text" text={tableNameOf(item)}>
          {tableNameOf(item)}
        </CutHint>
      ),
    },
    {
      key: 'laneName',
      header: t.table.lane,
      align: 'center',
      width: '88px',
      render: laneNameOf,
    },
    {
      key: 'state',
      header: t.table.state,
      width: '96px',
      align: 'center',
      render: (item) => <StateChip item={item} />,
    },
    {
      key: 'lastFinishedAt',
      header: t.table.lastFinishedAt,
      align: 'center',
      width: '160px',
      render: (item) => orEmptyMark(formatDateTime(item.lastFinishedAt)),
    },
    {
      key: 'nextRunAt',
      header: t.table.nextRunAt,
      align: 'center',
      width: '180px',
      render: (item) => orEmptyMark(formatDateTime(item.nextRunAt)),
    },
    countColumn('lastReadCount', t.table.read),
    countColumn('lastAppliedCount', t.table.applied),
    countColumn('lastFailedCount', t.table.failed),
    countColumn('lastHeldCount', t.table.held),
    {
      key: 'lastErrorMessage',
      header: t.table.lastErrorMessage,
      width: '160px',
      render: (item) => {
        const message = item.lastErrorMessage ?? t.values.empty;
        return (
          <CutHint className="cut-hint-text" text={message}>
            {message}
          </CutHint>
        );
      },
    },
    {
      key: 'action',
      header: t.table.action,
      align: 'center',
      width: '120px',
      render: (item) => (
        <Button
          variant="outlined"
          size="sm"
          leadingIcon={<Icon name="refresh" size={18} aria-hidden />}
          disabled={!enabled}
          aria-describedby={enabled ? undefined : disabledReasonId}
          loading={
            item.requestedAt !== null || (run.isPending && run.variables === item.interfaceCode)
          }
          aria-label={t.actions.runNowRow(tableNameOf(item))}
          onClick={() => {
            requestRun(item);
          }}
        >
          {t.actions.runNow}
        </Button>
      ),
    },
  ];

  const listSlot = (): ReactNode => {
    if (status.isError) {
      return <LoadErrorBanner error={status.error} onRetry={() => void status.refetch()} />;
    }
    if (status.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
        <div className="erp-link-list-body">
          <ListTable
            label={t.table.label}
            storageKey="omf-mes:erp-inbound:columns:tables"
            minWidth="78rem"
            columns={columns}
            rows={items}
            getRowId={(item) => item.interfaceCode}
            empty={<EmptyState size="sm" title={t.empty} />}
          />
        </div>
      </>
    );
  };

  return (
    <>
      {hubTarget !== null && status.data !== undefined && (
        <HubActions target={hubTarget}>
          <span className="erp-link-state" data-on={enabled ? 'true' : 'false'}>
            {enabled ? t.chips.receiveOn : t.chips.receiveOff}
          </span>
        </HubActions>
      )}
      <div className="list-detail-workspace">
        <div ref={splitRef} className="po-board-split list-detail-split erp-inbound-split">
          <section className="pane list-detail-list" aria-label={t.panes.list}>
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.list}</h2>
              {status.data !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(items.length)}
                </span>
              )}
              {status.data !== undefined && !enabled && <InfoTip text={t.disabledReason} />}
            </div>
            {run.isError && (
              <AlertBanner variant="error" title={t.runErrorTitle}>
                {describeLoadError(toApiError(run.error))}
              </AlertBanner>
            )}
            {status.data !== undefined && !enabled && (
              <span id={disabledReasonId} className="visually-hidden">
                {t.disabledReason}
              </span>
            )}
            {listSlot()}
          </section>
        </div>
      </div>
    </>
  );
};

const finishedToast = (item: SyncTableStatus) => {
  if (item.lastStatusCode === SYNC_RESULT.failed) {
    return { variant: 'error' as const, description: t.finished.failed(tableNameOf(item)) };
  }

  const applied = item.lastAppliedCount ?? 0;
  const failed = item.lastFailedCount ?? 0;

  return failed > 0
    ? {
        variant: 'warning' as const,
        description: t.finished.withFailures(tableNameOf(item), applied, failed),
      }
    : {
        variant: 'success' as const,
        description: t.finished.succeeded(tableNameOf(item), applied),
      };
};
