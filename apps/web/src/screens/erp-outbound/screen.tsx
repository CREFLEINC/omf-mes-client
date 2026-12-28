import {
  Button,
  Chip,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useClientPage } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { Segmented } from '../../patterns/segmented/segmented';
import { Select } from '../../patterns/select';
import { PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { documentNoOf } from '../integration-sync/message-labels';
import {
  SEND_CONTENT_PAGE_MAX,
  SEND_CONTENT_PAGE_SIZES,
  isDayBundle,
  sendContentKindOf,
  sendsByDayBundle,
  waitsForDayBundle,
  sendStateText,
  type MessageRowWithContent,
  type SendContentKind,
} from '../integration-sync/send-content';
import { SendContentSection } from '../integration-sync/send-content-section';
import { formatDateTime } from '../integration-sync/message-status';
import { toPageView } from '../integration-sync/pagination';
import { toPeriodQuery, type PeriodInput } from '../integration-sync/period';
import { ERP_LINK_ORIENTATION_KEY } from '../integration-sync/erp-link-layout';
import { CreatedFilter } from './created-filter';
import { formatDate, readCreatedPeriod } from './created-period';
import {
  MESSAGE_STATUS,
  UNSENT_RETURNS_CODE,
  UNSENT_RETURNS_ITEM,
  type CountedStatus,
  type OutboundItem,
} from './outbound-items';
import {
  PENDING_PAGE_SIZE,
  useOutboundCounts,
  useOutboundItems,
  usePendingMessages,
  type OutboundCounts,
} from './queries';
import { ErpSendState } from './send-chips';
import { UnsentReturns } from './unsent-returns';
import './layout.css';

const t = messages.erpOutbound;
const ts = messages.integrationSync;
const tc = messages.integrationSync.sendContent;

const PENDING_FROM = '2000-01-01';

const readPage = (raw: string | null): number => {
  const value = Number(raw);

  return Number.isInteger(value) && value > 1 ? value : 1;
};

const readSize = (raw: string | null): PageSize | null =>
  PAGE_SIZES.find((option) => String(option) === raw) ?? null;

const countText = (count: number | undefined, hasInterface: boolean): string => {
  if (!hasInterface || count === undefined) return t.values.empty;

  return t.counts(count);
};

interface ItemTableProps {
  items: readonly OutboundItem[];
  counts: OutboundCounts;
  selectedCode: string | null;
  onSelect: (code: string) => void;
  onUnselect: () => void;
}

interface OutboundFilters {
  state: '' | 'pending' | 'failed' | 'off';
  q: string;
}
const EMPTY_FILTERS: OutboundFilters = { state: '', q: '' };

const matchesFilters = (item: OutboundItem, filters: OutboundFilters): boolean => {
  const linked = item.interfaceCode !== null;
  const stateOk =
    filters.state === ''
      ? true
      : filters.state === 'pending'
        ? linked && item.pendingCount > 0
        : filters.state === 'failed'
          ? linked && item.failedCount > 0
          : !item.enabled && item.outboundItemCode !== UNSENT_RETURNS_CODE;

  return stateOk && item.outboundItemName.toLowerCase().includes(filters.q.trim().toLowerCase());
};

const ItemTable = ({ items, counts, selectedCode, onSelect, onUnselect }: ItemTableProps) => {
  const columns: Column<OutboundItem>[] = [
    {
      key: 'outboundItemName',
      header: t.table.item,
      width: '96px',
      render: (item) => (
        <CutHint className="cut-hint-text" text={item.outboundItemName}>
          {item.outboundItemName}
        </CutHint>
      ),
    },
    {
      key: 'sendTiming',
      header: t.table.sendTiming,
      align: 'center',
      render: (item) => {
        const note = item.sendTimingNote ?? t.values.empty;
        return (
          <CutHint className="cut-hint-text" text={note}>
            {note}
          </CutHint>
        );
      },
    },
    {
      key: 'enabled',
      header: t.table.send,
      width: '80px',
      align: 'center',
      render: (item) => (
        <Chip variant="status" size="sm" status={item.enabled ? 'success' : 'idle'}>
          {item.outboundItemCode === UNSENT_RETURNS_CODE
            ? t.unsent.send
            : item.locked
              ? t.send.required
              : item.enabled
                ? t.send.on
                : t.send.off}
        </Chip>
      ),
    },
    {
      key: 'pending',
      header: t.table.pending,
      width: '80px',
      align: 'center',
      render: (item) =>
        countText(
          item.interfaceCode === null
            ? undefined
            : counts.of(item.interfaceCode, MESSAGE_STATUS.pending),
          item.interfaceCode !== null,
        ),
    },
    {
      key: 'failed',
      header: t.table.failed,
      width: '80px',
      align: 'center',
      render: (item) =>
        countText(
          item.interfaceCode === null
            ? undefined
            : counts.of(item.interfaceCode, MESSAGE_STATUS.failed),
          item.interfaceCode !== null,
        ),
    },
  ];
  return (
    <ListTable
      label={t.panes.items}
      storageKey="omf-mes:erp-outbound:columns:items"
      minWidth="22rem"
      columns={columns}
      rows={[...items]}
      getRowId={(item) => item.outboundItemCode}
      empty={<EmptyState size="sm" live title={t.empty.noMatch} />}
      pick={{
        columnKey: 'outboundItemName',
        label: (item) => t.pickRow(item.outboundItemName),
        currentId: selectedCode,
        onPick: (item) => {
          onSelect(item.outboundItemCode);
        },
        onUnpick: onUnselect,
      }}
    />
  );
};

type ContentColumn = Column<MessageRowWithContent>;

const contentText = (
  row: MessageRowWithContent,
  read: (content: NonNullable<MessageRowWithContent['sendContent']>) => string | null,
): string => {
  const content = row.sendContent;
  const text = content === null || content === undefined ? null : read(content);
  return text === null || text === '' ? t.values.empty : text;
};

const cutCell = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const CONTENT_COLUMNS: ContentColumn[] = [
  {
    key: 'sendState',
    header: tc.state,
    width: '120px',
    align: 'center',
    render: (row) => cutCell(contentText(row, sendStateText)),
  },
  {
    key: 'erpOrderNo',
    header: tc.fields.erpOrderNo,
    width: '148px',
    align: 'center',
    render: (row) => cutCell(contentText(row, (content) => content.erpOrderNo)),
  },
];

const SEND_DATE_COLUMN: ContentColumn = {
  key: 'sendDate',
  header: ts.table.sendDate,
  align: 'center',
  width: '104px',
  render: (row) => row.sendDate ?? t.values.empty,
};

interface PendingTableProps {
  rows: MessageRowWithContent[];
  failedView: boolean;
  kind: SendContentKind | null;
  dayBundled: boolean;
  pickedId: string | null;
  onPick: (id: string | null) => void;
}

const PendingTable = ({
  rows,
  failedView,
  kind,
  dayBundled,
  pickedId,
  onPick,
}: PendingTableProps) => {
  const columns: ContentColumn[] = [
    {
      key: 'messageKey',
      header: t.table.messageKey,
      width: '184px',
      align: 'center',
      render: (row) => cutCell(documentNoOf(row)),
    },
    ...(kind === null ? [] : CONTENT_COLUMNS),
    {
      key: 'createdAt',
      header: t.table.createdAt,
      align: 'center',
      width: '156px',
      render: (row) => formatDateTime(row.createdAt) ?? t.values.empty,
    },
    {
      key: 'availableAt',
      header: t.table.availableAt,
      align: 'center',
      width: '156px',
      render: (row) =>
        (row.heldPlantCodes ?? []).length > 0
          ? t.plants.heldRow((row.heldPlantCodes ?? []).join(', '))
          : waitsForDayBundle(row)
            ? t.table.dayBundleWaiting
            : (formatDateTime(row.availableAt) ?? t.values.empty),
    },
    ...(dayBundled ? [SEND_DATE_COLUMN] : []),
    {
      key: 'retryCount',
      header: t.table.retryCount,
      width: '128px',
      align: 'center',
      render: (row) => t.times(row.retryCount),
    },
    {
      key: 'lastErrorMessage',
      header: t.table.lastErrorMessage,
      render: (row) => cutCell(row.lastErrorMessage ?? t.values.empty),
    },
  ];

  return (
    <ListTable
      label={failedView ? t.panes.failed : t.panes.pending}
      storageKey={
        kind === null
          ? 'omf-mes:erp-outbound:columns:pending'
          : 'omf-mes:erp-outbound:columns:pending:send-content'
      }
      minWidth={kind === null ? '44rem' : '61rem'}
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.integrationMessageId)}
      empty={
        <EmptyState size="sm" live title={failedView ? t.empty.noFailed : t.empty.noPending} />
      }
      pick={{
        columnKey: 'messageKey',
        label: (row) => t.pickRow(documentNoOf(row)),
        currentId: pickedId,
        onPick: (row) => {
          onPick(String(row.integrationMessageId));
        },
        onUnpick: () => {
          onPick(null);
        },
      }}
    />
  );
};

