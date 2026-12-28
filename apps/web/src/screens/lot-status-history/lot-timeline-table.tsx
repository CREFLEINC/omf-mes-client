import { Chip, type ChipStatus, type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import type { FilterOption } from './lot-filter-bar';
import {
  codeName,
  useLotHoldReasonOptions,
  useLotHoldReleaseReasonOptions,
  type LotCodeOption,
} from './options';
import type { LotTimelineEntry } from './timeline';
import type { LotHoldEventView } from './types';
import { useUomCodeOf, withUom } from './uoms';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { LOT_PAGE_SIZES, type LotPageSize } from './filters';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.lotStatusHistory;

const formatDateTime = (value: string): string => formatPlantDateTime(value) ?? value;

const OneLine = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);
const formatQty = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

const heldOf = (entry: LotTimelineEntry): LotHoldEventView | undefined =>
  entry.kind === 'status'
    ? entry.holds.find((hold) => hold.eventTypeCode === 'HELD')
    : entry.event.eventTypeCode === 'HELD'
      ? entry.event
      : undefined;

const HOLD_RELEASE_TRANSITIONS: readonly string[] = ['C7', 'C8'];

const releaseReasonOf = (entry: LotTimelineEntry): string | null => {
  if (entry.kind === 'hold') return entry.event.releaseReasonCode;
  if (!HOLD_RELEASE_TRANSITIONS.includes(entry.event.transitionCode)) return null;
  return entry.holds.find((hold) => hold.releaseReasonCode !== null)?.releaseReasonCode ?? null;
};

const eventLabel = (entry: LotTimelineEntry): string => {
  if (entry.kind === 'status') return t.history.events.statusChanged;
  return entry.event.eventTypeCode === 'HELD' ? t.history.events.held : t.history.events.released;
};

const statusLabel = (options: readonly FilterOption[], code: string): string =>
  options.find((option) => option.value === code)?.label ?? t.values.unlisted(code);

const reasonText = (
  entry: LotTimelineEntry,
  reasons: readonly LotCodeOption[] | undefined,
  releaseReasons: readonly LotCodeOption[] | undefined,
): string => {
  const held = heldOf(entry);
  if (held !== undefined && held.reasonCode !== null) return codeName(reasons, held.reasonCode);
  const releaseReason = releaseReasonOf(entry);
  if (releaseReason !== null) return codeName(releaseReasons, releaseReason);
  if (entry.kind === 'hold') {
    return entry.event.reasonCode === null
      ? t.values.empty
      : codeName(reasons, entry.event.reasonCode);
  }
  const { transitionCode } = entry.event;
  const transition =
    (t.history.transitions as Record<string, string | undefined>)[transitionCode] ??
    t.values.unlisted(transitionCode);
  return entry.event.reason === null || entry.event.reason === transition
    ? transition
    : `${transition} · ${entry.event.reason}`;
};

const eventTone = (entry: LotTimelineEntry): ChipStatus => {
  if (entry.kind === 'status') return 'info';
  return entry.event.eventTypeCode === 'HELD' ? 'warning' : 'idle';
};

interface LotTimelineTableProps {
  caption: string;
  entries: readonly LotTimelineEntry[];
  statusOptions: readonly FilterOption[];
  appUserName: (appUserId: number) => string | null;
  empty: ReactNode;
  columnLabels?: Partial<Record<LotTimelineColumnKey, string>>;
}

export type LotTimelineColumnKey = 'occurredAt' | 'event' | 'change' | 'actor' | 'reason';

