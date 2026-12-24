import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import {
  PuButton,
  PuChip,
  PuEmpty,
  PuNote,
  PuScrollList,
  PuSection,
} from '../../patterns/pop-uniform';
import { ListOrderButton, sortByTime, type ListOrder } from '../../patterns/pop-list-order';
import { toClockLabel, toDurationLabel, toRangeLabel } from './formatting';
import { toLocalDay } from './queries';
import type { TodayRow } from './today-rows';

const t = messages.downtimeRegister;

const durationCell = (row: TodayRow): ReactNode =>
  row.endedAt === null ? (
    <PuChip tone="info">{t.today.ongoingRow}</PuChip>
  ) : row.durationMinutes === null ? (
    ''
  ) : (
    toDurationLabel(row.durationMinutes)
  );

export interface TodayPanelProps {
  rows: readonly TodayRow[];
  totalMinutes: number | null;
  isPending: boolean;
  isAsked: boolean;
  notAskedLabel: string;
  isError: boolean;
  onRetry: () => void;
  isLocalOnly: boolean;
  unsettledCount: number;
  now: Date;
  lead?: ReactNode;
  firstPageKey: number;
}

export const TodayPanel = ({
  rows,
  totalMinutes,
  isPending,
  isAsked,
  notAskedLabel,
  isError,
  onRetry,
  isLocalOnly,
  unsettledCount,
  now,
  lead,
  firstPageKey,
}: TodayPanelProps) => {
  const titleId = useId();
  const [order, setOrder] = useState<ListOrder>('newest');
  const sorted = sortByTime(rows, order, (row) => row.startedAt);
  const totalLabel =
    totalMinutes === null
      ? isLocalOnly
        ? t.today.localOnly
        : t.errors.summaryUnavailable
      : toDurationLabel(totalMinutes);
  const clock = toClockLabel(now.toISOString());
  const basisLabel = clock === null ? null : `${toLocalDay(now)} ${clock}`;

  const meta =
    isError || isPending || !isAsked ? undefined : (
      <span className="dt-today-meta">
        {t.today.summary(rows.length, totalLabel)}
        {basisLabel !== null && <span>{t.today.basis(basisLabel)}</span>}
        {rows.length > 1 && <ListOrderButton value={order} onChange={setOrder} />}
      </span>
    );

  const scope = isLocalOnly ? (
    <PuNote tone="warn">
      <b>{t.today.localOnly}</b> {t.today.localOnlyDescription}
    </PuNote>
  ) : isAsked && unsettledCount > 0 ? (
    <PuNote tone="warn">
      <b>{t.today.unsettled(unsettledCount)}</b> {t.today.unsettledDescription}
    </PuNote>
  ) : null;

  const body = isError ? (
    <PuNote
      tone="bad"
      action={
        <PuButton size="sm" onClick={onRetry}>
          {t.today.retry}
        </PuButton>
      }
    >
      {t.today.loadFailed}
    </PuNote>
  ) : isPending ? null : rows.length === 0 ? (
    <PuEmpty icon="clock" title={isAsked ? t.today.empty : notAskedLabel} />
  ) : (
    <PuScrollList key={`${String(firstPageKey)}-${order}`} label={t.today.title} className="table">
      <table className="pu-table lg dt-today-table">
        <thead>
          <tr>
            <th>{t.today.columns.interval}</th>
            <th>{t.today.columns.duration}</th>
            <th>{t.today.columns.reason}</th>
            <th>{t.today.columns.remarks}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.key} data-scroll-row={row.key}>
              <td data-align="center">{toRangeLabel(row.startedAt, row.endedAt)}</td>
              <td data-align="center">{durationCell(row)}</td>
              <td title={row.reasonLabel}>{row.reasonLabel}</td>
              <td title={row.remarks ?? ''}>{row.remarks ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );

  return (
    <PuSection title={t.today.title} labelId={titleId} meta={meta} className="dt-today">
      <div className="dt-today-top">
        {lead}
        {scope}
        {body}
      </div>
    </PuSection>
  );
};