export const ErpOutboundScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const items = useOutboundItems();
  const counts = useOutboundCounts();
  const itemRows = items.data === undefined ? [] : [...items.data, UNSENT_RETURNS_ITEM];
  const [draft, setDraft] = useState<OutboundFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<OutboundFilters>(EMPTY_FILTERS);
  const searchRef = useFitPlaceholderWidth(t.filters.searchPlaceholder);
  const fieldId = useId();
  const shownItems = itemRows.filter((item) => matchesFilters(item, applied));
  const itemPage = useClientPage(shownItems);
  const requestedCode = searchParams.get('item');
  const selected =
    requestedCode === ''
      ? null
      : (itemRows.find((item) => item.outboundItemCode === requestedCode) ?? shownItems[0] ?? null);
  const page = readPage(searchParams.get('page'));
  const size = readSize(searchParams.get('size'));
  const created = readCreatedPeriod(searchParams);
  const today = new Date();
  const pendingPeriod = toPeriodQuery(
    created ?? { from: PENDING_FROM, to: formatDate(today) },
    -today.getTimezoneOffset(),
  );

  const statusParam = searchParams.get('status');
  const failedView =
    statusParam === 'failed' || (statusParam === null && applied.state === 'failed');
  const listStatus = failedView ? MESSAGE_STATUS.failed : MESSAGE_STATUS.pending;
  const contentKind = sendContentKindOf(selected?.interfaceCode);
  const listSize =
    contentKind === null
      ? (size ?? PENDING_PAGE_SIZE)
      : Math.min(size ?? SEND_CONTENT_PAGE_MAX, SEND_CONTENT_PAGE_MAX);
  const pending = usePendingMessages(
    selected?.interfaceCode ?? null,
    page,
    pendingPeriod,
    listSize,
    listStatus,
    contentKind !== null,
  );
  const pendingRows: MessageRowWithContent[] = pending.data?.items ?? [];
  const listScope = `${selected?.outboundItemCode ?? ''}:${listStatus}:${String(page)}`;
  const [picked, setPicked] = useState<{ scope: string; id: string } | null>(null);
  const pickedId = picked?.scope === listScope ? picked.id : null;
  const pickedRow =
    pickedId === null
      ? undefined
      : pendingRows.find((row) => String(row.integrationMessageId) === pickedId);
  const pickedKind =
    contentKind ??
    (pickedRow !== undefined && isDayBundle(pickedRow)
      ? sendContentKindOf(pickedRow.interfaceCode, pickedRow.targetTypeCode)
      : null);
  const pageView = toPageView(
    pending.data?.page ?? { page, size: 0, total: 0 },
    pendingRows.length,
  );

  const select = (code: string): void => {
    const next = new URLSearchParams({ item: code });
    if (created !== null) {
      next.set('from', created.from);
      next.set('to', created.to);
    }
    if (size !== null) next.set('size', String(size));
    setSearchParams(next);
  };
  const applyCreated = (period: PeriodInput | null): void => {
    const next = new URLSearchParams(searchParams);
    if (selected !== null) next.set('item', selected.outboundItemCode);
    next.delete('page');
    if (period === null) {
      next.delete('from');
      next.delete('to');
    } else {
      next.set('from', period.from);
      next.set('to', period.to);
    }
    setSearchParams(next);
  };
  const changeListStatus = (status: CountedStatus): void => {
    const next = new URLSearchParams(searchParams);
    if (selected !== null) next.set('item', selected.outboundItemCode);
    next.delete('page');
    next.set('status', status === MESSAGE_STATUS.failed ? 'failed' : 'pending');
    setSearchParams(next);
  };
  const unselect = (): void => {
    const next = new URLSearchParams(searchParams);
    next.set('item', '');
    next.delete('page');
    setSearchParams(next);
  };
  const changePage = (nextPage: number): void => {
    const next = new URLSearchParams(searchParams);
    if (selected !== null) next.set('item', selected.outboundItemCode);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    setSearchParams(next);
  };
  const changeSize = (nextSize: PageSize): void => {
    const next = new URLSearchParams(searchParams);
    if (selected !== null) next.set('item', selected.outboundItemCode);
    next.delete('page');
    next.set('size', String(nextSize));
    setSearchParams(next);
  };
  const pendingNav =
    pending.data === undefined ? null : (
      <PageNav
        meta={pending.data.page}
        buttonSize="md"
        onChangePage={changePage}
        onChangeSize={changeSize}
        {...(contentKind === null ? {} : { sizes: SEND_CONTENT_PAGE_SIZES })}
      />
    );

  const pendingSlot = () => {
    if (selected === null) return null;
    if (selected.interfaceCode === null) {
      return <EmptyState size="sm" title={t.empty.noInterface} />;
    }
    if (pending.isError) {
      return <LoadErrorBanner error={pending.error} onRetry={() => void pending.refetch()} />;
    }
    if (pending.isPending) {
      return (
        <div role="status" aria-label={failedView ? t.loading.failed : t.loading.pending}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    if (pageView.isBeyondLast) {
      return (
        <>
          <EmptyState
            size="sm"
            live
            title={failedView ? t.empty.beyondLastFailed : t.empty.beyondLast}
            action={
              <Button
                variant="outlined"
                onClick={() => {
                  changePage(1);
                }}
              >
                {ts.actions.goFirstPage}
              </Button>
            }
          />
          {pendingNav}
        </>
      );
    }
    return (
      <>
        <PendingTable
          rows={pendingRows}
          failedView={failedView}
          kind={contentKind}
          dayBundled={sendsByDayBundle(selected.interfaceCode)}
          pickedId={pickedId}
          onPick={(id) => {
            setPicked(id === null ? null : { scope: listScope, id });
          }}
        />
        {pendingNav}
        {pickedKind !== null && pickedRow !== undefined && (
          <SendContentSection
            key={pickedRow.integrationMessageId}
            integrationMessageId={pickedRow.integrationMessageId}
            kind={pickedKind}
            dayBundle={isDayBundle(pickedRow)}
            revealWhenLoaded
          />
        )}
      </>
    );
  };

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:erp-outbound"
      orientationKey={ERP_LINK_ORIENTATION_KEY}
      toolbar={<ErpSendState />}
      filter={{
        label: t.filters.label,
        content: (
          <div className="filter-bar erp-link-filter">
            <div className="field-cell">
              <label className="field-label" htmlFor={`${fieldId}-state`}>
                {t.filters.state}
              </label>
              <Select
                id={`${fieldId}-state`}
                value={draft.state}
                options={[
                  { value: '', label: t.filters.all },
                  { value: 'pending', label: t.table.pending },
                  { value: 'failed', label: t.table.failed },
                  { value: 'off', label: t.filters.sendOff },
                ]}
                onChange={(value) => {
                  setDraft((prev) => ({ ...prev, state: value as OutboundFilters['state'] }));
                }}
              />
            </div>
            <SearchInput
              containerClassName={`erp-link-search-input ${FIT_PLACEHOLDER_CLASS}`}
              label={t.filters.search}
              value={draft.q}
              placeholder={t.filters.searchPlaceholder}
              ref={searchRef}
              onChange={(event) => {
                setDraft((prev) => ({ ...prev, q: event.target.value }));
              }}
              onSearch={(value) => {
                setApplied({ ...draft, q: value });
              }}
              clearLabel={messages.common.clear}
            />
            <div className="filter-actions field-cell-unlabeled">
              <Button
                onClick={() => {
                  setApplied(draft);
                }}
              >
                {messages.common.search}
              </Button>
              {hasChangedFilters(EMPTY_FILTERS, draft, applied) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraft(EMPTY_FILTERS);
                    setApplied(EMPTY_FILTERS);
                  }}
                >
                  {messages.common.reset}
                </Button>
              )}
            </div>
          </div>
        ),
      }}
      list={{
        label: t.panes.items,
        title: t.panes.list,
        count: items.data === undefined ? undefined : shownItems.length,
        content: items.isError ? (
          <LoadErrorBanner error={items.error} onRetry={() => void items.refetch()} />
        ) : items.isPending ? (
          <div role="status" aria-label={t.loading.items}>
            <SkeletonText lines={5} />
          </div>
        ) : (
          <>
            <div className="erp-link-list-body">
              <ItemTable
                items={itemPage.rows}
                counts={counts}
                selectedCode={selected?.outboundItemCode ?? null}
                onSelect={select}
                onUnselect={unselect}
              />
            </div>
            <PageNav {...itemPage.nav} buttonSize="md" />
          </>
        ),
      }}
      detail={{
        label: t.panes.pending,
        content:
          selected === null ? (
            <EmptyState
              size="sm"
              className="users-roles-pick-empty"
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="upload" size={20} />
                </span>
              }
              title={t.empty.pickItem}
              description={t.empty.pickItemDescription}
            />
          ) : selected.outboundItemCode === UNSENT_RETURNS_CODE ? (
            <UnsentReturns size={size ?? PENDING_PAGE_SIZE} />
          ) : (
            <div className="integration-sync-detail erp-outbound-detail">
              <div className="pane-heading-row erp-outbound-detail-head">
                <h2 className="pane-title">{t.panes.detail}</h2>
                {selected.locked && (
                  <p className="iqc-inspection-action-note" data-tone="info" role="note">
                    <Icon name="info" size={16} aria-hidden />
                    {t.lockedNote}
                  </p>
                )}
              </div>
              <DetailHead
                label={t.panes.detail}
                className="erp-detail-grid"
                cells={[
                  { key: 'item', label: t.table.item, value: selected.outboundItemName },
                  {
                    key: 'send',
                    label: t.table.send,
                    value: (
                      <Chip
                        variant="status"
                        size="sm"
                        status={selected.enabled ? 'success' : 'idle'}
                      >
                        {selected.locked
                          ? t.send.required
                          : selected.enabled
                            ? t.send.on
                            : t.send.off}
                      </Chip>
                    ),
                  },
                  {
                    key: 'sendTiming',
                    label: t.table.sendTiming,
                    value: selected.sendTimingNote ?? t.values.empty,
                  },
                  {
                    key: 'pending',
                    label: t.table.pending,
                    value: countText(
                      selected.interfaceCode === null
                        ? undefined
                        : counts.of(selected.interfaceCode, MESSAGE_STATUS.pending),
                      selected.interfaceCode !== null,
                    ),
                  },
                  {
                    key: 'failed',
                    label: t.table.failed,
                    value: countText(
                      selected.interfaceCode === null
                        ? undefined
                        : counts.of(selected.interfaceCode, MESSAGE_STATUS.failed),
                      selected.interfaceCode !== null,
                    ),
                  },
                ]}
              />
              {selected.interfaceCode !== null ? (
                <CreatedFilter
                  title={failedView ? t.panes.failed : t.panes.pending}
                  switcher={
                    <Segmented
                      label={t.panes.listStatus}
                      value={listStatus}
                      options={[
                        {
                          value: MESSAGE_STATUS.pending,
                          label: t.chips.pending(
                            counts.of(selected.interfaceCode, MESSAGE_STATUS.pending) ?? 0,
                          ),
                        },
                        {
                          value: MESSAGE_STATUS.failed,
                          label: t.chips.failed(
                            counts.of(selected.interfaceCode, MESSAGE_STATUS.failed) ?? 0,
                          ),
                        },
                      ]}
                      onChange={changeListStatus}
                    />
                  }
                  applied={created}
                  today={today}
                  onApply={applyCreated}
                />
              ) : (
                <h3 className="pane-title erp-outbound-pending-title">{t.panes.pending}</h3>
              )}
              {pendingSlot()}
            </div>
          ),
      }}
    />
  );
};
