import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import {
  PuButton,
  PuChip,
  PuEmpty,
  PuNote,
  PuPager,
  PuSection,
  useClientPage,
  useFitTableRows,
} from '../../patterns/pop-uniform';
import { ListOrderFoot, sortByTime, type ListOrder } from '../../patterns/pop-list-order';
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
  const tableRef = useRef<HTMLDivElement>(null);
  const fit = useFitTableRows(tableRef, { fallback: 3 });
  const [order, setOrder] = useState<ListOrder>('newest');
  const sorted = sortByTime(rows, order, (row) => row.startedAt);
  const paged = useClientPage(sorted, fit);
  const { setPage } = paged;

  useEffect(() => {
    setPage(1);
  }, [firstPageKey, setPage]);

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
    <div ref={tableRef} className="dt-table pu-fit">
      <div className="pu-table-wrap">
        <table className="pu-table">
          <thead>
            <tr>
              <th className="fit">{t.today.columns.interval}</th>
              <th className="fit">{t.today.columns.duration}</th>
              <th className="fit dt-reason">{t.today.columns.reason}</th>
              <th>{t.today.columns.remarks}</th>
            </tr>
          </thead>
          <tbody>
            {paged.items.map((row) => (
              <tr key={row.key}>
                <td className="fit" data-align="center">
                  {toRangeLabel(row.startedAt, row.endedAt)}
                </td>
                <td className="fit" data-align="end">
                  {durationCell(row)}
                </td>
                <td className="fit dt-reason" title={row.reasonLabel}>
                  {row.reasonLabel}
                </td>
                <td title={row.remarks ?? ''}>{row.remarks ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <PuSection title={t.today.title} labelId={titleId} meta={meta} split className="dt-today">
      <div className="dt-today-top">
        {lead}
        {scope}
        {body}
      </div>
      <ListOrderFoot
        order={order}
        onOrder={(next) => {
          setOrder(next);
          setPage(1);
        }}
        showOrder={!isError && !isPending && rows.length > 0}
      >
        <PuPager
          total={rows.length === 0 ? 0 : paged.total}
          page={paged.page}
          pages={paged.pages}
          label={t.today.title}
          onPage={setPage}
        />
      </ListOrderFoot>
    </PuSection>
  );
};
