import { Button, EmptyState, Icon, Skeleton, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { DetailPanel } from './detail-panel';
import { FinalizeDialog } from './finalize-dialog';
import type { WorkRecordDetail, WorkRecordLot } from './forward-contract';
import { LotTable } from './lot-table';
import {
  invalidateInboundSiblings,
  usePlants,
  useWorkRecordDetail,
  useWorkRecordList,
  workRecordKeys,
} from './queries';
import { parseView, viewOf, VIEWS, type View } from './types';

const t = messages.inboundWorkRecord;

const NO_ROWS: WorkRecordLot[] = [];

/** 기본 입하일 기간 — 공장 오늘에서 30일 앞까지(C6 정함 — 설계는 기본값을 적지 않았다). */
const DEFAULT_DAYS = 30;

const daysBefore = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
};

const viewName = (view: View): string => t.views[view];

/**
 * W-01-16 입하/입고 작업 기록(005 · omf-all-around#254 · screens/W-01-16.md · 시안 W0116-After). 「구매 / 자재 관리 ›
 * 입고 관리」 탭 묶음의 마지막 탭이다(머리 · 탭은 셸이 세운다). 새 흐름(`ON_FINALIZE`) 입하 LOT 만 — 이전 데이터는 나오지
 * 않는다(FR-051). 관리자가 P/O 매칭을 고치고 「마감 승인 대기」 건을 최종 마감한다(US8).
 *
 * ⛔ 시안의 「ERP 송신 상태」(보냄 · 반영 대기 / ERP 반영) 표시와 [ERP 반영] 흉내는 만들지 않는다 — #265.
 * 주소: 입하일(`from` · `to`) · 공급사(`supplier`) · 찾기(`q`) · 보기(`view`) · 연 입하 LOT(`open`).
 *
 * 조건 칸은 입하일 · 공급사 · 품목·입하 LOT 셋이고 [조회]를 눌러야 걸린다(사용자 지시 2026-12-05 — 종전 즉시 적용).
 * 공장 칸은 뺐다(같은 날) — 공장은 위 줄에서 고른 사업부의 공장이다(`useMasterDataPlant`, 기준정보와 같다).
 * 짜임은 입고 관리 탭과 같다 — 위 조회 조건 상자, 아래 목록 구획(`BoardFrame` · `BoardTable`). 상세는 덮개 창 그대로다.
 */
