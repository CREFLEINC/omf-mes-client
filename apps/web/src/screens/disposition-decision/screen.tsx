import { messages } from '@omf-mes/i18n';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneLayout,
  usePaneSplit,
} from '../../patterns/po-board';
import { useSideBySideFits } from '../../patterns/split-orientation';
import { codeOptionsOf } from './disposition-codes';
import { DispositionBox } from './disposition-box';
import { FilterBar } from './filter-bar';
import {
  readPage,
  readPageSize,
  readPendingFilters,
  readSelectedNonconformanceId,
  toAppliedSearchParams,
  toPendingListQuery,
  withSelectedNonconformance,
  type PendingListQuery,
  withPageSize,
  type PendingFilters,
} from './filters';
import { LoadErrorBanner } from './load-error';
import {
  type DispositionLookup,
  useItemLookupFor,
  useNonconformanceStatusLookup,
  useSeverityLookup,
  useUomLookup,
} from './lookups';
import { NonconformanceList } from './nonconformance-list';
import { toPageView } from './pagination';
import { defaultPeriod } from './period';
import { usePendingNonconformances } from './queries';
import { sourceTextOf, toNonconformanceRow, type Nonconformance } from './types';

const CANCELLED_NONCONFORMANCE = 'CANCELLED';
const EMPTY_NONCONFORMANCES: Nonconformance[] = [];

const settledCodes = (lookup: DispositionLookup): readonly string[] | null =>
  lookup.isLoading ? null : codeOptionsOf(lookup).map((option) => option.value);

export interface DispositionDecisionScreenProps {
  requestOnly?: boolean;
  dispositionTypeCodes?: readonly string[];
  today?: Date;
  offsetMinutes?: number;
  leading?: ReactNode;
}