export const LotTimelineTable = ({
  caption,
  entries,
  statusOptions,
  appUserName,
  empty,
  columnLabels = {},
}: LotTimelineTableProps) => {
  const header = { ...t.timeline.columns, ...columnLabels };
  const reasons = useLotHoldReasonOptions();
  const releaseReasons = useLotHoldReleaseReasonOptions();
  const uomCodeOf = useUomCodeOf();
  const [sort, setSort] = useState<SortState>({ key: 'occurredAt', direction: 'descending' });
  const rows = sort.direction === 'ascending' ? [...entries].reverse() : [...entries];
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<LotPageSize>(100);
  const actorName = (entry: LotTimelineEntry): string => {
    if (entry.kind === 'hold') {
      const name = entry.event.actorName?.trim() ?? '';
      if (name !== '') return name;
      return entry.event.actorId === null ? t.timeline.actorAuto : t.history.actorUnknown;
    }
    const id = entry.event.changedBy;
    if (id !== null) return appUserName(id) ?? t.history.actorUnknown;
    const holdActor = entry.holds
      .map((hold) => hold.actorName?.trim() ?? '')
      .find((name) => name !== '');
    return holdActor ?? t.timeline.actorAuto;
  };
  const holdText = (hold: LotHoldEventView): string => {
    if (hold.eventTypeCode === 'RELEASED') return t.timeline.change.released;
    return hold.holdQty === null
      ? t.timeline.change.heldFull
      : t.timeline.change.held(withUom(formatQty(hold.holdQty), uomCodeOf(hold.uomId)));
  };
  const changeText = (entry: LotTimelineEntry): ReactNode => {
    const status =
      entry.kind === 'status'
        ? `${
            entry.event.fromStatusCode === null
              ? t.history.initialStatus
              : statusLabel(statusOptions, entry.event.fromStatusCode)
          } → ${statusLabel(statusOptions, entry.event.toStatusCode)}`
        : entry.event.targetLotStatusCode === null
          ? null
          : statusLabel(statusOptions, entry.event.targetLotStatusCode);
    const holds = (entry.kind === 'status' ? entry.holds : [entry.event]).map(holdText).join(', ');
    const text = [status, holds].filter((part) => part !== null && part !== '').join(', ');
    return (
      <CutHint className="cut-hint-text" text={text}>
        <span className="lot-timeline-change-line">
          {status !== null && <span className="lot-timeline-change">{status}</span>}
          {status !== null && holds !== '' && ', '}
          {holds}
        </span>
      </CutHint>
    );
  };
  const columns: Column<LotTimelineEntry>[] = [
    {
      key: 'occurredAt',
      header: header.occurredAt,
      align: 'center',
      width: '140px',
      sortable: true,
      render: (entry) => formatDateTime(entry.occurredAt),
    },
    {
      key: 'event',
      header: header.event,
      align: 'center',
      width: '88px',
      render: (entry) => (
        <Chip variant="status" status={eventTone(entry)} size="sm">
          {eventLabel(entry)}
        </Chip>
      ),
    },
    {
      key: 'change',
      header: header.change,
      width: '204px',
      render: changeText,
    },
    {
      key: 'actor',
      header: header.actor,
      width: '96px',
      render: (entry) => <OneLine text={actorName(entry)} />,
    },
    {
      key: 'reason',
      header: header.reason,
      render: (entry) => (
        <OneLine text={reasonText(entry, reasons.data?.items, releaseReasons.data?.items)} />
      ),
    },
  ];

  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const shownPage = Math.min(page, lastPage);
  return (
    <>
      <ListTable
        label={caption}
        storageKey="omf-mes:lot-status:columns:timeline"
        fitContent
        columns={columns}
        rows={rows.slice((shownPage - 1) * pageSize, shownPage * pageSize)}
        getRowId={(entry) => entry.key}
        empty={empty}
        sort={sort}
        onSortChange={(next: SortState | null) => {
          setSort(next ?? { key: 'occurredAt', direction: 'ascending' });
          setPage(1);
        }}
      />
      <PageNav
        sizes={LOT_PAGE_SIZES}
        controlSize="sm"
        buttonSize="md"
        meta={{ page: shownPage, size: pageSize, total: rows.length }}
        onChangePage={setPage}
        onChangeSize={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </>
  );
};
