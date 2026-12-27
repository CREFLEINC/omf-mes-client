import {
  AlertBanner,
  Button,
  EmptyState,
  Icon,
  Skeleton,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { PENDING_COUNTS_KEY } from '../../patterns/pending-counts-key';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { DetailPane } from './detail-panel';
import { FinalizeDialog } from './finalize-dialog';
import type { WorkRecordDetail, WorkRecordLot } from './forward-contract';
import { LotTable } from './lot-table';
import {
  invalidateInboundSiblings,
  usePlants,
  useWorkRecordDetail,
  useWorkRecordList,
  workRecordKeys,
  workRecordPlantIdOf,
} from './queries';
import { parseView, viewOf, VIEWS, type View } from './types';

const t = messages.inboundWorkRecord;

const NO_ROWS: WorkRecordLot[] = [];

const DEFAULT_DAYS = 30;

const daysBefore = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
};

const viewName = (view: View): string => t.views[view];

const FIRST_PAGE_SIZE: PageSize = 100;

interface SupplierOption {
  supplierId: number;
  supplierName: string;
  supplierCode: string;
}

interface FilterDraft {
  from: string;
  to: string;
  supplier: string;
  q: string;
}

const WorkRecordFilterBar = ({
  view,
  applied,
  suppliers,
  onViewChange,
  onSearch,
}: {
  view: View;
  applied: FilterDraft;
  suppliers: readonly SupplierOption[];
  onViewChange: (view: string) => void;
  onSearch: (draft: FilterDraft) => void;
}) => {
  const viewFieldId = useId();
  const supplierFieldId = useId();
  const queryFieldId = useId();
  const [draft, setDraft] = useState(applied);
  useEffect(() => {
    setDraft(applied);
  }, [applied]);

  const search = (event?: FormEvent): void => {
    event?.preventDefault();
    onSearch(draft);
  };

  return (
    <form className="filter-bar iwr-filter-bar" onSubmit={search}>
      <div className="field-cell iwr-view">
        <label className="field-label" htmlFor={viewFieldId}>
          {t.views.label}
        </label>
        <Select
          id={viewFieldId}
          value={view}
          options={VIEWS.map((key) => ({ value: key, label: viewName(key) }))}
          onChange={(value) => onViewChange(value)}
        />
      </div>
      <DateRangeFields
        startLabel={t.filters.periodFrom}
        endLabel={t.filters.periodTo}
        from={draft.from}
        to={draft.to}
        onChange={(nextFrom, nextTo) =>
          setDraft((prev) => ({ ...prev, from: nextFrom, to: nextTo }))
        }
      />
      <div className="field-cell iwr-supplier">
        <label className="field-label" htmlFor={supplierFieldId}>
          {t.filters.supplier}
        </label>
        <Select
          id={supplierFieldId}
          fitValue
          value={draft.supplier}
          options={[
            { value: '', label: t.filters.supplierAll },
            ...suppliers.map((lot) => ({
              value: String(lot.supplierId),
              label: `${lot.supplierName} ${lot.supplierCode}`,
            })),
          ]}
          onChange={(value) => setDraft((prev) => ({ ...prev, supplier: value ?? '' }))}
        />
      </div>
      <div className="field-cell iwr-query">
        <label className="field-label" htmlFor={queryFieldId}>
          {t.filters.query}
        </label>
        <TextField
          id={queryFieldId}
          leadingIcon={<Icon name="search" size={18} />}
          fullWidth
          placeholder={t.filters.queryPlaceholder}
          type="search"
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        />
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{messages.common.search}</Button>
        </div>
      </div>
    </form>
  );
};

