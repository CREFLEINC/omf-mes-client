import { AlertBanner, Breadcrumb, Button, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../api-context';
import { plantToday } from '../plant-time';
import { PaneSplitter, useFitToViewport, usePaneSplit } from '../po-board';
import { ApiRequestError, runRequest } from '../request';
import { useMasterDataPlant } from '../master-data-plant';
import { useSession } from '../session';
import { toWebAccess } from '../web-access';
import { PaneHeightSplitter, useSplitOrientation } from '../split-orientation';
import { TraceExportButton, useTraceExportRun } from './export';
import { TraceFilterBar } from './filter-bar';
import { buildLineage, firstView, locate, type LineageStage, type TreeView } from './graph-rows';
import { directionOfLotType, traceLotHref, tracePathOf } from './href';
import {
  SCAN_CAP,
  applyScan,
  conditionRows,
  initialListState,
  recentRows,
  startCondition,
  type ListCondition,
  type ListEntry,
  type LotListState,
  type ScanNotice,
} from './lot-list-state';
import { TraceListFailure, TraceLotList } from './lot-list';
import { defaultPeriod } from './period';
import {
  IQC_JUDGMENT_GROUP,
  LOT_STATUS_GROUP,
  WORK_ORDER_STATUS_GROUP,
  fetchLotNo,
  fetchTraceStarts,
  partnerRoleOf,
  traceTreeKeys,
  useCodeNames,
  useConditionLots,
  usePartnerLabel,
  useRecentLots,
  useTracePlants,
  useTraceTree,
  type TraceTree,
} from './queries';
import { TraceTreeTable, type TraceLotRef, type TraceNames } from './tree-table';
import type { TraceDirection, TraceStartMatch } from './types';

const t = messages.traceTree;

const POSITIVE = /^[1-9][0-9]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const positive = (raw: string | null): number | null =>
  raw !== null && POSITIVE.test(raw) ? Number(raw) : null;

export const readCondition = (params: URLSearchParams): ListCondition | null => {
  const partnerId = positive(params.get('partner'));
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  return partnerId !== null && DATE.test(from) && DATE.test(to) ? { partnerId, from, to } : null;
};

export interface TraceDetailContext {
  tree: TraceTree;
  entry: ListEntry | null;
  names: TraceNames;
  activeEnd: string | null;
  onLocate: (rowId: string, nodeKey: string) => void;
  partial: boolean;
  stageOf: (nodeKey: string) => LineageStage | null;
}

export interface TraceWorkspaceProps {
  direction: TraceDirection;
  renderSummary: (context: TraceDetailContext) => ReactNode;
  renderEnd: (context: TraceDetailContext) => ReactNode;
}

const NoticeBanner = ({
  notice,
  direction,
  onOpenOther,
  canOpenOther,
  onDismiss,
}: {
  notice: ScanNotice;
  direction: TraceDirection;
  canOpenOther: boolean;
  onOpenOther: (lotId: number) => void;
  onDismiss: () => void;
}) => {
  const words = direction === 'FORWARD' ? t.material : t.product;
  switch (notice.kind) {
    case 'added':
    case 'existing':
      return (
        <p className="visually-hidden" role="status">
          {notice.kind === 'added'
            ? t.scan.added(
                t.matchedBy[notice.matchedBy],
                notice.label,
                notice.added,
                notice.selected,
              )
            : t.scan.existing(t.matchedBy[notice.matchedBy], notice.label)}
        </p>
      );
    case 'notFound':
      return (
        <AlertBanner
          variant="error"
          title={t.scan.notFoundTitle}
          onDismiss={onDismiss}
          dismissLabel={t.scan.dismiss}
        >
          {words.notFoundHint}
        </AlertBanner>
      );
    case 'otherDirection':
      return (
        <AlertBanner
          variant="info"
          title={words.otherTitle}
          onDismiss={onDismiss}
          dismissLabel={t.scan.dismiss}
          action={
            canOpenOther ? (
              <Button
                size="sm"
                variant="outlined"
                leadingIcon={<Icon name="open_in_new" size={18} />}
                onClick={() => onOpenOther(notice.lotId)}
              >
                {words.otherOpen}
              </Button>
            ) : undefined
          }
        >
          {words.otherBody}
        </AlertBanner>
      );
    case 'full':
      return (
        <AlertBanner
          variant="warning"
          title={t.scan.fullTitle(SCAN_CAP)}
          onDismiss={onDismiss}
          dismissLabel={t.scan.dismiss}
        >
          {t.scan.fullBody(notice.label, notice.skipped)}
        </AlertBanner>
      );
    case 'truncated':
      return (
        <AlertBanner
          variant="warning"
          title={t.scan.truncated(notice.label, SCAN_CAP)}
          onDismiss={onDismiss}
          dismissLabel={t.scan.dismiss}
        />
      );
  }
};

const DetailFailure = ({
  error,
  direction,
  onRetry,
}: {
  error: unknown;
  direction: TraceDirection;
  onRetry: () => void;
}) => {
  const status = error instanceof ApiRequestError ? error.httpStatus : undefined;
  if (status === 403) {
    return (
      <AlertBanner variant="warning" title={t.detail.forbiddenTitle}>
        {(direction === 'FORWARD' ? t.material : t.product).forbidden}
      </AlertBanner>
    );
  }
  if (status === 404) {
    return (
      <AlertBanner variant="warning" title={t.detail.notFoundTitle}>
        {t.detail.notFound}
      </AlertBanner>
    );
  }
  return (
    <AlertBanner
      variant="error"
      title={t.detail.loadFailed}
      action={
        <Button size="sm" variant="outlined" onClick={onRetry}>
          {t.detail.retry}
        </Button>
      }
    >
      {t.detail.loadFailedDescription}
    </AlertBanner>
  );
};

export const TraceWorkspace = ({ direction, renderSummary, renderEnd }: TraceWorkspaceProps) => {
  const words = direction === 'FORWARD' ? t.material : t.product;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const plants = useTracePlants();
  const plantList = plants.data ?? [];
  const unitPlant = useMasterDataPlant();
  const unitPlantKey = unitPlant.plantIds === null ? null : unitPlant.plantId;
  const askedPlant = positive(searchParams.get('plant'));
  const lotId = positive(searchParams.get('lot'));
  const needsLotPlant = lotId !== null && askedPlant === null && plantList.length > 1;
  const lotHead = useQuery({
    queryKey: traceTreeKeys.lot(lotId ?? 0),
    enabled: needsLotPlant,
    retry: false,
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/trace/lots/{lotId}', { params: { path: { lotId: lotId ?? 0 } }, signal }),
        )
      ).lot,
  });
  const scoped = (id: number | undefined) =>
    plantList.find((plant) => plant.plantId === id)?.plantId;
  const unitPlantId = unitPlant.isChecking
    ? null
    : (scoped(unitPlantKey === null ? undefined : Number(unitPlantKey)) ??
      plantList[0]?.plantId ??
      null);
  const plantId =
    scoped(askedPlant ?? undefined) ??
    (needsLotPlant
      ? lotHead.isPending
        ? null
        : (scoped(lotHead.data?.plantId) ?? unitPlantId)
      : unitPlantId);
  const plantParam =
    askedPlant !== null
      ? String(askedPlant)
      : needsLotPlant && plantId !== null
        ? String(plantId)
        : null;
  useEffect(() => {
    if (!needsLotPlant || plantId === null) return;
    const params = new URLSearchParams(searchParams);
    params.set('plant', String(plantId));
    setSearchParams(params, { replace: true });
  }, [needsLotPlant, plantId, searchParams, setSearchParams]);

  const serialNo = searchParams.get('serial');
  const urlCondition = useMemo(() => readCondition(searchParams), [searchParams]);
  const [list, setList] = useState<LotListState>(() =>
    urlCondition === null ? initialListState : startCondition(urlCondition),
  );
  const [notice, setNotice] = useState<ScanNotice | null>(null);
  const [scanning, setScanning] = useState(false);

  const recent = useRecentLots(direction, plantId, list.mode === 'RECENT');
  const conditionQuery = useConditionLots(
    direction,
    plantId,
    list.mode === 'CONDITION' ? list.condition : null,
  );
  const entries = useMemo<ListEntry[]>(
    () =>
      list.mode === 'SCAN'
        ? list.entries
        : list.mode === 'CONDITION'
          ? conditionRows(conditionQuery.data?.pages ?? [])
          : recentRows(recent.data?.items ?? []),
    [list, conditionQuery.data, recent.data],
  );
  const conditionTotal = conditionQuery.data?.pages[0]?.page.total ?? 0;
  const partnerRole = partnerRoleOf(direction);
  const partnerLabel = usePartnerLabel(list.condition?.partnerId ?? null, partnerRole);

  const names: TraceNames = {
    lotStatus: useCodeNames(LOT_STATUS_GROUP),
    workOrderStatus: useCodeNames(WORK_ORDER_STATUS_GROUP),
    iqc: useCodeNames(IQC_JUDGMENT_GROUP),
  };

  const writeUrl = (
    next: { lot?: number | null; serial?: string | null; condition?: ListCondition | null },
    replace = false,
  ) => {
    const params = new URLSearchParams();
    if (plantParam !== null) params.set('plant', plantParam);
    const condition = next.condition === undefined ? urlCondition : next.condition;
    if (condition !== null) {
      params.set('partner', String(condition.partnerId));
      params.set('from', condition.from);
      params.set('to', condition.to);
    }
    const lot = next.lot === undefined ? lotId : next.lot;
    const serial = next.serial === undefined ? serialNo : next.serial;
    if (lot !== null) params.set('lot', String(lot));
    if (lot !== null && serial !== null) params.set('serial', serial);
    setSearchParams(params, { replace });
  };

  const choose = (entry: ListEntry, replace = false) =>
    writeUrl({ lot: entry.row.lot.lotId, serial: entry.serialNo }, replace);

  const absorb = (state: LotListState, matches: TraceStartMatch[], replace: boolean) => {
    const outcome = applyScan(state, matches);
    setList(outcome.state);
    setNotice(outcome.notice);
    const keepCondition = outcome.state.mode === 'CONDITION' ? undefined : null;
    if (outcome.select !== null) {
      writeUrl(
        {
          lot: outcome.select.row.lot.lotId,
          serial: outcome.select.serialNo,
          condition: keepCondition,
        },
        replace,
      );
    } else if (outcome.state !== state && urlCondition !== null) {
      writeUrl({ condition: null }, true);
    }
  };

  const scan = async (q: string, replace = false) => {
    if (plantId === null) return;
    setScanning(true);
    try {
      absorb(list, await fetchTraceStarts(client, direction, plantId, q), replace);
    } catch {
      setNotice({ kind: 'notFound' });
    } finally {
      setScanning(false);
    }
  };

  const resolving = useRef<string | null>(null);
  const resolveTurn = useRef(0);
  const lastUnitPlant = useRef(unitPlantKey);
  useEffect(() => {
    const before = lastUnitPlant.current;
    lastUnitPlant.current = unitPlantKey;
    if (before === null || before === unitPlantKey) return;
    setList(initialListState);
    setNotice(null);
    resolveTurn.current += 1;
    resolving.current = null;
    setSearchParams(new URLSearchParams());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 사업부가 바뀔 때만
  }, [unitPlantKey]);
  const urlQ = searchParams.get('q');
  const inList = lotId !== null && entries.some((entry) => entry.row.lot.lotId === lotId);
  useEffect(() => {
    if (plantId === null) return;
    if (urlQ !== null && urlQ.trim() !== '') {
      const key = `q:${urlQ}`;
      if (resolving.current === key) return;
      resolving.current = key;
      const params = new URLSearchParams(searchParams);
      params.delete('q');
      setSearchParams(params, { replace: true });
      void scan(urlQ.trim(), true);
      return;
    }
    if (lotId === null) {
      resolving.current = null;
      return;
    }
    if (inList) return;
    const key = `lot:${String(lotId)}:${serialNo ?? ''}`;
    if (resolving.current === key) return;
    resolving.current = key;
    const turn = resolveTurn.current;
    void (async () => {
      try {
        const q = serialNo ?? (await fetchLotNo(client, lotId));
        const matches = await fetchTraceStarts(client, direction, plantId, q);
        const only = matches
          .map((match) => ({ ...match, lots: match.lots.filter((row) => row.lot.lotId === lotId) }))
          .filter((match) => match.lots.length > 0);
        if (turn !== resolveTurn.current) return;
        absorb(list, only, true);
      } catch {
        if (turn === resolveTurn.current) setNotice({ kind: 'notFound' });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 주소의 LOT·번호와 공장이 바뀔 때만 푼다
  }, [lotId, serialNo, urlQ, plantId, inList]);

  const tree = useTraceTree(direction, plantId, lotId, serialNo);
  const lineage = useMemo(
    () => (tree.data === undefined ? null : buildLineage(tree.data)),
    [tree.data],
  );
  const [view, setView] = useState<TreeView | null>(null);
  const [activeEnd, setActiveEnd] = useState<string | null>(null);
  useEffect(() => {
    setView(lineage === null ? null : firstView(lineage));
    setActiveEnd(null);
  }, [lineage]);

  const run = useTraceExportRun(direction, plantId);
  const { session } = useSession();
  const canOpenOther = toWebAccess(session?.permissions).allows(
    tracePathOf(direction === 'FORWARD' ? 'BACKWARD' : 'FORWARD'),
  );
  const split = usePaneSplit(`omf-mes:trace-tree:${direction}:split`);
  const layout = useSplitOrientation(`omf-mes:trace-tree:${direction}:split-orientation`, 'column');
  const { splitRef, aboveRef } = useFitToViewport();

  const reset = () => {
    setList(initialListState);
    setNotice(null);
    resolveTurn.current += 1;
    resolving.current = lotId === null ? null : `lot:${String(lotId)}:${serialNo ?? ''}`;
    const params = new URLSearchParams();
    if (plantParam !== null) params.set('plant', plantParam);
    setSearchParams(params);
    void queryClient.invalidateQueries({ queryKey: traceTreeKeys.recent(direction, plantId ?? 0) });
  };

  const search = (condition: ListCondition) => {
    setList(startCondition(condition));
    setNotice(null);
    writeUrl({ condition, lot: null });
  };

  const lotAction = (lot: TraceLotRef) => {
    const other = direction === 'BACKWARD' && directionOfLotType(lot.lotTypeCode) === 'FORWARD';
    if (!other) return { label: t.tree.openLot(lot.lotNo), open: () => void scan(lot.lotNo) };
    if (!canOpenOther) return null;
    return {
      label: t.tree.openOther(lot.lotNo, words.otherOpen),
      open: () => void navigate(traceLotHref('FORWARD', lot.lotId)),
    };
  };

  const selected = entries.find((entry) => entry.row.lot.lotId === lotId) ?? null;
  const listStatus =
    list.mode === 'SCAN'
      ? 'ready'
      : list.mode === 'CONDITION'
        ? conditionQuery.isError
          ? 'error'
          : conditionQuery.data === undefined
            ? 'loading'
            : 'ready'
        : recent.isError
          ? 'error'
          : recent.data === undefined
            ? 'loading'
            : 'ready';

  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  const partial =
    tree.data !== undefined && (tree.data.limit.exceeded || tree.data.limit.maxDepthReached);
  const context: TraceDetailContext | null =
    tree.data === undefined
      ? null
      : {
          tree: tree.data,
          entry: selected,
          names,
          activeEnd,
          partial,
          stageOf: (nodeKey) =>
            lineage?.all.find((line) => line.nodeKey === nodeKey)?.stage ?? null,
          onLocate: (rowId, nodeKey) => {
            setActiveEnd(rowId);
            if (lineage === null || view === null) return;
            const located = locate(lineage, view, nodeKey);
            if (located !== null) setView(located.view);
          },
        };

  const detail =
    lotId === null ? (
      <EmptyState
        size="sm"
        icon={<Icon name="arrow_back" size={24} />}
        title={t.detail.pickTitle}
        description={words.pickHint}
      />
    ) : tree.isError ? (
      <DetailFailure error={tree.error} direction={direction} onRetry={() => void tree.refetch()} />
    ) : context === null || lineage === null || view === null ? (
      <div role="status" aria-label={t.detail.loading}>
        <SkeletonText lines={8} />
      </div>
    ) : (
      <div className="trace-tree-detail">
        {partial && (
          <AlertBanner variant="warning" title={t.detail.partialTitle}>
            {t.detail.partialBody(context.tree.limit.lotCap)}
          </AlertBanner>
        )}
        {renderSummary(context)}
        <TraceTreeTable
          lineage={lineage}
          view={view}
          onViewChange={setView}
          lotAction={lotAction}
          names={names}
          widthKey={`omf-mes:trace-tree:lineage:${direction}:v1`}
        />
        {renderEnd(context)}
      </div>
    );

  return (
    <>
      <Breadcrumb
        className="page-crumb"
        aria-label={messages.common.shell.breadcrumb}
        items={[
          { label: messages.workOrderClose.breadcrumbRoot },
          { label: direction === 'FORWARD' ? t.material.title : t.product.title },
        ]}
      />
      <section
        ref={aboveRef}
        className="pane trace-tree-filter-pane filter-field-surface"
        aria-label={t.filterPane}
      >
        <TraceFilterBar
          direction={direction}
          scanning={scanning}
          onScan={(q) => void scan(q)}
          condition={list.mode === 'CONDITION' ? list.condition : null}
          defaultPeriod={defaultPeriod(plantToday())}
          partnerRole={partnerRole}
          onSearch={search}
          canReset={list.mode !== 'RECENT' || lotId !== null}
          onReset={reset}
        />
        {notice !== null && (
          <NoticeBanner
            notice={notice}
            direction={direction}
            onDismiss={() => setNotice(null)}
            canOpenOther={canOpenOther}
            onOpenOther={(other) =>
              void navigate(traceLotHref(direction === 'FORWARD' ? 'BACKWARD' : 'FORWARD', other))
            }
          />
        )}
      </section>
      <div
        ref={splitRef}
        className={`po-board-split inspection-split trace-tree-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane trace-tree-list-pane" aria-label={t.list.pane}>
          <TraceLotList
            direction={direction}
            mode={list.mode}
            entries={entries}
            selectedLotId={lotId}
            onSelect={(entry) => choose(entry)}
            status={listStatus}
            error={
              <TraceListFailure
                error={list.mode === 'CONDITION' ? conditionQuery.error : recent.error}
                direction={direction}
                onRetry={() =>
                  void (list.mode === 'CONDITION' ? conditionQuery.refetch() : recent.refetch())
                }
              />
            }
            statusName={names.lotStatus}
            collapse={listCollapse}
            actions={
              <TraceExportButton
                scanMode={list.mode === 'SCAN'}
                direction={direction}
                entries={entries}
                total={list.mode === 'CONDITION' ? conditionTotal : null}
                run={run}
              />
            }
            {...(list.mode === 'CONDITION' && list.condition !== null
              ? {
                  condition: {
                    partnerLabel,
                    from: list.condition.from,
                    to: list.condition.to,
                    total: conditionTotal,
                    hasMore: conditionQuery.hasNextPage,
                    loadingMore: conditionQuery.isFetchingNextPage,
                    onMore: () => void conditionQuery.fetchNextPage(),
                  },
                }
              : {})}
          />
        </section>
        <PaneSplitter
          label={t.list.pane}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        <section className="pane trace-tree-detail-pane" aria-label={t.detail.pane}>
          {detail}
        </section>
      </div>
    </>
  );
};
