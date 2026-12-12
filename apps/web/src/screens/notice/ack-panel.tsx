import { Chip, EmptyState, Skeleton, type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';

import { LoadErrorBanner } from './load-error-banner';
import { formatMoment, type AckListResult, type AckState, type AckView } from './types';

const t = messages.notice;

const STATE_LABEL: Record<AckState, string> = {
  done: t.ack.done,
  opened: t.ack.opened,
  pending: t.ack.pending,
};

const STATE_WORDS: Record<AckState, StatusWord> = {
  done: 'Read',
  opened: 'Viewed',
  pending: 'Unread',
};

const STATE_TONE: Record<AckState, 'success' | 'warning' | 'idle'> = {
  done: 'success',
  opened: 'warning',
  pending: 'idle',
};

export interface AckPanelProps {
  required: boolean;
  stateFilter: AckState | null;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data: AckListResult | undefined;
  onRetry: () => void;
}

export const AckPanel = ({
  required,
  stateFilter,
  isPending,
  isError,
  error,
  data,
  onRetry,
}: AckPanelProps) => {
  const [sort, setSort] = useState<SortState | null>(null);

  if (!required) {
    return <p className="pane-lead">{t.ack.notRequired}</p>;
  }

  const columns: Column<AckView>[] = [
    {
      key: 'who',
      header: t.ack.who,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.who}>
          {row.who}
        </CutHint>
      ),
    },
    {
      key: 'state',
      header: t.ack.state,
      align: 'center',
      width: '104px',
      render: (row) => (
        <Chip size="sm" status={STATE_TONE[row.state]}>
          {STATE_WORDS[row.state]}
        </Chip>
      ),
    },
    {
      key: 'at',
      header: t.ack.at,
      align: 'center',
      width: '152px',
      sortable: true,
      render: (row) => (row.at === null ? t.ack.notAvailable : formatMoment(row.at)),
    },
  ];

  return (
    <>
      {isError ? (
        <LoadErrorBanner error={error} onRetry={onRetry} />
      ) : isPending ? (
        <Skeleton variant="rect" height="8rem" />
      ) : (
        <ListTable
          label={t.ack.title}
          storageKey="omf-mes:notice:ack"
          fitContent
          columns={columns}
          rows={sortByAt(
            (data?.items ?? []).filter((row) => stateFilter === null || row.state === stateFilter),
            sort,
          )}
          sort={sort}
          onSortChange={setSort}
          getRowId={(row) => row.key}
          empty={<EmptyState size="sm" live title={t.ack.emptyTitle} description={t.ack.empty} />}
        />
      )}
    </>
  );
};

const sortByAt = (rows: AckView[], sort: SortState | null): AckView[] => {
  if (sort?.key !== 'at') return rows;
  const sign = sort.direction === 'ascending' ? 1 : -1;

  return [...rows].sort((a, b) => {
    if (a.at === null || b.at === null) return a.at === null ? (b.at === null ? 0 : 1) : -1;
    return sign * a.at.localeCompare(b.at);
  });
};

const ACK_STATES: readonly AckState[] = ['done', 'opened', 'pending'];

export interface AckStateChipsProps {
  rows: AckView[] | undefined;
  value: AckState | null;
  onChange: (value: AckState | null) => void;
}

export const AckStateChips = ({ rows, value, onChange }: AckStateChipsProps) => {
  if (rows === undefined) return null;

  return (
    <div className="inspection-hub-counts" role="group" aria-label={t.ack.state}>
      {ACK_STATES.map((state) => {
        const isActive = value === state;
        const count = rows.filter((row) => row.state === state).length;
        if (count === 0 && !isActive) return null;

        return (
          <Chip
            key={state}
            variant="filter"
            size="sm"
            selected={isActive}
            aria-pressed={isActive}
            onSelectedChange={() => {
              onChange(isActive ? null : state);
            }}
          >
            {messages.common.inspectionHub.count(STATE_LABEL[state], count)}
          </Chip>
        );
      })}
    </div>
  );
};
