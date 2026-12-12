import { Button, EmptyState, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { ListEmpty } from '../../patterns/list-empty';
import { PageNav, type PageSize } from '../../patterns/page-nav';
import { NotificationFilterBar } from './filter-bar';
import {
  DEFAULT_FILTERS,
  readFilters,
  readPage,
  readSize,
  toFilterQuery,
  toSearchParams,
  type NotificationFilters,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { useHandoverEventEntries } from './handover-lookups';
import { describeEvent, useNotificationEventOptions, withCurrentEvent } from './lookups';
import { NotificationRow } from './notification-row';
import { toPageView } from './pagination';
import { readPeriod, resolvePeriod, type NotificationPeriod } from './period';
import { useMarkAllRead, useMarkRead, useNotificationList, useUnreadCount } from './queries';
import { EMPTY_READ_STATE, isRead, withRead, type ReadState } from './read-state';
import type { NotificationView, SelectItem } from './types';
import { WriteErrorBanner, writeFailureTitle } from './write-error-banner';

const t = messages.notificationCenter;

const EMPTY_ROWS: NotificationView[] = [];

const EMPTY_PAGE = { page: 1, size: 0, total: 0 };

export const describeMarkAllReadReason = (
  isSubmitting: boolean,
  unreadCount: number | undefined,
): string | undefined => {
  if (isSubmitting) return t.actionReasons.markingAllRead;
  if (unreadCount === undefined || unreadCount <= 0) return t.actionReasons.nothingUnread;

  return undefined;
};

export const NotificationCenterScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const period = useMemo<NotificationPeriod>(() => readPeriod(searchParams), [searchParams]);
  const filters = useMemo<NotificationFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);

  const periodState = resolvePeriod(period, new Date());

  const listQuery =
    periodState.kind === 'ready'
      ? {
          ...periodState.query,
          ...toFilterQuery(filters),
          ...(page > 1 ? { page } : {}),
          ...(size === null ? {} : { size }),
        }
      : null;

  const list = useNotificationList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const sortedRows = useMemo(() => {
    const sign = order === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => sign * a.occurredAt.localeCompare(b.occurredAt));
  }, [rows, order]);
  const pageMeta = list.data?.page ?? EMPTY_PAGE;
  const pageView = toPageView(pageMeta);

  const events = useNotificationEventOptions();
  const handoverEntries = useHandoverEventEntries();
  const allEntries =
    handoverEntries.length === 0 ? events.entries : [...events.entries, ...handoverEntries];

  const [readState, setReadState] = useState<ReadState>(EMPTY_READ_STATE);

  const listKey = JSON.stringify(listQuery);

  const unreadCount = useUnreadCount();

  const markRead = useMarkRead({
    onSuccess: (notificationId) => {
      setReadState((current) => withRead(current, notificationId));
    },
  });

  const toast = useToast();
  const markAllReasonId = useId();

  const markAllRead = useMarkAllRead({
    onSuccess: (readCount) => {
      toast.show({ variant: 'success', description: t.toast.allRead(readCount) });
    },
  });

  const { resetIfIdle: resetMarkRead } = markRead;
  const { resetIfIdle: resetMarkAllRead } = markAllRead;

  useEffect(() => {
    setReadState(EMPTY_READ_STATE);
    resetMarkRead();
    resetMarkAllRead();
  }, [listKey, resetMarkRead, resetMarkAllRead]);

  const applyQuery = (
    nextPeriod: NotificationPeriod,
    nextFilters: NotificationFilters,
    nextPage = 1,
    nextSize: PageSize | null = size,
  ): void => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextPage, nextSize));
  };

  const markAllReadReason = describeMarkAllReadReason(markAllRead.isSubmitting, unreadCount.data);

  const isFilterChanged =
    period.from !== '' ||
    period.to !== '' ||
    filters.unreadOnly !== DEFAULT_FILTERS.unreadOnly ||
    filters.eventCode !== DEFAULT_FILTERS.eventCode;

  const reload = (): void => {
    if (listQuery !== null) void list.refetch();
    void unreadCount.refetch();
  };

  const eventOptions: SelectItem[] =
    handoverEntries.length === 0
      ? [
          { value: '', label: t.filters.all },
          ...withCurrentEvent(events.entries, filters.eventCode).map((entry) => ({
            value: entry.value,
            label: entry.label,
          })),
        ]
      : [
          { value: '', label: t.filters.all },
          ...(filters.eventCode === '' ||
          allEntries.some((entry) => entry.value === filters.eventCode)
            ? []
            : [{ value: filters.eventCode, label: filters.eventCode }]),
          ...(events.entries.length === 0
            ? []
            : [{ label: t.filters.eventGroup, options: [...events.entries] }]),
          { label: t.filters.handoverGroup, options: [...handoverEntries] },
        ];

  const listPane = (): ReactNode => {
    if (periodState.kind === 'blocked') {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.blockedTitle}
          description={periodState.reason}
        />
      );
    }

    if (list.isPending) {
      return (
        <div role="status" aria-label={t.loading.list}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                applyQuery(period, filters);
              }}
            >
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (rows.length === 0) {
      return <ListEmpty live title={t.empty.noneTitle} description={t.empty.noneDescription} />;
    }

    return (
      <ul className="notification-list">
        {sortedRows.map((view) => (
          <li key={view.notificationId}>
            <NotificationRow
              view={view}
              title={describeEvent(view.eventCode, allEntries)}
              isRead={isRead(view, readState)}
              isPending={markRead.pendingIds.has(view.notificationId) || markAllRead.isSubmitting}
              onRead={markRead.markRead}
            />
          </li>
        ))}
      </ul>
    );
  };

  return (
    <>
      <section
        className="pane po-board-filter list-detail-filter"
        aria-label={messages.common.paneList.filter}
      >
        <NotificationFilterBar
          period={period}
          filters={filters}
          eventOptions={eventOptions}
          onChangePeriod={(nextPeriod) => {
            applyQuery(nextPeriod, filters);
          }}
          onChangeFilters={(nextFilters) => {
            applyQuery(period, nextFilters);
          }}
        >
          <div className="filter-actions dashboard-filter-actions">
            <Button onClick={reload}>{messages.common.search}</Button>
            {isFilterChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  applyQuery({ from: '', to: '' }, DEFAULT_FILTERS);
                }}
              >
                {messages.common.reset}
              </Button>
            )}
          </div>
        </NotificationFilterBar>
      </section>

      {markRead.failure !== null && (
        <WriteErrorBanner
          error={markRead.failure.error}
          title={writeFailureTitle(markRead.failure.kind, 'read')}
        />
      )}
      {markAllRead.failure !== null && (
        <WriteErrorBanner
          error={markAllRead.failure.error}
          title={writeFailureTitle(markAllRead.failure.kind, 'allRead')}
        />
      )}

      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}

      <section className="pane notification-center-pane" aria-labelledby="notification-list-title">
        <div className="notification-list-head">
          <h2 id="notification-list-title" className="pane-title">
            {t.panes.list}
          </h2>
          <div className="notification-list-head-actions">
            <Button
              variant="outlined"
              size="sm"
              className="notification-sort-button"
              leadingIcon={<Icon name="done_all" size={16} />}
              disabled={markAllReadReason !== undefined}
              loading={markAllRead.isSubmitting}
              aria-describedby={markAllReadReason === undefined ? undefined : markAllReasonId}
              onClick={markAllRead.markAllRead}
            >
              {t.actions.markAllRead}
            </Button>
            {markAllReadReason !== undefined && (
              <span id={markAllReasonId} className="visually-hidden">
                {markAllReadReason}
              </span>
            )}

            <Button
              variant="outlined"
              size="sm"
              aria-label={`${t.sort.label}: ${order === 'desc' ? t.sort.newest : t.sort.oldest}`}
              className="notification-sort-button"
              leadingIcon={<Icon name="swap_vert" size={16} />}
              onClick={() => {
                setOrder((current) => (current === 'desc' ? 'asc' : 'desc'));
              }}
            >
              {order === 'desc' ? t.sort.newest : t.sort.oldest}
            </Button>
          </div>
        </div>
        {!list.isError && (
          <>
            {listPane()}
            {listQuery !== null &&
              !list.isPending &&
              !pageView.isBeyondLast &&
              pageMeta.total > 0 && (
                <PageNav
                  buttonSize="md"
                  meta={pageMeta}
                  onChangePage={(nextPage) => {
                    applyQuery(period, filters, nextPage);
                  }}
                  onChangeSize={(nextSize) => {
                    applyQuery(period, filters, 1, nextSize);
                  }}
                />
              )}
          </>
        )}
      </section>
    </>
  );
};