export const InboundWorkRecordScreen = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = plantToday();
  const from = searchParams.get('from') ?? daysBefore(today, DEFAULT_DAYS);
  const to = searchParams.get('to') ?? today;
  const supplierParam = searchParams.get('supplier') ?? '';
  const query = searchParams.get('q') ?? '';
  const view = parseView(searchParams.get('view'));
  const openParam = Number(searchParams.get('open') ?? '');
  const openId = Number.isInteger(openParam) && openParam > 0 ? openParam : null;

  const [finalizing, setFinalizing] = useState<WorkRecordDetail | null>(null);

  const applied = useMemo(
    () => ({ from, to, supplier: supplierParam, q: query }),
    [from, to, supplierParam, query],
  );

  const plants = usePlants();
  const scopedPlant = useMasterDataPlant();
  const plantId = workRecordPlantIdOf(scopedPlant, plants.data);
  const current = useWorkRecordList(view, plantId, from, to);

  const update = (patch: Record<string, string | null>): void => {
    const next = new URLSearchParams(searchParams);
    for (const [name, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(name);
      else next.set(name, value);
    }
    setSearchParams(next, { replace: true });
  };

  const opened = useWorkRecordDetail(openId);
  const openedLot = opened.data;
  useEffect(() => {
    if (openedLot === undefined || openedLot.inboundLotId !== openId) return;
    const patch: Record<string, string> = {};
    if (!searchParams.has('view')) patch.view = viewOf(openedLot);
    const day = toPlantDateTimeParts(openedLot.firstRegisteredAt)?.date;
    if (!searchParams.has('from') && day !== undefined && day < from) patch.from = day;
    if (Object.keys(patch).length === 0) return;
    const next = new URLSearchParams(searchParams);
    for (const [name, value] of Object.entries(patch)) next.set(name, value);
    setSearchParams(next, { replace: true });
  }, [openedLot, openId, searchParams, setSearchParams, from]);

  const lots = current.data?.items ?? NO_ROWS;
  const rows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ko-KR');
    return lots.filter(
      (lot) =>
        (supplierParam === '' || String(lot.supplierId) === supplierParam) &&
        (needle === '' ||
          `${lot.inboundLotNo} ${lot.itemCode} ${lot.itemName}`
            .toLocaleLowerCase('ko-KR')
            .includes(needle)),
    );
  }, [lots, supplierParam, query]);

  const [seenSuppliers] = useState(() => new Map<number, SupplierOption>());
  const suppliers = useMemo(() => {
    const byId = new Map<number, SupplierOption>();
    for (const lot of lots) {
      byId.set(lot.supplierId, lot);
      seenSuppliers.set(lot.supplierId, lot);
    }
    const kept = seenSuppliers.get(Number(supplierParam));
    if (kept !== undefined) byId.set(kept.supplierId, kept);
    return [...byId.values()].sort((left, right) =>
      left.supplierName.localeCompare(right.supplierName, 'ko'),
    );
  }, [lots, supplierParam, seenSuppliers]);

  const pageKey = `${view}|${from}|${to}|${supplierParam}|${query}`;
  const [pageSize, setPageSize] = useState<PageSize>(FIRST_PAGE_SIZE);
  const [paging, setPaging] = useState({ key: pageKey, page: 1 });
  if (paging.key !== pageKey) setPaging({ key: pageKey, page: 1 });
  const openIndex = openId === null ? -1 : rows.findIndex((lot) => lot.inboundLotId === openId);
  const [pagedOpenId, setPagedOpenId] = useState<number | null>(null);
  if (openIndex >= 0 && pagedOpenId !== openId) {
    setPagedOpenId(openId);
    setPaging({ key: pageKey, page: Math.floor(openIndex / pageSize) + 1 });
  }
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(paging.key === pageKey ? paging.page : 1, totalPages);
  const pageRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [rows, page, pageSize],
  );

  const reloadDetail = async (inboundLotId: number) => {
    void queryClient.invalidateQueries({ queryKey: workRecordKeys.lists });
    await queryClient.refetchQueries({ queryKey: workRecordKeys.detail(inboundLotId) });
    return queryClient.getQueryData<WorkRecordDetail>(workRecordKeys.detail(inboundLotId))
      ?.finalizeBlockers;
  };

  const filters = (
    <WorkRecordFilterBar
      view={view}
      applied={applied}
      suppliers={suppliers}
      onViewChange={(value) => update({ view: value, open: null })}
      onSearch={(draft) => {
        update({
          from: draft.from,
          to: draft.to,
          supplier: draft.supplier,
          q: draft.q,
          open: null,
        });
        void queryClient.invalidateQueries({ queryKey: workRecordKeys.lists });
      }}
    />
  );

  const table = (): ReactNode => {
    if (plants.isError)
      return <LoadErrorAlert error={plants.error} onRetry={() => void plants.refetch()} />;
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (current.isError)
      return <LoadErrorAlert error={current.error} onRetry={() => void current.refetch()} />;
    if (current.isPending) return <Skeleton variant="rect" height="16rem" />;
    return (
      <>
        {current.data.truncated && (
          <AlertBanner variant="warning">{t.list.cutOff(current.data.items.length)}</AlertBanner>
        )}
        <LotTable
          view={view}
          rows={pageRows}
          emptyTitle={t.list.empty(viewName(view))}
          openId={openId}
          onOpen={(inboundLotId) => update({ open: String(inboundLotId) })}
          onClose={() => update({ open: null })}
        />
        <PageNav
          meta={{ page, size: pageSize, total: rows.length }}
          sizes={PAGE_SIZES}
          onChangePage={(next) => setPaging({ key: pageKey, page: next })}
          onChangeSize={(size) => {
            setPageSize(size);
            setPaging({ key: pageKey, page: 1 });
          }}
        />
      </>
    );
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:inbound-work-record:split"
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        above={{
          label: t.filters.label,
          content: <div className="pane po-board-filter">{filters}</div>,
        }}
        list={{
          label: t.list.label,
          count: current.data === undefined ? undefined : rows.length,
          content: table(),
        }}
        detail={{
          label: t.detail.label,
          content: <DetailPane inboundLotId={openId} onFinalize={setFinalizing} />,
          openKey: openId === null ? null : String(openId),
        }}
      />
      {finalizing !== null && (
        <FinalizeDialog
          detail={finalizing}
          onClose={() => setFinalizing(null)}
          onReload={() => reloadDetail(finalizing.inboundLotId)}
          onFinalized={(finalized) => {
            setFinalizing(null);
            void queryClient.invalidateQueries({ queryKey: workRecordKeys.all });
            void queryClient.invalidateQueries({ queryKey: PENDING_COUNTS_KEY });
            invalidateInboundSiblings(queryClient);
            toast.show({
              variant: 'success',
              description: t.finalizeDialog.done(finalized.inboundLotNo),
            });
          }}
        />
      )}
    </>
  );
};