export const DispositionDecisionScreen = ({
  requestOnly = false,
  dispositionTypeCodes,
  today,
  offsetMinutes,
  leading,
}: DispositionDecisionScreenProps = {}) => {
  const { splitRef, aboveRef } = useFitToViewport();
  const paneLayout = usePaneLayout('omf-mes:dispositions:layout');
  const sideSplit = usePaneSplit('omf-mes:dispositions:split', 0.5);
  const stackSplit = usePaneSplit('omf-mes:dispositions:stack-split', 0.5);
  const split = paneLayout.layout === 'stack' ? stackSplit : sideSplit;
  const t = messages.dispositionDecision;
  const [searchParams, setSearchParams] = useSearchParams();
  const baseDate = useMemo(() => today ?? new Date(), [today]);
  const zone = useMemo(
    () => offsetMinutes ?? -baseDate.getTimezoneOffset(),
    [baseDate, offsetMinutes],
  );

  const severity = useSeverityLookup();
  const status = useNonconformanceStatusLookup();
  const severityCodes = useMemo(
    () => settledCodes(severity),
    [severity.entries, severity.isLoading],
  );
  const statusCodes = useMemo(() => settledCodes(status), [status.entries, status.isLoading]);
  const filters = useMemo(
    () => readPendingFilters(searchParams, baseDate, severityCodes, statusCodes),
    [baseDate, searchParams, severityCodes, statusCodes],
  );
  const scoped = useCallback(
    (next: PendingListQuery | null): PendingListQuery | null =>
      next === null || !requestOnly ? next : { ...next, withoutInspectionRequestOnly: true },
    [requestOnly],
  );
  const page = readPage(searchParams);
  const size = readPageSize(searchParams);
  const selectedId = readSelectedNonconformanceId(searchParams);
  const [isListCollapsed, setIsListCollapsed] = useState(false);
  const [isDetailCollapsed, setIsDetailCollapsed] = useState(false);
  const fits = useSideBySideFits();
  const query = useMemo(
    () => scoped(toPendingListQuery(filters, page, zone, size)),
    [filters, page, scoped, size, zone],
  );
  const pendingDefaults = useMemo(
    () => ({
      ...defaultPeriod(baseDate),
      itemId: '',
      severityCode: '',
      statusCode: '',
      sourceCode: '',
    }),
    [baseDate],
  );

  const list = usePendingNonconformances(query);
  const cancelledIn = (items: readonly Nonconformance[] | undefined): number =>
    (items ?? []).filter((item) => item.statusCode === CANCELLED_NONCONFORMANCE).length;
  const items = useItemLookupFor((list.data?.items ?? []).map((item) => item.itemId));
  const uoms = useUomLookup();

  const rows = useMemo(
    () =>
      (list.data?.items ?? EMPTY_NONCONFORMANCES)
        .filter((item) => item.statusCode !== CANCELLED_NONCONFORMANCE)
        .map(toNonconformanceRow),
    [list.data],
  );
  const sourceTexts = useMemo(
    () =>
      new Map(
        (list.data?.items ?? EMPTY_NONCONFORMANCES).map(
          (item) => [item.nonconformanceId, sourceTextOf(item)] as const,
        ),
      ),
    [list.data],
  );
  const listMeta =
    list.data === undefined
      ? { page, size: 0, total: 0 }
      : {
          ...list.data.page,
          total: Math.max(0, list.data.page.total - cancelledIn(list.data.items)),
        };
  const pageView = toPageView(listMeta, rows.length);

  const apply = (next: PendingFilters, nextPage = 1): void => {
    setSearchParams((current) => toAppliedSearchParams(current, next, nextPage));
  };
  const openNonconformance = (id: number | null): void => {
    setSearchParams((current) => withSelectedNonconformance(current, id));
  };

  const listCollapse = {
    collapsed: isListCollapsed,
    onToggle: () => {
      setIsListCollapsed(!isListCollapsed);
      setIsDetailCollapsed(false);
    },
    collapseLabel: t.listCollapse,
    expandLabel: t.listExpand,
    count: list.data === undefined ? undefined : listMeta.total,
    detail: {
      collapsed: isDetailCollapsed,
      onToggle: () => {
        setIsDetailCollapsed(!isDetailCollapsed);
        setIsListCollapsed(false);
      },
    },
    layout: {
      orientation: !fits || paneLayout.layout === 'stack' ? ('column' as const) : ('row' as const),
      onChange: (next: 'row' | 'column') => paneLayout.change(next === 'column' ? 'stack' : 'side'),
    },
  };
  return (
    <>
      {leading !== undefined && <div className="quality-approval-type-bar">{leading}</div>}
      <section ref={aboveRef} className="pane po-board-filter" aria-label={t.panes.filter}>
        <FilterBar
          applied={filters}
          defaults={pendingDefaults}
          severity={severity}
          onApply={(next) => apply(next)}
          onReset={() => apply(pendingDefaults)}
        />
      </section>
      <div
        ref={splitRef}
        className={`${paneLayout.className} disposition-split`}
        style={split.style}
        data-left-collapsed={isListCollapsed ? 'true' : undefined}
      >
        <section
          className="pane po-board-pane po-board-scroll disposition-pane disposition-list-pane"
          aria-label={t.panes.list}
        >
          <PaneListHead title={t.panes.list} collapse={listCollapse} />
          <NonconformanceList
            rows={rows}
            sourceTexts={sourceTexts}
            items={items}
            uoms={uoms}
            severity={severity}
            status={status}
            isLoading={list.isPending}
            error={
              list.isError ? (
                <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
              ) : null
            }
            page={pageView}
            meta={listMeta}
            selectedId={selectedId}
            onSelect={(id) => openNonconformance(selectedId === id ? null : id)}
            onChangeSize={(next) => setSearchParams((current) => withPageSize(current, next))}
            onChangePage={(nextPage) => apply(filters, nextPage)}
          />
        </section>
        <PaneSplitter
          label={t.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          orientation={paneLayout.layout === 'stack' ? 'horizontal' : 'vertical'}
          collapse={listCollapse}
        />
        <section
          className="pane po-board-pane po-board-scroll disposition-pane disposition-side"
          aria-label={t.panes.detailDecision}
        >
          <DispositionBox
            nonconformanceId={selectedId}
            onOpenNonconformance={openNonconformance}
            dispositionTypeCodes={dispositionTypeCodes}
            today={today}
          />
        </section>
      </div>
    </>
  );
};
