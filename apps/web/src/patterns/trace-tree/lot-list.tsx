import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  SkeletonText,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useColumnWidths } from '../column-resize';
import { PaneListHead, type PaneCollapse } from '../po-board';
import { ApiRequestError } from '../request';
import { LIST_PAGE_SIZE } from './queries';
import { SelectableTable } from '../selectable-table';
import { SCAN_CAP, type ListEntry, type ListMode } from './lot-list-state';
import { TraceText, lotStatusTone, shortDateTime } from './cells';
import type { TraceDirection } from './types';

const t = messages.traceTree;

export interface TraceLotListProps {
  direction: TraceDirection;
  mode: ListMode;
  entries: readonly ListEntry[];
  selectedLotId: number | null;
  onSelect: (entry: ListEntry) => void;
  status: 'loading' | 'error' | 'ready';
  error?: ReactNode;
  condition?: {
    partnerLabel: string;
    from: string;
    to: string;
    total: number;
    hasMore: boolean;
    loadingMore: boolean;
    onMore: () => void;
  };
  statusName: (code: string) => string;
  collapse: PaneCollapse;
  actions?: ReactNode;
}

export const TraceLotList = ({
  direction,
  mode,
  entries,
  selectedLotId,
  onSelect,
  status,
  error,
  condition,
  statusName,
  collapse,
  actions,
}: TraceLotListProps) => {
  const words = direction === 'FORWARD' ? t.material : t.product;
  const sourceOf = (entry: ListEntry): string | null =>
    entry.source === null || entry.source.label === entry.row.lot.lotNo ? null : entry.source.label;
  const hasSource = mode === 'SCAN' && entries.some((entry) => sourceOf(entry) !== null);
  const columns: Column<ListEntry>[] = [
    {
      key: 'lotNo',
      header: t.list.columns.lotNo,
      width: direction === 'BACKWARD' ? '270px' : '300px',
      render: (entry) => <TraceText text={entry.row.lot.lotNo} mono />,
    },
    ...(hasSource
      ? [
          {
            key: 'source',
            header: t.list.columns.source,
            width: '130px',
            render: (entry: ListEntry) => {
              const source = sourceOf(entry);
              return source === null || entry.source === null ? null : (
                <span title={t.matchedBy[entry.source.matchedBy]}>
                  <TraceText text={source} mono />
                </span>
              );
            },
          },
        ]
      : []),
    {
      key: 'itemCode',
      header: t.list.columns.itemCode,
      width: '160px',
      render: (entry) => <TraceText text={entry.row.item.code} />,
    },
    {
      key: 'itemName',
      header: t.list.columns.itemName,
      width: '260px',
      render: (entry) => <TraceText text={entry.row.item.name} />,
    },
    {
      key: 'partner',
      header: words.partner,
      width: '200px',
      render: (entry) => <TraceText text={entry.row.partner?.name ?? ''} />,
    },
    {
      key: 'date',
      align: 'center',
      header: mode === 'CONDITION' ? words.conditionDate : words.recentDate,
      width: direction === 'BACKWARD' ? '152px' : '112px',
      render: (entry) => {
        const kind = entry.row.sortDateKind;
        if (entry.row.sortDate === null) {
          return <span className="trace-tree-date-none">{words.noDate}</span>;
        }
        return (
          <span className="trace-tree-date">
            {direction === 'BACKWARD' && kind !== null && (
              <span className="trace-tree-date-kind" data-kind={kind}>
                {t.list.sortKinds[kind]}
              </span>
            )}
            {shortDateTime(entry.row.sortDate, kind === 'INBOUND')}
          </span>
        );
      },
    },
    {
      key: 'status',
      align: 'center',
      header: t.list.columns.status,
      width: '96px',
      render: (entry) => (
        <Chip variant="status" size="sm" status={lotStatusTone(entry.row.lot.statusCode)}>
          {statusName(entry.row.lot.statusCode)}
        </Chip>
      ),
    },
  ];
  const resizable = useColumnWidths(`omf-mes:trace-tree:list:${direction}:${mode}:v3`, columns, {
    fitContent: true,
  });

  const title =
    mode === 'SCAN'
      ? t.list.scanTitle
      : mode === 'CONDITION' && condition !== undefined
        ? t.list.conditionTitle(condition.partnerLabel, condition.from, condition.to)
        : t.list.recentTitle;
  const count =
    mode === 'SCAN'
      ? t.list.scanCount(entries.length, SCAN_CAP)
      : mode === 'CONDITION' && condition !== undefined && condition.total > entries.length
        ? t.list.ofTotal(entries.length, condition.total)
        : t.list.count(entries.length);

  return (
    <>
      <PaneListHead
        title=""
        collapse={collapse}
        className="trace-tree-list-head"
        {...(actions === undefined ? {} : { action: actions })}
      >
        <h2 className="pane-title trace-tree-list-title" title={title}>
          {title}
        </h2>
        {status === 'ready' && (
          <Chip variant="status" size="sm" status="idle">
            {count}
          </Chip>
        )}
      </PaneListHead>
      {status === 'loading' ? (
        <div role="status" aria-label={t.list.loading}>
          <SkeletonText lines={5} />
        </div>
      ) : status === 'error' ? (
        error
      ) : (
        <>
          <div className="trace-tree-list-rows inspection-queue-table" style={resizable.style}>
            <SelectableTable
              className="trace-tree-list-table"
              caption={<span className="visually-hidden">{t.list.caption}</span>}
              columns={resizable.columns}
              rows={[...entries]}
              getRowId={(entry) => String(entry.row.lot.lotId)}
              activeId={selectedLotId === null ? null : String(selectedLotId)}
              rowLabel={(entry) => t.list.openRow(entry.row.lot.lotNo)}
              onActivate={onSelect}
              empty={
                <EmptyState
                  size="sm"
                  icon={<Icon name="search_off" size={24} />}
                  title={mode === 'CONDITION' ? t.list.emptyCondition : t.list.emptyRecent}
                  description={mode === 'CONDITION' ? words.conditionEmptyHint : undefined}
                />
              }
            />
          </div>
          {mode === 'CONDITION' && condition?.hasMore === true && (
            <div className="trace-tree-list-more">
              <Button
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="expand_more" size={18} />}
                loading={condition.loadingMore}
                disabled={condition.loadingMore}
                onClick={condition.onMore}
              >
                {t.list.more(
                  Math.min(LIST_PAGE_SIZE, condition.total - entries.length),
                  condition.total - entries.length,
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
};

export const TraceListFailure = ({
  error,
  direction,
  onRetry,
}: {
  error: unknown;
  direction: TraceDirection;
  onRetry: () => void;
}) =>
  error instanceof ApiRequestError && error.httpStatus === 403 ? (
    <AlertBanner variant="warning" title={t.detail.forbiddenTitle}>
      {(direction === 'FORWARD' ? t.material : t.product).forbidden}
    </AlertBanner>
  ) : (
    <AlertBanner
      variant="error"
      title={t.list.loadFailed}
      action={
        <Button size="sm" variant="outlined" onClick={onRetry}>
          {messages.common.retry}
        </Button>
      }
    >
      {t.list.loadFailedDescription}
    </AlertBanner>
  );
