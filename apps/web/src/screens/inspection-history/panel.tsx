import { Chip, EmptyState, Icon, IconButton, type Column } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useClientPage } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { FilterChips } from '../../patterns/filter-chips';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';

type InspectionHistory = components['schemas']['InspectionHistory'];
type InspectionHistoryEvent = components['schemas']['InspectionHistoryEvent'];
type InspectionRequestEvent = components['schemas']['InspectionRequestEvent'];

interface TimelineEntry {
  key: string;
  occurredAt: string;
  code: string;
  label: string;
  notes: string[];
}

const t = messages.inspectionHistory;

export const inspectionHistoryKeys = {
  all: ['inspection-history'] as const,
  one: (inspectionRequestId: number) => ['inspection-history', inspectionRequestId] as const,
};

const formatAt = (iso: string): string => {
  const at = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

export const detailLines = (
  event: InspectionHistoryEvent,
  judgmentLabelOf: (code: string) => string = (code) => code,
): string[] => {
  const parts: string[] = [];
  if (event.inspectionRound !== undefined) parts.push(t.round(event.inspectionRound));
  if (event.overallJudgmentCode !== undefined) {
    parts.push(t.judgment(judgmentLabelOf(event.overallJudgmentCode)));
  }
  if (event.eventTypeCode !== 'LOT_STATUS_CHANGED' && event.acceptedQty !== undefined) {
    parts.push(t.quantities(event.acceptedQty, event.rejectedQty ?? 0, event.heldQty ?? 0));
  }
  if (event.eventTypeCode === 'LOT_STATUS_CHANGED' && event.newStatusCode !== undefined) {
    parts.push(
      t.lotStatus(event.lotNo ?? '', event.previousStatusCode ?? t.empty, event.newStatusCode),
    );
  }
  if (event.actorName !== undefined) parts.push(t.by(event.actorName));
  return parts;
};

export const useInspectionHistory = (inspectionRequestId: number | null, revision = '') => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...inspectionHistoryKeys.one(inspectionRequestId ?? 0), revision],
    enabled: inspectionRequestId !== null,
    queryFn: ({ signal }): Promise<InspectionHistory> =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}/history', {
          params: { path: { inspectionRequestId: inspectionRequestId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface InspectionHistoryPanelProps {
  inspectionRequestId: number;
  revision?: string;
  judgmentLabelOf?: (code: string) => string;
  hideSourceLot?: boolean;
  layout?: 'list' | 'table';
  scrollX?: boolean;
  paged?: boolean;
  showManualEvents?: boolean;
}

const OTHER_FILTER = '__OTHER__';
const MANUAL_CREATED = 'MANUAL_CREATED';

const JUDGMENT_TONE: Record<string, 'success' | 'error' | 'warning'> = {
  ACCEPTED: 'success',
  REJECTED: 'error',
  HELD: 'warning',
};

const noteOf = (event: InspectionHistoryEvent): string => {
  if (event.eventTypeCode === 'LOT_STATUS_CHANGED' && event.newStatusCode !== undefined)
    return t.lotStatus(event.lotNo ?? '', event.previousStatusCode ?? t.empty, event.newStatusCode);
  if (event.acceptedQty !== undefined)
    return t.quantities(event.acceptedQty, event.rejectedQty ?? 0, event.heldQty ?? 0);
  return t.empty;
};

const HistoryTable = ({
  events,
  judgmentLabelOf,
  scrollX,
  paged,
}: {
  events: readonly InspectionHistoryEvent[];
  judgmentLabelOf: (code: string) => string;
  scrollX: boolean;
  paged: boolean;
}) => {
  const columns: Column<InspectionHistoryEvent & { key: string }>[] = [
    {
      key: 'round',
      header: t.columns.round,
      width: '80px',
      align: 'center',
      render: (row) => (row.inspectionRound === undefined ? t.empty : t.round(row.inspectionRound)),
    },
    {
      key: 'at',
      header: t.columns.at,
      width: '150px',
      align: 'center',
      sortable: true,
      sortAccessor: (row) => row.occurredAt,
      render: (row) => formatAt(row.occurredAt),
    },
    {
      key: 'actor',
      header: t.columns.actor,
      width: '110px',
      align: 'center',
      render: (row) => row.actorName ?? t.empty,
    },
    {
      key: 'judgment',
      header: t.columns.judgment,
      width: '90px',
      align: 'center',
      render: (row) =>
        row.overallJudgmentCode === undefined ? (
          t.empty
        ) : (
          <Chip
            variant="status"
            size="sm"
            status={JUDGMENT_TONE[row.overallJudgmentCode] ?? 'idle'}
          >
            {judgmentLabelOf(row.overallJudgmentCode)}
          </Chip>
        ),
    },
    {
      key: 'event',
      header: t.columns.event,
      width: '130px',
      align: 'center',
      render: (row) => t.events[row.eventTypeCode],
    },
    {
      key: 'note',
      header: t.columns.note,
      width: '240px',
      render: (row) => {
        const note = noteOf(row);
        return (
          <CutHint className="cut-hint-text" text={note}>
            {note}
          </CutHint>
        );
      },
    },
  ];
  const keyed = events.map((event, index) => ({
    ...event,
    key: `${event.eventTypeCode}-${event.occurredAt}-${String(index)}`,
  }));
  const [judgmentFilter, setJudgmentFilter] = useState<string | null>(null);
  const filterKeyOf = (row: InspectionHistoryEvent): string =>
    row.overallJudgmentCode ?? OTHER_FILTER;
  const paging = useClientPage(
    judgmentFilter === null ? keyed : keyed.filter((row) => filterKeyOf(row) === judgmentFilter),
    { at: (row) => row.occurredAt },
  );

  return (
    <>
      {paged && keyed.length > 0 && (
        <FilterChips
          label={t.filterLabel}
          options={[
            ...Object.keys(JUDGMENT_TONE).map((code) => ({
              value: code,
              label: judgmentLabelOf(code),
            })),
            { value: OTHER_FILTER, label: t.filterOther },
          ]}
          value={judgmentFilter}
          countOf={(code) => keyed.filter((row) => filterKeyOf(row) === code).length}
          onChange={setJudgmentFilter}
        />
      )}
      <ListTable
        label={t.heading}
        storageKey="omf-mes:inspection-history:columns"
        scrollX={scrollX}
        fitContent={scrollX}
        columns={columns}
        rows={paged ? paging.rows : keyed}
        {...(paged ? { sort: paging.sort, onSortChange: paging.onSortChange } : {})}
        getRowId={(row) => row.key}
        empty={
          <EmptyState
            size="sm"
            icon={<Icon name="history_toggle_off" size={32} />}
            title={t.emptyTitle}
            description={t.emptyHint}
          />
        }
      />
      {paged && <PageNav {...paging.nav} />}
    </>
  );
};

export const InspectionHistoryPanel = ({
  inspectionRequestId,
  revision = '',
  judgmentLabelOf,
  hideSourceLot = false,
  layout = 'list',
  scrollX = false,
  paged = false,
  showManualEvents = false,
}: InspectionHistoryPanelProps) => {
  const detailOf = (event: InspectionHistoryEvent): string[] => detailLines(event, judgmentLabelOf);
  const history = useInspectionHistory(inspectionRequestId, revision);
  const timeline = (data: InspectionHistory): TimelineEntry[] => {
    const resultEntries = data.events.map((event, index) => ({
      key: `${event.eventTypeCode}-${event.occurredAt}-${String(index)}`,
      occurredAt: event.occurredAt,
      code: event.eventTypeCode,
      label: t.events[event.eventTypeCode],
      notes: detailOf(event),
    }));
    if (!showManualEvents) return resultEntries;
    const manualEntries = (data.requestEvents ?? [])
      .filter((event: InspectionRequestEvent) => t.manualEvents[event.eventCode] !== undefined)
      .map((event, index) => ({
        key: `${event.eventCode}-${event.occurredAt}-${String(index)}`,
        occurredAt: event.occurredAt,
        code: event.eventCode,
        label: t.manualEvents[event.eventCode] ?? event.eventCode,
        notes: [event.detail, event.actorName === null ? null : t.by(event.actorName)].filter(
          (note): note is string => note !== null && note !== '',
        ),
      }));
    const sorted = [...manualEntries, ...resultEntries].sort((a, b) =>
      a.occurredAt.localeCompare(b.occurredAt),
    );
    return [
      ...sorted.filter((entry) => entry.code === MANUAL_CREATED),
      ...sorted.filter((entry) => entry.code !== MANUAL_CREATED),
    ];
  };

  return (
    <section aria-label={t.heading} className="inspection-history">
      <h3>{t.heading}</h3>
      {history.isError ? (
        <p className="field-note">{t.loadFailed}</p>
      ) : history.data === undefined ? (
        <p className="field-note">{t.loading}</p>
      ) : (
        <>
          {layout === 'table' ? (
            <div className="inspection-history-source-bar">
              <Icon name="description" size={20} aria-hidden />
              <span className="inspection-history-source-label">{t.source}</span>
              <span className="inspection-history-source-value">
                {history.data.source.documentNo ?? t.empty}
              </span>
              {history.data.source.documentNo != null && (
                <IconButton
                  icon="content_copy"
                  size="sm"
                  aria-label={t.copySource}
                  title={t.copySource}
                  onClick={() => {
                    void navigator.clipboard?.writeText(history.data.source.documentNo ?? '');
                  }}
                />
              )}
            </div>
          ) : (
            <dl className="filter-bar">
              <div className="field-cell">
                <dt className="field-label">{t.source}</dt>
                <dd>{history.data.source.documentNo ?? t.empty}</dd>
              </div>
              {!hideSourceLot && (
                <div className="field-cell">
                  <dt className="field-label">{t.sourceLot}</dt>
                  <dd>{history.data.source.lotNo ?? t.empty}</dd>
                </div>
              )}
            </dl>
          )}
          {layout === 'table' ? (
            <HistoryTable
              events={history.data.events}
              judgmentLabelOf={judgmentLabelOf ?? ((code) => code)}
              scrollX={scrollX}
              paged={paged}
            />
          ) : (
            <ol className="inspection-history-events">
              {timeline(history.data).map((entry) => (
                <li key={entry.key} data-event={entry.code}>
                  <span className="inspection-history-at">{formatAt(entry.occurredAt)}</span>
                  <span className="field-label">{entry.label}</span>
                  {entry.notes.length > 0 && (
                    <span className="field-note">{entry.notes.join(' · ')}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
};
