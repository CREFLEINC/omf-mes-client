import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  type SummaryCell,
  Table,
  Tooltip,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { ApiRequestError, toApiError } from '../../patterns/request';
import type { WorkOrderCloseDailyResults } from './queries';

const t = messages.workOrderClose.dailyResults;

type DailyResult = WorkOrderCloseDailyResults['items'][number];

interface DailyQuantities {
  goodQty: number;
  defectQty: number;
  holdQty: number;
  scrapQty: number;
  reworkQty: number;
  resultCount: number;
  correctedCount: number;
}

export type WorkOrderCloseDailyRow =
  | (DailyQuantities & {
      kind: 'day';
      id: string;
      workDate: string;
      shiftName: string | null;
      shiftCount: number;
      expandable: boolean;
      isExpanded: boolean;
    })
  | (DailyQuantities & { kind: 'shift'; id: string; workDate: string; shiftName: string });

const quantitiesOf = (source: DailyQuantities): DailyQuantities => ({
  goodQty: source.goodQty,
  defectQty: source.defectQty,
  holdQty: source.holdQty,
  scrapQty: source.scrapQty,
  reworkQty: source.reworkQty,
  resultCount: source.resultCount,
  correctedCount: source.correctedCount,
});

export const toWorkOrderCloseDailyRows = (
  items: readonly DailyResult[],
  expandedDates: ReadonlySet<string>,
): WorkOrderCloseDailyRow[] =>
  items.flatMap((item) => {
    const expandable = item.byShift.length > 1;
    const isExpanded = expandable && expandedDates.has(item.workDate);
    const day: WorkOrderCloseDailyRow = {
      kind: 'day',
      id: item.workDate,
      workDate: item.workDate,
      shiftName: item.byShift.length === 1 ? item.byShift[0]!.shiftName : null,
      shiftCount: item.byShift.length,
      expandable,
      isExpanded,
      ...quantitiesOf(item),
    };
    if (!isExpanded) return [day];

    return [
      day,
      ...item.byShift.map((shift, index): WorkOrderCloseDailyRow => ({
        kind: 'shift',
        id: `${item.workDate}:${shift.shiftId === null ? 'none' : String(shift.shiftId)}:${String(index)}`,
        workDate: item.workDate,
        shiftName: shift.shiftName,
        ...quantitiesOf(shift),
      })),
    ];
  });

export type WorkOrderCloseDailyLoadCause = 'forbidden' | 'offline' | 'other';

export const toWorkOrderCloseDailyLoadCause = (error: unknown): WorkOrderCloseDailyLoadCause => {
  if (error instanceof ApiRequestError && error.httpStatus === 403) return 'forbidden';
  return toApiError(error).kind === 'network' ? 'offline' : 'other';
};

const CorrectedChip = ({ count }: { count: number }) =>
  count > 0 ? (
    <Chip variant="status" status="info" size="sm">
      <span className="work-order-close-table-caption">{`${t.values.correctedPrefix} `}</span>
      {t.values.corrected(count)}
    </Chip>
  ) : null;

export type WorkOrderCloseDailyResultsState =
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE'; cause: WorkOrderCloseDailyLoadCause; onRetry: () => void }
  | {
      kind: 'RESOLVED';
      data: WorkOrderCloseDailyResults;
      refetchFailed: boolean;
      onRetry: () => void;
    };

export interface WorkOrderCloseDailyResultsPaneProps {
  state: WorkOrderCloseDailyResultsState;
  unitLabel: string | null;
  hideOrderFacts?: boolean;
}

const PaneTitle = () => <h2 className="pane-title">{t.pane}</h2>;

