import { EmptyState, Icon, Skeleton, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import {
  FilterMoreButton,
  HiddenFilterChips,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { DateRangeFields } from '../../patterns/date-range-fields';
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
 * 주소: 공장(`plant`) · 입하일(`from` · `to`) · 공급사(`supplier`) · 찾기(`q`) · 보기(`view`) · 연 입하 LOT(`open`).
 *
 * 조건은 바꾸는 즉시 적용한다(조회 · 초기화 단추가 없다). **보이는 칸은 셋이다**(C-6 · 관리웹 정리 시안 A, 2026-11-20) —
 * 입하일 · 공급사 · 품목·입하 LOT. 공장은 둘 이상일 때만 고를 수 있어 「조건 더보기」에 접고, 첫 공장이 아닌 공장을 골랐으면
 * 접혀 있는 동안 칩으로 알린다(×는 첫 공장으로 돌린다).
 */
export const InboundWorkRecordScreen = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const more = useFilterMore();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = plantToday();
  const plantParam = searchParams.get('plant') ?? '';
  const from = searchParams.get('from') ?? daysBefore(today, DEFAULT_DAYS);
  const to = searchParams.get('to') ?? today;
  const supplierParam = searchParams.get('supplier') ?? '';
  const query = searchParams.get('q') ?? '';
  const view = parseView(searchParams.get('view'));
  const openParam = Number(searchParams.get('open') ?? '');
  const openId = Number.isInteger(openParam) && openParam > 0 ? openParam : null;

  const [finalizing, setFinalizing] = useState<WorkRecordDetail | null>(null);

  const plants = usePlants();
  const plant =
    plants.data?.find((row) => String(row.plantId) === plantParam) ?? plants.data?.[0] ?? null;
  const plantId = plant?.plantId ?? null;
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
   * 다른 화면이 `?open=` 만 넘기면(W-01-09 「매칭 조정」 링크) 연 입하 LOT 의 공장 · 보기 · 입하일로 목록을 맞춘다 — 빠지면 다른 공장 ·
   * 보기 목록 위에 덮개만 열린다(G2 L4). 주소에 이미 있는 값은 건드리지 않는다.
   */
  const opened = useWorkRecordDetail(openId);
  const openedLot = opened.data;
  useEffect(() => {
    if (openedLot === undefined || openedLot.inboundLotId !== openId) return;
    const patch: Record<string, string> = {};
    if (!searchParams.has('plant')) patch.plant = String(openedLot.plantId);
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

  /* 공장을 바꾸면 공급사 · 연 입하 LOT 을 걷는다 — 다른 공장의 것이 조건에 남지 않게. */
  const changePlant = (value: string | null): void => {
    update({ plant: value, supplier: null, open: null });
  };
  const hasPlantChoice = (plants.data?.length ?? 0) > 1;
  const firstPlantId = plants.data?.[0]?.plantId ?? null;
  const hiddenChips: HiddenFilterChip<'plant'>[] =
    plant !== null && plant.plantId !== firstPlantId
      ? [
          {
            key: 'plant',
            label: t.filters.chipPlant(plant.plantName),
            removeLabel: t.filters.chipRemovePlant,
          },
        ]
      : [];

  const filters = (
    <section className="pane iwr-filters filter-field-surface" aria-label={t.filters.label}>
      <div className="iwr-filter-row">
        {/* 마감 승인 대기 · 진행 · 최종 마감 — 탭이 아니라 조회 조건에서 고른다(사용자 지시 2026-12-05). 건수는 달지 않는다. */}
        <Select
          fitValue
          aria-label={t.views.label}
          value={view}
          options={VIEWS.map((key) => ({ value: key, label: viewName(key) }))}
          onChange={(value) => update({ view: value, open: null })}
        />
        <DateRangeFields
          hideLabels
          startLabel={t.filters.periodFrom}
          endLabel={t.filters.periodTo}
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => update({ from: nextFrom, to: nextTo, open: null })}
        />
        <Select
          fitValue
          aria-label={t.filters.supplier}
          value={supplierParam}
          options={[
            { value: '', label: t.filters.supplierAll },
            ...suppliers.map((lot) => ({
              value: String(lot.supplierId),
              label: `${lot.supplierName} ${lot.supplierCode}`,
            })),
          ]}
          onChange={(value) => update({ supplier: value })}
        />
        {/* 베트남어 placeholder 가 잘리지 않는 폭(G2 L7). */}
        <div className="iwr-query">
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            fullWidth
            aria-label={t.filters.query}
            placeholder={t.filters.queryPlaceholder}
            type="search"
            value={query}
            onChange={(event) => update({ q: event.target.value })}
          />
        </div>
        {hasPlantChoice && (
          <div className="filter-actions filter-actions-end">
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        )}
      </div>
      {/* `hidden` 은 감싸는 상자에 둔다 — 줄의 display 가 속성을 덮는다. */}
      {hasPlantChoice && (
        <div id={more.id} hidden={!more.isOpen}>
          <div className="iwr-filter-row">
            <Select
              aria-label={t.filters.plant}
              value={plantId === null ? null : String(plantId)}
              options={(plants.data ?? []).map((row) => ({
                value: String(row.plantId),
                label: row.plantName,
              }))}
              onChange={changePlant}
            />
          </div>
        </div>
      )}
      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={() => {
          changePlant(null);
        }}
      />
    </section>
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
      />
    );
  };

  return (
    <div className="iwr">
      {filters}
      <section className="pane iwr-list-pane" aria-label={t.list.label}>
        <div className="po-board-list-head">
          <h2 className="pane-title">{t.list.label}</h2>
          {current.data !== undefined && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(rows.length)}
            </span>
          )}
        </div>
        {table()}
      </section>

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