export const InboundWorkRecordScreen = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = plantToday();
  const viewFieldId = useId();
  const supplierFieldId = useId();
  const queryFieldId = useId();
  const from = searchParams.get('from') ?? daysBefore(today, DEFAULT_DAYS);
  const to = searchParams.get('to') ?? today;
  const supplierParam = searchParams.get('supplier') ?? '';
  const query = searchParams.get('q') ?? '';
  const view = parseView(searchParams.get('view'));
  const openParam = Number(searchParams.get('open') ?? '');
  const openId = Number.isInteger(openParam) && openParam > 0 ? openParam : null;

  const [finalizing, setFinalizing] = useState<WorkRecordDetail | null>(null);

  /* 조건 칸에 친 값 — [조회]를 눌러야 주소(= 걸린 조건)로 간다. 주소가 바뀌면(뒤로가기 · 다른 화면 링크) 따라간다. */
  const [draft, setDraft] = useState({ from, to, supplier: supplierParam, q: query });
  useEffect(() => {
    setDraft({ from, to, supplier: supplierParam, q: query });
  }, [from, to, supplierParam, query]);

  /* 공장 — 위 줄 사업부의 공장. 사업부로 정할 근거가 없으면 첫 공장. */
  const plants = usePlants();
  const scopedPlant = useMasterDataPlant();
  const plantId = scopedPlant.isChecking
    ? null
    : scopedPlant.plantId !== ''
      ? Number(scopedPlant.plantId)
      : (plants.data?.[0]?.plantId ?? null);
  const lists: Record<View, ReturnType<typeof useWorkRecordList>> = {
    ready: useWorkRecordList('ready', plantId, from, to),
    prog: useWorkRecordList('prog', plantId, from, to),
    final: useWorkRecordList('final', plantId, from, to),
  };

  const update = (patch: Record<string, string | null>): void => {
    const next = new URLSearchParams(searchParams);
    for (const [name, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(name);
      else next.set(name, value);
    }
    setSearchParams(next, { replace: true });
  };

  /*
   * 다른 화면이 `?open=` 만 넘기면(W-01-09 「매칭 조정」 링크) 연 입하 LOT 의 보기 · 입하일로 목록을 맞춘다 — 빠지면 다른
   * 보기 목록 위에 덮개만 열린다(G2 L4). 주소에 이미 있는 값은 건드리지 않는다.
   */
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

  const needle = query.trim().toLocaleLowerCase('ko-KR');
  const matches = (lot: WorkRecordLot): boolean =>
    (supplierParam === '' || String(lot.supplierId) === supplierParam) &&
    (needle === '' ||
      `${lot.inboundLotNo} ${lot.itemCode} ${lot.itemName}`
        .toLocaleLowerCase('ko-KR')
        .includes(needle));
  const rowsOf = (key: View): WorkRecordLot[] => (lists[key].data ?? NO_ROWS).filter(matches);

  const suppliers = [
    ...new Map(
      VIEWS.flatMap((key) => lists[key].data ?? NO_ROWS).map(
        (lot) => [lot.supplierId, lot] as const,
      ),
    ).values(),
  ].sort((left, right) => left.supplierName.localeCompare(right.supplierName, 'ko'));

  const current = lists[view];
  const rows = rowsOf(view);

  const reloadDetail = async (inboundLotId: number) => {
    void queryClient.invalidateQueries({ queryKey: workRecordKeys.lists });
    await queryClient.refetchQueries({ queryKey: workRecordKeys.detail(inboundLotId) });
    return queryClient.getQueryData<WorkRecordDetail>(workRecordKeys.detail(inboundLotId))
      ?.finalizeBlockers;
  };

  /* [조회] — 친 조건을 걸고, 같은 조건이어도 목록을 다시 받는다(그사이 들어온 입하가 보이게). */
  const search = (event?: FormEvent): void => {
    event?.preventDefault();
    update({ from: draft.from, to: draft.to, supplier: draft.supplier, q: draft.q, open: null });
    void queryClient.invalidateQueries({ queryKey: workRecordKeys.lists });
  };

  const filters = (
    <form className="filter-bar iwr-filter-bar" onSubmit={search}>
      {/* 마감 승인 대기 · 진행 · 최종 마감 — 탭이 아니라 조회 조건에서 고른다(사용자 지시 2026-12-05). 고르면 바로 바뀐다. */}
      <div className="field-cell iwr-view">
        <label className="field-label" htmlFor={viewFieldId}>
          {t.views.label}
        </label>
        <Select
          id={viewFieldId}
          value={view}
          options={VIEWS.map((key) => ({ value: key, label: viewName(key) }))}
          onChange={(value) => update({ view: value, open: null })}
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
      {/* 베트남어 placeholder 가 잘리지 않는 폭(G2 L7). */}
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

  const table = (): ReactNode => {
    if (plants.isError)
      return <LoadErrorAlert error={plants.error} onRetry={() => void plants.refetch()} />;
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (current.isError)
      return <LoadErrorAlert error={current.error} onRetry={() => void current.refetch()} />;
    if (current.isPending) return <Skeleton variant="rect" height="16rem" />;
    return (
      <LotTable
        view={view}
        rows={rows}
        emptyTitle={t.list.empty(viewName(view))}
        openId={openId}
        onOpen={(inboundLotId) => update({ open: String(inboundLotId) })}
        onClose={() => update({ open: null })}
      />
    );
  };

  return (
    <div className="iwr">
      <BoardFrame
        above={{
          label: t.filters.label,
          content: <div className="pane po-board-filter">{filters}</div>,
        }}
        list={{
          label: t.list.label,
          content: (
            <>
              <div className="po-board-list-head">
                <h2 className="pane-title">{t.list.label}</h2>
                {current.data !== undefined && (
                  <span className="po-board-list-count">
                    {messages.common.paneList.count(rows.length)}
                  </span>
                )}
              </div>
              {table()}
            </>
          ),
        }}
      />

      {openId !== null && finalizing === null && (
        <DetailPanel
          inboundLotId={openId}
          onClose={() => update({ open: null })}
          onFinalize={setFinalizing}
        />
      )}
      {finalizing !== null && (
        <FinalizeDialog
          detail={finalizing}
          onClose={() => setFinalizing(null)}
          onReload={() => reloadDetail(finalizing.inboundLotId)}
          onFinalized={(finalized) => {
            setFinalizing(null);
            void queryClient.invalidateQueries({ queryKey: workRecordKeys.all });
            // 같은 메뉴 다른 탭 · ERP 발주 화면도 함께 무효화한다(omf-all-around#388).
            invalidateInboundSiblings(queryClient);
            update({ view: 'final', open: String(finalized.inboundLotId) });
            toast.show({
              variant: 'success',
              description: t.finalizeDialog.done(finalized.inboundLotNo),
            });
          }}
        />
      )}
    </div>
  );
};