export const WorkOrderCloseDailyResultsPane = ({
  state,
  unitLabel,
  hideOrderFacts = false,
}: WorkOrderCloseDailyResultsPaneProps): JSX.Element => {
  const [expandedDates, setExpandedDates] = useState<ReadonlySet<string>>(() => new Set());

  if (state.kind === 'CHECKING') {
    return (
      <section aria-label={t.pane} className="pane work-order-close-daily-pane">
        <PaneTitle />
        <div aria-label={t.loading} role="status">
          <SkeletonText lines={3} />
        </div>
      </section>
    );
  }

  if (state.kind === 'UNAVAILABLE') {
    return (
      <section aria-label={t.pane} className="pane work-order-close-daily-pane">
        <PaneTitle />
        <AlertBanner
          variant="error"
          title={state.cause === 'forbidden' ? messages.httpError.title : t.loadFailedTitle}
          action={
            state.cause === 'forbidden' ? undefined : (
              <Button variant="outlined" size="sm" onClick={state.onRetry}>
                {messages.common.retry}
              </Button>
            )
          }
        >
          {state.cause === 'forbidden'
            ? messages.httpError.forbidden
            : state.cause === 'offline'
              ? `${messages.httpError.offline} ${t.loadFailed}`
              : t.loadFailed}
        </AlertBanner>
      </section>
    );
  }

  const { data } = state;
  const unit = unitLabel ?? data.uomCode;
  const toggle = (workDate: string): void =>
    setExpandedDates((current) => {
      const next = new Set(current);
      if (next.has(workDate)) next.delete(workDate);
      else next.add(workDate);
      return next;
    });
  const quantityColumn = (
    key: keyof Omit<DailyQuantities, 'correctedCount'>,
  ): Column<WorkOrderCloseDailyRow> => ({
    key,
    header: t.fields[key],
    align: 'end',
    render: (row) => String(row[key]),
  });
  const columns: Column<WorkOrderCloseDailyRow>[] = [
    {
      key: 'workDate',
      align: 'center',
      header: (
        <span className="work-order-close-daily-cell">
          {t.fields.workDate}
          <Tooltip content={t.workDateHint}>
            <button type="button" className="info-mark" aria-label={t.workDateHintLabel}>
              ⓘ
            </button>
          </Tooltip>
        </span>
      ),
      render: (row) =>
        row.kind === 'shift' ? (
          <span className="work-order-close-daily-cell" data-shift-row="true">
            <span className="work-order-close-daily-spacer" aria-hidden="true" />
            <span className="work-order-close-table-caption">{row.workDate}</span>
          </span>
        ) : (
          <span className="work-order-close-daily-cell">
            {row.expandable ? (
              <button
                type="button"
                className="work-order-close-daily-toggle"
                aria-expanded={row.isExpanded}
                aria-label={
                  row.isExpanded ? t.actions.collapse(row.workDate) : t.actions.expand(row.workDate)
                }
                onClick={() => {
                  toggle(row.workDate);
                }}
              >
                <Icon name="expand_more" size={20} />
              </button>
            ) : (
              <span className="work-order-close-daily-spacer" aria-hidden="true" />
            )}
            {row.workDate}
          </span>
        ),
    },
    {
      key: 'shift',
      header: t.fields.shift,
      align: 'center',
      render: (row) =>
        row.kind === 'shift'
          ? row.shiftName
          : (row.shiftName ?? t.values.shiftCount(row.shiftCount)),
    },
    quantityColumn('goodQty'),
    quantityColumn('defectQty'),
    quantityColumn('holdQty'),
    quantityColumn('scrapQty'),
    quantityColumn('reworkQty'),
    quantityColumn('resultCount'),
    {
      key: 'correctedCount',
      header: t.fields.corrected,
      align: 'center',
      render: (row) => <CorrectedChip count={row.correctedCount} />,
    },
  ];
  const { totals } = data;
  const total = (key: keyof Omit<DailyQuantities, 'correctedCount'>): SummaryCell => ({
    key,
    content: String(totals[key]),
    align: 'end',
    emphasis: true,
  });
  const summaryRows: SummaryCell[][] =
    data.items.length === 0
      ? []
      : [
          [
            { key: 'label', content: t.values.total, colSpan: 2, emphasis: true },
            total('goodQty'),
            total('defectQty'),
            total('holdQty'),
            total('scrapQty'),
            total('reworkQty'),
            total('resultCount'),
            { key: 'corrected', content: <CorrectedChip count={totals.correctedCount} /> },
          ],
        ];

  return (
    <section aria-label={t.pane} className="pane work-order-close-daily-pane">
      <div className="work-order-close-daily-head">
        <div className="work-order-close-title-row">
          <PaneTitle />
          <InfoTip text={t.lead} />
        </div>
        {hideOrderFacts ? null : (
          <dl className="work-order-close-daily-facts">
            <div>
              <dt>{t.values.orderQty}</dt>
              <dd>{String(data.orderQty)}</dd>
            </div>
            <div>
              <dt>{t.values.unit}</dt>
              <dd>{unit}</dd>
            </div>
          </dl>
        )}
      </div>
      {state.refetchFailed ? (
        <AlertBanner
          variant="warning"
          action={
            <Button variant="outlined" size="sm" onClick={state.onRetry}>
              {messages.common.retry}
            </Button>
          }
        >
          {t.refetchFailed}
        </AlertBanner>
      ) : null}
      <div className="work-order-close-daily-table">
        <Table
          density="compact"
          caption={<span className="work-order-close-table-caption">{t.pane}</span>}
          columns={columns}
          rows={toWorkOrderCloseDailyRows(data.items, expandedDates)}
          getRowId={(row) => row.id}
          sort={null}
          zebra={false}
          summaryRows={summaryRows}
          empty={<EmptyState size="sm" title={t.empty} />}
        />
      </div>
    </section>
  );
};
