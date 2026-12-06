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

/** 취소된 부적합 — 처분 목록에 두지 않는다(G2 L10). */
const CANCELLED_NONCONFORMANCE = 'CANCELLED';
const EMPTY_NONCONFORMANCES: Nonconformance[] = [];

/** 조회가 끝나기 전엔 `null` — 주소의 코드를 아직 판정할 수 없다. 끝나면 활성 코드 목록(빈 배열 포함). */
const settledCodes = (lookup: DispositionLookup): readonly string[] | null =>
  lookup.isLoading ? null : codeOptionsOf(lookup).map((option) => option.value);

export interface DispositionDecisionScreenProps {
  /** 검사 건에 묶이지 않은 부적합만 — OQC 탭의 「판정 의뢰」(omf-all-around#354). */
  requestOnly?: boolean;
  dispositionTypeCodes?: readonly string[];
  /** 기본 기간을 정하는 기준 날. 감지기가 실행하는 날에 결과가 좌우되지 않게 밖에서 받는다. */
  today?: Date;
  /** UTC 기준 분. 기본은 브라우저의 시간대다. */
  offsetMinutes?: number;
  /** 맨 위 줄 왼쪽에 둘 것 — OQC 탭의 「구분」 고르기. */
  leading?: ReactNode;
}

/**
 * 부적합 목록 | 부적합 처분 상자. 「부적합 처분 관리」 메뉴(W-03-10)를 없앤 뒤(omf-all-around#354) OQC 탭의 「반품」이 쓴다 —
 * 반품 부적합은 검사를 거치지 않아 검사 목록에 오를 줄이 없다. 처분 이력은 따로 두지 않고, 상태 칩 「판정 완료」로 걸러 연다.
 */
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

  /* 심각도·상태 선택지는 공통코드 조회가 채운다(G-32). 주소의 코드는 목록이 서기 전(null)엔 버리지 않는다. */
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
  /* 판정 의뢰 갈래 — 서버가 검사 건 없는 부적합만 거른다(쪽 단위 · 화면이 응답을 거르지 않는다). */
  const scoped = useCallback(
    (next: PendingListQuery | null): PendingListQuery | null =>
      next === null || !requestOnly ? next : { ...next, withoutInspectionRequestOnly: true },
    [requestOnly],
  );
  const page = readPage(searchParams);
  const size = readPageSize(searchParams);
  const selectedId = readSelectedNonconformanceId(searchParams);
  /* 항목을 골라도 목록은 그대로 둔다 — 「목록 접기」로 접는다(통일 배치 · #350). */
  const [isListCollapsed, setIsListCollapsed] = useState(false);
  /* 상세 접기(사용자 지시 2026-12-04) — 목록 접기와 함께 걸리지 않는다. */
  const [isDetailCollapsed, setIsDetailCollapsed] = useState(false);
  /* 창이 좁으면 고른 배치와 상관없이 위아래로 쌓인다(app.css) — 제목 줄 단추의 눌린 칸 · 아이콘도 그것을 따른다. */
  const fits = useSideBySideFits();
  const query = useMemo(
    () => scoped(toPendingListQuery(filters, page, zone, size)),
    [filters, page, scoped, size, zone],
  );
  /* 처음 값 — 초기화가 되돌리는 값이고, 「초기화」는 이것과 다를 때만 보인다(C-6). */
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
  /* 취소된 부적합(CANCELLED)은 목록에서 뺀다(G2 L10) — 숫자도 그만큼 덜어 행 수와 맞춘다. */
  const cancelledIn = (items: readonly Nonconformance[] | undefined): number =>
    (items ?? []).filter((item) => item.statusCode === CANCELLED_NONCONFORMANCE).length;
  /* 줄에 보이는 품목은 첫 쪽 밖이어도 이름으로(G2 L-c). */
  const items = useItemLookupFor((list.data?.items ?? []).map((item) => item.itemId));
  const uoms = useUomLookup();

  const rows = useMemo(
    () =>
      (list.data?.items ?? EMPTY_NONCONFORMANCES)
        .filter((item) => item.statusCode !== CANCELLED_NONCONFORMANCE)
        .map(toNonconformanceRow),
    [list.data],
  );
  /* 005 목록 「원천」 칸(G2 L8) — 행 모양은 그대로 두고 따로 넘긴다. */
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

  /* 목록 제목 줄 「이름 · 건수 · 목록 접기」 — 고른 것과 상관없이 늘 선다(통일 배치 · #350). */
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
    /* [좌우 | 상하] — 이 화면의 배치 값(side · stack)을 공용 단추의 값(row · column)으로 바꿔 넘긴다. */
    layout: {
      orientation: !fits || paneLayout.layout === 'stack' ? ('column' as const) : ('row' as const),
      onChange: (next: 'row' | 'column') => paneLayout.change(next === 'column' ? 'stack' : 'side'),
    },
  };
  return (
    <>
      {/* 맨 위 한 줄 — 「구분」(넘겨받으면). 상태 칩은 걷었다(사용자 지시 2026-12-04). */}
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
