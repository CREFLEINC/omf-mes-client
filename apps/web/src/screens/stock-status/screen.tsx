import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Tabs,
  useToast,
  type TabItem,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import {
  STOCK_SCOPE_ITEM_TYPES,
  StockScopeContext,
  type StockScope,
} from '../../patterns/stock-scope';
import { DisposalBatchDialog } from '../product-disposal-request/batch-dialog';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { DiscardConfirmDialog } from '../stocktaking/discard-confirm-dialog';
import { hasAnyLineDraftValue } from '../stocktaking/line-draft';
import { usePageHub } from '../../patterns/page-hub';
import { PopoverButton } from '../../patterns/popover-button';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { Segmented } from '../../patterns/segmented';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { StockDirectRegistrationCreateDialog } from '../stock-direct-registration/create-dialog';
import { AdjustDialog, type AdjustDoneNotice, type AdjustTarget } from './adjust-dialog';
import { AdjustHistoryPane, type AdjustHistoryScope } from './adjust-history-pane';
import type { AdjustBalanceQuery } from './adjust-queries';
import { formatAsOf } from './as-of';
import { RejectedResubmitDialog } from './rejected-resubmit-dialog';
import { BalanceFilterBar } from './balance-filter-bar';
import { BalanceTable, balanceRowKey, locationLabelOf } from './balance-table';
import { useStockCodeList, useStockCodeNames } from './code-names';
import { countCellStatus, type CountCellStatus, type CountLineFilter } from './count-lines';
import { CountOpenDialog } from './count-open-dialog';
import { CountHistoryDialog } from './count-history-dialog';
import { DisposalPostAction } from './disposal-post-action';
import { DisposalResubmitAction } from './disposal-resubmit-action';
import { CountInfoSection, showsCountAdjust } from './count-info-section';
import { CountRowInput, type CountTarget } from './count-row-input';
import {
  countFilterKey,
  useAdjustableVariance,
  useCountLineSets,
  useInProgressWarehouseIds,
} from './count-queries';
import { PickEmpty } from './detail-block';
import { DisposalTab, type DisposalTabTarget } from './disposal-tab';
import {
  defaultBusinessPeriod,
  resolveBusinessPeriod,
  type BusinessPeriod,
} from './business-period';
import {
  PLACEHOLDER_INVENTORY_STATUS_CODES,
  PLACEHOLDER_OWNERSHIP_TYPE_CODES,
  PLACEHOLDER_QUALITY_STATUS_CODES,
  toCodeOptions,
} from './code-options';
import {
  EMPTY_FILTERS,
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  readFilters,
  readHistoryPage,
  readHistoryPageSize,
  readHistoryPeriod,
  readPage,
  readPageSize,
  readSelectedLotId,
  readSelectedTransaction,
  resolveFilters,
  readSortParam,
  readViewParam,
  SELECTION_KEYS,
  toBalanceFilterQuery,
  toSearchParams,
  toTransactionParam,
  type BalanceFilters,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  toReference,
  useItemNames,
  useItemOptions,
  useLocationOptions,
  useLotOptions,
  usePartnerOptions,
  useUomOptions,
  useWarehouseOptions,
  type LookupResult,
  type ReferenceSource,
} from './lookups';
import { LotDetailPane } from './lot-detail-pane';
import { LotDispositionActions, lotPendingKeys } from './lot-disposition-actions';
import { RowDetailPane } from './row-detail-pane';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import {
  balanceKeys,
  lotKeys,
  useBalanceList,
  useLotDetail,
  useTransactionDetail,
  useTransactionList,
  type BalanceListQuery,
  type TransactionListQuery,
} from './queries';
import {
  DEFAULT_HISTORY_SORT,
  defaultSortKey,
  nextHistorySortKey,
  nextSortKey,
  readHistorySortKey,
  readSortKey,
  toSortQuery,
  toSortState,
  type HistorySortKey,
  type SortKey,
} from './sort';
import { TransactionLineTable } from './transaction-line-table';
import { TransactionPane } from './transaction-pane';
import type { BalanceView, SelectOption, TransactionView } from './types';
import { readViewAxis, toGroupByQuery, VIEW_AXES, type ViewAxis } from './view-axis';
import { useStockCount } from './use-stock-count';

const t = messages.stockStatus;
const tc = messages.stocktaking.inStatus;

/*
 * 「실사」 칸(명세 1-1) — 실사 목록 상태 칸과 같은 상태 표식으로 보인다(사용자 지시 2026-12-03). 값은 그대로이고 색만 붙인다:
 * 완료 초록 · 일부 파랑 · 미실사 회색 · 입력 중(저장 안 한 줄) 주황. 실사 줄이 없는 칸(—)은 표식 없이 둔다.
 */
const countCellBadge = (
  status: 'success' | 'info' | 'idle' | 'warning',
  label: string,
): ReactNode => (
  <Chip variant="status" status={status} size="sm">
    {label}
  </Chip>
);

const countCellText = (status: CountCellStatus): ReactNode => {
  switch (status.kind) {
    case 'none':
      return tc.cell.none;
    case 'editing':
      return countCellBadge('warning', tc.cell.editing);
    case 'done':
      return countCellBadge('success', tc.cell.done);
    case 'uncounted':
      return countCellBadge('idle', tc.cell.uncounted);
    case 'partial':
      return countCellBadge('info', tc.cell.partial(status.counted, status.total));
  }
};

/** 상세 박스 탭 — 정보 · (LOT별만) 수불 이력 · 조정 이력(omf-all-around#394 · 재고조정 권한이 있을 때만). */
type DetailTab = 'info' | 'history' | 'adjust' | 'disposal';

/** 참조가 매 렌더 새로 만들어지면 이 값을 의존성에 둔 계산이 멈추지 않는다. */
const EMPTY_ROWS: BalanceView[] = [];
const EMPTY_TRANSACTIONS: TransactionView[] = [];

/**
 * 참조 목록을 선택지로 옮긴다.
 *
 * **미사용 값을 빼지 않고 표식만 붙인다.** 참조를 `includeInactive=true`로 받는 이유는
 * 미사용 값을 참조하는 과거 재고의 이름을 풀기 위해서인데, 그 재고를 **조건으로 찾으려면**
 * 선택지에도 있어야 한다. 표식은 저장소 관례를 따른다(W-CO-02의 「(미사용)」).
 *
 * **표 칸에는 붙이지 않는다** — `ReferenceState`가 사용 여부를 나르지 않고, 표는 그 값의
 * 이름만 말하면 된다. 표식이 필요한 자리는 「고를 때」다.
 */
const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

/** 조건 문자열을 참조 조회에 쓸 번호로 옮긴다. 비어 있으면 그 참조를 부르지 않는다. */
const toLookupId = (value: string): number | null => (value === '' ? null : Number(value));

/**
 * W-01-07 컨테이너 — **묶는 축을 바꿔 가며 보는 목록**이다.
 *
 * 조회 전용이라 편집 폼이 없다. 배치는 상하 1단이다(작업 1 기준) — 조건 줄 + 보기 탭 + 잔액 표.
 * 조회 조건·보기·정렬·쪽은 전부 주소가 소유한다 — 새로고침·뒤로가기·공유가 같은 결과를 낸다.
 *
 * **W-01-09(`inbound-schedule`)의 골격을 따르되 세 가지가 정반대다.** 베끼면 틀린다:
 *
 * | | W-01-09 | 이 화면 |
 * | --- | --- | --- |
 * | 조건 | 하나도 없어도 조회한다 | **창고가 필수다** — 없으면 요청이 0회 |
 * | 정렬 | 표가 현재 쪽 안에서 정렬한다 | **서버가 전체를 정렬**하고 정렬 변경이 쪽을 되돌린다 |
 * | 참조 | 넷을 조건 없이 늘 부른다 | **둘이 조건에 매달린다**(위치←창고, LOT←품목+보기) |
 */
export interface StockStatusScreenProps {
  /**
   * 메뉴 범위 — 자재 재고 관리 · 제품 재고 관리가 같은 화면을 범위만 달리해 연다(omf-all-around#375).
   * 없으면 범위로 거르지 않고 재등록 · 폐기 요청 단추도 세우지 않는다(종전 화면과 같다).
   */
  scope?: StockScope;
  /**
   * 「폐기」 탭 · [일괄 폐기]를 세우는가(omf-all-around#395) — 없앤 「폐기 처리」 탭의 화면 권한. 주소 연결부
   * (`StockStatusRoute`)가 세션으로 정해 넘긴다. 없으면 세우지 않는다(종전 화면과 같다).
   */
  canDisposal?: boolean;
  /** [재고 직접 등록] 팝업을 열 수 있는가 — 세션 권한으로 `StockStatusRoute` 가 정한다(omf-all-around#400). */
  canDirectRegistration?: boolean;
}

/** 옛 「폐기 처리」 주소가 넘겨 주는 표시 — 있으면 [일괄 폐기] 팝업을 띄우고 주소에서 지운다(omf-all-around#395). */
const DISPOSAL_POPUP_KEY = 'disposal';

/** 옛 「재고 직접 등록」 주소가 넘겨 주는 표시 — 있으면 [재고 직접 등록] 창을 띄우고 주소에서 지운다(omf-all-around#400). */
const DIRECT_REGISTRATION_POPUP_KEY = 'direct';

/**
 * 메뉴 범위를 화면 전체에 건다 — 실사 조회(진행 중 실사 · 실사 목록 · 개시)가 범위의 품목 유형으로 거른다(omf-all-around#393).
 * 화면 몸통의 훅도 범위를 읽어야 해서 몸통 바깥에서 감싼다.
 */
export const StockStatusScreen = (props: StockStatusScreenProps) => (
  <StockScopeContext.Provider value={props.scope ?? null}>
    <StockStatusBody {...props} />
  </StockScopeContext.Provider>
);

const StockStatusBody = ({
  scope,
  canDisposal: isDisposalAllowed = false,
  canDirectRegistration: isDirectRegistrationAllowed = false,
}: StockStatusScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  /*
   * [재고 직접 등록](omf-all-around#400) — 자재 · 제품 두 메뉴의 현황 관리에 둔다. 권한이 없으면 단추를 세우지 않고,
   * 범위가 없는 화면(종전 화면 · 시험)에도 두지 않는다.
   */
  const canDirectRegistration = scope !== undefined && isDirectRegistrationAllowed;
  const [isDirectRegistrationOpen, setIsDirectRegistrationOpen] = useState(false);
  /* [반려 건 재상신] — 이 화면 기능(재고 직접 등록 · 재고조정 · 폐기)의 반려 건을 한 창에서 다시 올린다(omf-all-around#400). */
  const [isRejectedOpen, setIsRejectedOpen] = useState(false);
  useEffect(() => {
    if (searchParams.get(DIRECT_REGISTRATION_POPUP_KEY) !== 'open') return;
    const next = new URLSearchParams(searchParams);
    next.delete(DIRECT_REGISTRATION_POPUP_KEY);
    setSearchParams(next, { replace: true });
    if (canDirectRegistration) setIsDirectRegistrationOpen(true);
  }, [searchParams, setSearchParams, canDirectRegistration]);
  const hub = usePageHub();
  /* 품질 상태 · 재고 상태 · 소유 구분은 서버 코드 목록의 이름으로 보인다(omf-all-around#360). */
  const codeNames = useStockCodeNames();
  const codeList = useStockCodeList();
  /*
   * LOT별 보기의 목록 | 상세 — 다른 목록 · 상세 화면과 같은 공용 분할(가운데 폭 막대 · 상하 배치의 높이 막대 ·
   * [좌우 | 상하] 배치 단추 · 목록 접기 · #360). 다른 두 보기는 상세가 없어 종전처럼 목록 한 칸이다.
   * 감싸는 상자와 목록 상자는 보기와 상관없이 같은 자리에 둔다 — 보기를 바꿔도 조회 조건 줄이 다시 그려지지 않는다.
   */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:stock-status:split', 0.5);
  const layout = useSplitOrientation('omf-mes:stock-status:split-orientation');
  const isStacked = layout.orientation === 'column';
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  /**
   * **주소 키의 수명 — 무엇이 바뀔 때 무엇을 비우는가.**
   *
   * 이 화면 최대의 위험 자리다. 「비운다」와 「비우지 않는다」를 이 표 한 곳에 모은다 —
   * 규칙이 흩어지면 한쪽만 고쳐져 비대칭이 생긴다(보기를 바꾸면 선택이 풀리는데 쪽을 옮기면
   * 안 풀리는 식).
   *
   * | # | 조작 | `view` | 조건 8종 | `sort` | `page` | `sel` | `hfrom`·`hto` | `hpage` | `tx` | 조건 줄 초안 |
   * | :-: | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
   * | 1 | **보기 전환** | 바뀐다 | **유지** | **보기 기본값으로** | **첫 쪽** | **비운다** | 비운다 | 비운다 | 비운다 | **유지** |
   * | 2 | 조건 변경·조회 | 유지 | 바뀐다 | 유지 | **첫 쪽** | **비운다** | 비운다 | 비운다 | 비운다 | (적용됨) |
   * | 3 | 초기화 | 유지 | **비운다**(창고 포함) | **비운다** | 첫 쪽 | 비운다 | 비운다 | 비운다 | 비운다 | 비운다 |
   * | 4 | 정렬 열 변경·해제 | 유지 | 유지 | 바뀐다 | **첫 쪽** | **비운다** | 비운다 | 비운다 | 비운다 | 유지 |
   * | 5 | 쪽 이동 | 유지 | 유지 | 유지 | 옮긴 쪽 | **비운다** | 비운다 | 비운다 | 비운다 | 유지 |
   * | 6 | LOT 고르기·해제 | 유지 | 유지 | 유지 | **유지** | 넣고 뺀다 | **기본 1개월로 채운다** | 첫 쪽 | 비운다 | 유지 |
   * | 7 | 갱신 결과에 고른 LOT 없음 | 유지 | 유지 | 유지 | 유지 | **비운다** | 비운다 | 비운다 | 비운다 | 유지 |
   * | 8 | **새로고침**(재조회) | 유지 | 유지 | 유지 | 유지 | **유지** | **유지** | **유지** | **유지** | 유지 |
   * | 9 | 이력 기간 변경·조회 | 유지 | 유지 | 유지 | 유지 | 유지 | 바뀐다 | **첫 쪽** | **비운다** | (적용됨) |
   * | 10 | 거래 고르기·해제 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 넣고 뺀다 | 유지 |
   * | 11 | **이력 쪽 이동** | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 옮긴 쪽 | **비운다** | 유지 |
   * | 12 | 상세 탭 바꾸기 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 |
   * | 13 | 실사 정보의 진행 중 실사 고르기 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 |
   * | 14 | 실사 개시 성공 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 | 유지 |
   *
   * **실사는 주소에 없다**(omf-all-around#393 · 사용자 지시 2026-12-03). 왼쪽 「실사」 칸 · 정보 탭 「실사 정보」는 그 창고의
   * **진행 중 실사 중 가장 최근 것**을 쓰고, 지난 실사는 [실사 이력] 창에서 조회만 한다. 옛 주소의 `ct` · `dtab`은 읽지
   * 않는다(정보 탭으로 열고, 주소를 다시 지을 때 떨어진다). 실사 입력(초안)은 대상이 바뀌는 조작 전에 버리기 확인을 받는다.
   *
   * **왜 이렇게 정했는가**
   *
   * - **1행의 `sort`가 「유지」가 아닌 이유**: 정렬 열은 보기마다 있고 없다. 위치별 보기의
   *   `locationCode` 정렬을 품목별로 가져가면 계약은 받지만 표에 그 열이 없어 **정렬 표시가
   *   어디에도 나타나지 않는 상태**가 된다.
   * - **1행의 조건이 「유지」인 이유**: 계약 실측상 조건 전부가 세 `groupBy` 값에서 동일하게
   *   받아들여진다. 축을 바꿨다고 조건을 버리면 사용자가 방금 좁힌 범위가 사라진다.
   * - **4행이 첫 쪽으로 되돌아가는 이유**: 이 화면의 정렬은 **서버 정렬**이라 전체 순서가 바뀐다
   *   (W-01-09와 반대다 — 그쪽은 쪽 안 정렬이라 쪽을 건드리지 않았다). 3쪽의 뜻이 달라진다.
   * - **3행의 `sort`가 1행과 다른 이유**(검증 1회차 F2로 정정): 초기화는 **첫 진입과 같은
   *   상태로 되돌리는 것**이다. 보기 기본 열을 주소에 써 넣으면 첫 진입으로는 만들 수 없는
   *   상태가 생기고, 창고가 비어 **요청이 0회인 표**에 「정렬됨」이 보조기술로 읽힌다.
   *   「기본값은 주소에 적지 않는다」는 `filters.ts`의 자기 규칙과도 어긋난다.
   *   1행(보기 전환)은 정정 대상이 아니다 — 그쪽은 조회가 이어지고, 열이 없는 정렬을
   *   끌고 가지 않기 위해 그 보기의 기본 열이 필요하다.
   * - **8행이 아무것도 비우지 않는 이유**: 새로고침은 **같은 조회를 다시 하는 것**이다.
   *   무언가를 비우면 새로고침이 조건 변경으로 둔갑한다.
   * - **9·11행이 `tx`를 비우는 이유**: 고른 거래는 지금 보고 있는 이력 목록의 한 줄이다.
   *   기간이나 쪽이 바뀌면 그 줄이 목록에 없을 수 있는데, 남겨 두면 아래 라인 표가
   *   **위에 보이지 않는 거래**를 가리킨 채 열려 있다.
   * - **11행이 이 표의 열한째 줄인 이유**: 이력 쪽은 잔액 쪽(`page`)과 **다른 조회**라
   *   따로 센다. 조작이 하나 늘었으므로 규칙을 정하기 전에 이 표에 줄부터 더했다 —
   *   그것이 이 표가 지시하는 순서다.
   *
   * **구현 규칙 둘** — 이 둘이 표를 코드로 지킨다.
   *
   * 1. `toSearchParams(view, filters, sort, page)`가 **`SELECTION_KEYS`의 다섯을 만들지 않는다.**
   *    1~5행이 함께 지켜진다. 고르는 쪽만 덧붙인다.
   * 2. 7행은 **고른 식별자에 묶인 effect 한 곳**이 한다. 클릭 핸들러에 두면
   *    뒤로가기·앞으로가기·주소 직접 편집이 통째로 샌다.
   *
   * **비우는 자리는 이 표의 줄뿐이고, 새 조작이 생기면 이 표에 행을 먼저 더한다.**
   */
  /*
   * **주소가 바뀔 때만 새 참조를 만든다.** 렌더마다 새 객체를 만들면 내용이 같아도 참조가 달라,
   * 이 값을 되돌림 기준으로 삼는 조건 줄이 **부모가 다시 그려질 때마다** 입력을 덮어쓴다(#43).
   * 조회 응답이 도착하는 순간(대기 → 성공)이 실제로 그 자리이며, 사용자에게는
   * 「고르던 값이 갑자기 사라졌다」로 나타난다. `searchParams`는 주소가 바뀔 때만 새 참조다.
   */
  /*
   * **읽으면서 뜻을 잃은 종속 조건을 걷어낸다**(`resolveFilters`) — 부모가 빠진 LOT·위치는
   * 요청에도 칩에도 남지 않는다. 보기를 조건에서 파생시키는 것과 같은 갈래다.
   */
  const filters = useMemo<BalanceFilters>(
    () => resolveFilters(readFilters(searchParams)),
    [searchParams],
  );

  const warehouseId = toLookupId(filters.warehouse);
  const itemId = toLookupId(filters.item);

  /*
   * LOT별 보기는 품목 없이도 연다(omf-all-around#379) — 잔액 응답이 LOT 번호(`lotNo`)를 주므로
   * 품목으로 LOT 이름을 풀 범위를 정할 필요가 없다.
   */
  const view = readViewAxis(readViewParam(searchParams));
  const sortKey = readSortKey(readSortParam(searchParams), view);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);

  /*
   * **고른 LOT도 읽는 자리에서 뜻을 판정한다**(`resolveFilters`와 같은 갈래).
   * 가리킬 줄이 있으려면 **둘 다** 있어야 한다.
   *
   * - **LOT별 보기여야 한다.** 다른 보기의 줄은 LOT을 가리키지 않는다 — 그러지 않으면
   *   `?view=item&sel=…` 주소에서 화면에 없는 LOT의 상세를 한 번 부르고 나서 지운다.
   * - **창고가 있어야 한다.** 없으면 목록 요청이 0회라(결정 5) 고른 줄이 **영영 오지 않는다** —
   *   상세만 한 번 부르고 구획이 스켈레톤에 갇히며, 정리 effect는 목록 응답이 없어 돌아서므로
   *   `sel`도 지워지지 않는다. 회복은 창고를 고르는 순간 자동으로 일어나지만, 그때까지
   *   화면이 오지 않을 것을 기다리는 표기를 낸다.
   *
   * 두 잣대 모두 이 화면이 이미 쓰는 형태다 — `?wh=0`·`sel=0`을 버리는 것과 같은 갈래다.
   *
   * **주소는 고쳐 쓰지 않는다.** 보기·창고를 되돌리면 그 선택이 되살아나야 하고, 조회·보기 전환은
   * `toSearchParams`가 `sel`을 만들지 않으므로 어긋남이 쌓이지 않는다.
   */
  const selectedLotId =
    view === 'lot' && warehouseId !== null ? readSelectedLotId(searchParams) : null;

  /*
   * **창고를 고르기 전에는 조회하지 않는다**(계획 결정 5). 계약은 「창고·품목·LOT 중 적어도
   * 하나」를 요구하지만 이 화면은 그보다 좁게 창고를 필수로 둔다 —
   * **창고 필수는 이 화면의 규칙이지 계약의 규칙이 아니다.** 현장 단말(M-01-04)은 LOT만 들고
   * 같은 API로 들어오므로, 다음 화면이 이 코드를 보고 계약을 잘못 읽지 않게 여기에 적어 둔다.
   */
  /*
   * 005 FR-035 — **입하 LOT 번호 조건도 범위다.** 계약이 입하 LOT(`inboundLotNo`)을 창고 · 품목 · LOT 과 같은
   * 범위 조건으로 인정해, 창고 없이 그것만으로 조회한다(범위 안내 없음 — screens/W-01-07.md).
   */
  const filterQuery = toBalanceFilterQuery(filters);
  const scopeQuery =
    warehouseId !== null
      ? { warehouseId }
      : filterQuery.inboundLotNo !== undefined
        ? { inboundLotNo: filterQuery.inboundLotNo }
        : null;
  const listQuery: BalanceListQuery | null =
    scopeQuery === null
      ? null
      : {
          ...toGroupByQuery(view),
          ...filterQuery,
          ...toSortQuery(sortKey),
          ...scopeQuery,
          ...(page > 1 ? { page } : {}),
          ...(pageSize === PAGE_SIZE ? {} : { size: pageSize }),
          ...(scope === undefined ? {} : { itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]] }),
        };

  const list = useBalanceList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;

  /*
   * 품목별 · 위치별에서 고른 줄(omf-all-around#375) — [재등록] · [폐기 요청]이 그 줄의 창고 · 품목으로 처리 대기 판정을
   * 찾는다. 주소에 두지 않는다(화면 안의 잠깐 고름). 지금 목록에 없는 줄이면 고르지 않은 것으로 본다.
   */
  const [pickedRowKey, setPickedRowKey] = useState<string | null>(null);
  /* LOT별 아래 구획의 탭 — LOT 정보 · 수불 이력(사용자 지시 2026-12-02). 고른 LOT 이 바뀌어도 보던 탭을 둔다. */
  /* 주소가 이력 기간 · 고른 거래를 담고 있으면(공유 · 새로고침) 수불 이력 탭으로 연다. */
  const [detailTab, setDetailTab] = useState<DetailTab>(() =>
    searchParams.has(SELECTION_KEYS.historyFrom) || searchParams.has(SELECTION_KEYS.transaction)
      ? 'history'
      : 'info',
  );

  /*
   * [일괄 폐기](omf-all-around#395) — 없앤 「폐기 처리」 탭의 권한을 그대로 본다(두 범위 모두 현황 관리 탭의 권한 ·
   * `StockStatusRoute`). 권한이 없으면 단추와 「폐기」 탭을 세우지 않는다. 옛 주소는 `?disposal=open` 으로 넘어와 팝업을 바로 띄운다.
   */
  const queryClient = useQueryClient();
  const canDisposal = scope !== undefined && isDisposalAllowed;
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  useEffect(() => {
    if (searchParams.get(DISPOSAL_POPUP_KEY) !== 'open') return;
    /* 권한이 없으면 주소로 와도 팝업을 띄우지 않는다(리뷰 #1874) — 표지는 지운다. */
    if (canDisposal) setIsBatchOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete(DISPOSAL_POPUP_KEY);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canDisposal]);
  /* 폐기 요청 · 상신 · 출고 뒤 — 잔액 목록 · 상세 박스 · 처리 대기 판정을 다시 부른다(명세 7장). */
  const refreshAfterDisposal = (): void => {
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotPendingKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotKeys.detail(selectedLotId) });
  };
  const pickedRow =
    view === 'lot' ? null : (rows.find((row) => balanceRowKey(row) === pickedRowKey) ?? null);
  const pickedTarget =
    pickedRow === null || (pickedRow.warehouseId ?? warehouseId) === null
      ? null
      : { warehouseId: (pickedRow.warehouseId ?? warehouseId) as number, itemId: pickedRow.itemId };
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  /**
   * 고른 줄. **목록 응답에서 찾는다** — 상세 구획의 수량 다섯이 이 줄에서 온다.
   * 계약의 LOT 상세는 만들어질 때의 초기 수량만 갖고, 지금 남은 양은 잔액 응답이 나른다.
   */
  const selectedRow = rows.find((row) => row.lotId === selectedLotId) ?? null;

  const lotDetail = useLotDetail(selectedLotId);

  /*
   * 현황 관리 안의 재고실사(omf-all-around#393). 재고실사 권한(W-01-04)은 폐지했다 — 현황 관리를 열 수 있으면
   * 「실사」 칸 · 정보 탭의 실사 정보 · 실사 입력 · [실사 이력] 창을 본다. 실사 개시 · 저장 · 마감은 현황 관리 권한 W-01-07이
   * 있을 때만이다(`canCountWrite`). 메뉴 범위가 없는 화면
   * (범위 없이 그린 단위 시험)에서는 서지 않는다.
   */
  const canCount = scope !== undefined;
  const count = useStockCount({
    enabled: canCount,
    warehouseId,
  });
  /*
   * 줄을 고르면 정보 탭(재고 정보 · LOT 정보)이 열린다 — 그 줄의 조작([실사 입력] 등)이 모두 거기 있다(사용자 지시 2026-12-03).
   */
  const [isOpenDialogVisible, setOpenDialogVisible] = useState(false);
  /* [실사 이력] 창 — 조회 조건에 창고가 걸렸을 때만 연다(주소에 적지 않는다 · 사용자 지시 2026-12-03). */
  const [isHistoryDialogVisible, setHistoryDialogVisible] = useState(false);
  /*
   * 메뉴 범위의 진행 중 실사(모든 창고 · 모든 쪽) — [실사 개시] 창의 창고 선택지와 블라인드 가림이 함께 쓴다.
   * 블라인드 실사가 진행 중인 창고의 줄은 **조회 조건의 창고와 상관없이** 수량을 가린다(명세 2장 · PR #1881 리뷰).
   * 판정 전 · 실패면 가리는 쪽이다 — 실패는 위에 다시 읽기 배너를 낸다.
   */
  const inProgressWarehouses = useInProgressWarehouseIds(canCount);
  const blindWarehouses = inProgressWarehouses.data?.blind;
  /*
   * 창고 칸이 빈 줄(품목별 · LOT별에서 여러 창고를 접은 줄)은 어느 창고 것인지 모르므로, 블라인드 실사가 하나라도 진행 중일
   * 때만 가린다. 진행 중 실사를 읽기 전 · 못 읽었을 때는 모든 줄을 가린다.
   */
  const isWarehouseBlind = (rowWarehouseId: number | null): boolean =>
    canCount &&
    (blindWarehouses === undefined ||
      (rowWarehouseId === null ? blindWarehouses.size > 0 : blindWarehouses.has(rowWarehouseId)));
  /* [일괄 폐기]는 여러 창고의 LOT을 고르는 창이라 범위 안에 블라인드 실사가 하나라도 진행 중이면 세우지 않는다. */
  const isAnyBlind = canCount && (blindWarehouses === undefined || blindWarehouses.size > 0);
  /* 상세(정보 탭 · 이력 탭 · 줄 조작)는 고른 줄 창고의 블라인드 여부를 따른다. */
  const detailWarehouseId =
    view === 'lot' ? (selectedRow?.warehouseId ?? null) : (pickedTarget?.warehouseId ?? null);
  const hideQuantities =
    isWarehouseBlind(detailWarehouseId) ||
    (canCount && detailWarehouseId === warehouseId && count.column.isBlind);
  const toast = useToast();

  /*
   * 저장하지 않은 실사 입력이 있으면 대상이 바뀌는 조작 전에 버릴지 묻는다(부록 A — 줄 · 실사 · 창고 · 탭 · 보기).
   * 버리면 입력을 비우고 조작을 이어 간다. 입력이 없으면 곧바로 한다.
   */
  const discardConfirm = useDeselectConfirm((props) => <DiscardConfirmDialog {...props} />);
  const guardDrafts = (action: () => void): void => {
    discardConfirm.request(hasAnyLineDraftValue(count.drafts), () => {
      count.clearDrafts();
      action();
    });
  };

  /*
   * 재고조정(omf-all-around#394) — 재고조정 탭을 없애고 여기서 조정한다. 권한 설정에서도 재고조정 화면을 뺐다(사용자 결정
   * 2026-12-03) — 이 화면을 볼 수 있으면 [재고조정] · 조정 이력 탭도 쓴다. 메뉴 범위가 없으면 세우지 않는다.
   */
  const canAdjust = scope !== undefined;
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustNotice, setAdjustNotice] = useState<AdjustDoneNotice | null>(null);
  const [adjustFocus, setAdjustFocus] = useState<{
    inventoryAdjustmentId: number;
    inventoryAdjustmentNo: string;
  } | null>(null);

  /*
   * **이력의 기간·쪽·고른 거래도 읽는 자리에서 판정한다**(`selectedLotId`와 같은 갈래).
   * 셋 다 **고른 LOT에 매달린 값**이라, LOT이 없으면 가리킬 대상이 없다 —
   * 판정을 여기 두지 않으면 `?hfrom=…&tx=…`만 남은 주소에서 이력과 라인을 한 번씩 부르고
   * 나서 구획도 없이 버린다(사용자에게는 아무 일도 없는데 요청만 는다).
   *
   * **기간은 걸러 내지 않고 그대로 읽는다.** 성한지는 `business-period.ts`가 한 곳에서
   * 정하고 그 판정이 곧 사용자에게 낼 사유가 된다 — 여기서 지우면 「왜 조회가 안 되는가」를
   * 말할 근거가 사라진다.
   */
  const historyPeriod = readHistoryPeriod(searchParams);
  const historyPage = readHistoryPage(searchParams);
  const historyPageSize = readHistoryPageSize(searchParams);
  const historySort = readHistorySortKey(searchParams.get(SELECTION_KEYS.historySort));
  const resolvedPeriod = resolveBusinessPeriod(historyPeriod);

  /**
   * 이력 구획이 서는 자리 — **고른 LOT과 그 LOT을 찾은 창고가 함께** 있어야 한다.
   *
   * 창고는 `selectedLotId`가 이미 보장하지만(위 판정), 라인 표가 **위치 이름을 풀 수 있는
   * 범위**로 창고 번호를 쓴다. 둘을 한 값으로 묶어 두면 그 번호를 「없을 수도 있는 값」으로
   * 다시 다루지 않아도 되고, 없을 때의 자리표시 번호를 지어낼 일도 없다.
   */
  const historyScope =
    selectedLotId !== null && warehouseId !== null ? { lotId: selectedLotId, warehouseId } : null;

  const historyQuery: TransactionListQuery | null =
    historyScope === null || resolvedPeriod.kind === 'blocked'
      ? null
      : {
          ...resolvedPeriod.query,
          lotId: historyScope.lotId,
          ...(historyPage > 1 ? { page: historyPage } : {}),
          ...(historyPageSize === PAGE_SIZE ? {} : { size: historyPageSize }),
          ...(historySort === DEFAULT_HISTORY_SORT ? {} : { sort: historySort }),
        };

  const history = useTransactionList(historyQuery);
  const historyRows = history.data?.items ?? EMPTY_TRANSACTIONS;
  const historyPageView = toPageView(
    history.data?.page ?? { page: historyPage, size: 0, total: 0 },
    historyRows.length,
  );

  /*
   * 고른 거래. **이력 조회가 성립할 때만 뜻이 있다** — 기간이 없으면 위 목록이 비어 있어
   * 라인 표만 홀로 열린 상태가 된다.
   *
   * **잣대는 「성립하는가」이지 「성공했는가」가 아니다.** 실패는 `historyQuery`를 비우지
   * 않으므로 이력이 실패한 동안에도 고른 거래의 라인은 조회된다. 일부러 그렇게 둔다 —
   *
   * - `tx`는 **사용자가 실제로 고른 거래**다. 주소에만 남은 지어낸 값이 아니다.
   * - 이력이 회복되면 그 사이 받아 둔 상세가 **캐시로 쓰여** 왕복이 준다. 멎게 하면 회복할
   *   때마다 왕복을 다시 친다.
   * - 잘못된 자료가 보이지 않는다 — 기간·쪽이 바뀌면 `tx`가 비므로(수명 표 9·11행)
   *   보이지 않는 거래를 가리킨 채 열리는 상태가 생기지 않는다.
   * - **같은 화면의 위 구획이 이미 그 형태다** — 잔액 목록이 실패해도 LOT 상세는 조회된다.
   *
   * 위 문단의 「부르고 나서 구획도 없이 버린다」는 **성립하지 않는 조회**를 가리킨다 —
   * 기간이나 LOT이 없으면 그 요청은 영영 쓰이지 않는다. 실패한 조회는 다시 성공할 수 있어
   * 성격이 다르다. 두 갈래가 달리 동작하는 이유가 이것이고, 이 문단이 그 근거다.
   */
  const selectedTransaction = historyQuery === null ? null : readSelectedTransaction(searchParams);
  const transactionDetail = useTransactionDetail(selectedTransaction);

  /*
   * **기준 시각은 응답이 도착한 시각이다.** 렌더 시각을 쓰면 아무것도 안 했는데 시각이
   * 계속 바뀌어, 사용자가 자료가 갱신되고 있다고 읽는다.
   *
   * 이 값은 표기만이 아니라 **유효기한 판정의 「오늘」**이기도 하다(아래 `detailPane`) —
   * 화면이 스스로를 「조회 시점 스냅샷」이라 말했으므로 그 안의 판정도 같은 시각을 봐야 한다.
   * 렌더 시각을 따로 쓰면 머리글은 어제 시각을 말하는데 표식만 오늘로 갈린다.
   */
  const asOf = formatAsOf(list.data === undefined ? null : list.dataUpdatedAt);

  const warehouses = useWarehouseOptions();
  /* 매달림은 `enabled`로만 표현한다 — 화면이 조건을 다시 계산하면 두 곳이 어긋난다. */
  const locations = useLocationOptions(warehouseId);
  /* 「폐기」 탭(위치별)의 위치 칸 — 전표 줄의 출발 위치를 이 창고의 위치 이름으로 푼다. */
  const locationNameOf = (locationId: number): string =>
    describeReference(toReference(locations, locationId));
  /*
   * 조건 줄에서 **고르는 중인** 창고(omf-all-around#270). 위치 선택지는 이 창고로 채운다 — 안내가
   * 「창고를 고르면 위치 선택지가 채워집니다」인데 [조회]를 눌러야 채워지면 위치가 없는 것으로 읽힌다.
   * 조회 결과·칩 이름은 지금처럼 주소에 적용된 창고(`locations`)를 쓴다. 주소가 바뀌면 그 값으로 되돌린다.
   */
  const [draftWarehouse, setDraftWarehouse] = useState(filters.warehouse);
  useEffect(() => {
    setDraftWarehouse(filters.warehouse);
  }, [filters.warehouse]);
  const draftWarehouseId = toLookupId(draftWarehouse);
  const draftLocations = useLocationOptions(draftWarehouseId);
  const items = useItemOptions();
  /*
   * 수불 라인 · 품목 조건 칩의 품목 이름은 **번호마다 상세로 푼다.** 선택칸 목록은 한 쪽만 받아, 품목이 많은
   * 곳에서는 「알 수 없음」이 된다(PICK-ISSUE-01 D2). 잔액 표의 품목 칸은 응답의 품목코드 · 품목명을 그대로
   * 그려 여기서 부르지 않는다(omf-all-around#379).
   */
  const shownItemIds = useMemo(
    () => [
      ...(transactionDetail.data?.lines ?? []).map((line) => line.itemId),
      /* 품목 조건 칩도 — 선택칸은 쪽으로 받아 고른 품목이 첫 쪽 목록에 없을 수 있다. */
      ...(itemId === null ? [] : [itemId]),
    ],
    [transactionDetail.data, itemId],
  );
  const itemNames = useItemNames(shownItemIds);
  /*
   * **LOT 이름을 내는 자리가 있으면 부른다.** 「쓰지 않으면 부르지 않는다」의 뒷면이며,
   * 한쪽만 지키면 부르지 않는 참조의 이름을 「알 수 없음」으로 확정 표시하게 된다.
   * 자리는 둘이다 — LOT별 보기의 수불 이력 라인 LOT 칸, 그리고 **보기와 무관한 LOT 조건 칩**.
   * 잔액 표의 LOT 칸은 응답의 `lotNo`를 바로 그려 이 목록을 쓰지 않는다(omf-all-around#379).
   */
  const isLotNameShown = view === 'lot' || filters.lot !== '';
  const lots = useLotOptions(itemId, isLotNameShown);
  /*
   * 수불 이력 라인의 LOT 이름 — 품목 LOT 목록에 **LOT별 목록 줄의 번호(`lotNo`)를 더한다**. 품목 없이 연
   * LOT별 보기(omf-all-around#379)에서는 품목 LOT 목록을 부르지 않으므로, 고른 LOT의 이력 라인이
   * 「알 수 없음」이 되지 않게 목록 줄이 아는 번호로 채운다.
   */
  const lineLots: ReferenceSource = {
    entries: [
      ...lots.entries,
      ...rows.flatMap((row) =>
        row.lotId === null || row.lotNo === null
          ? []
          : [{ value: String(row.lotId), label: row.lotNo, isActive: true }],
      ),
    ],
    isError: lots.isError,
    isLoading: lots.isLoading,
  };
  const uoms = useUomOptions();
  const partners = usePartnerOptions();

  /**
   * 조건을 주소에 반영한다. 주소가 정본이라 조회는 주소가 바뀐 결과로 일어난다.
   *
   * **주소 갱신은 한 번이다** — 조건과 쪽을 따로 갱신하면 뒤로가기 기록이 두 칸 늘어
   * 사용자가 뒤로 눌렀는데 같은 자리로 돌아온 것처럼 보인다.
   */
  const apply = (
    nextView: ViewAxis,
    nextFilters: BalanceFilters,
    nextSort: SortKey | null,
    nextPage = 1,
    nextSize = pageSize,
  ): void => {
    const next = toSearchParams(nextView, nextFilters, nextSort, nextPage, nextSize);

    guardDrafts(() => {
      setSearchParams(next);
    });
  };

  /**
   * 보기 전환(수명 표 1행).
   *
   * 조건은 그대로 두고 **정렬을 그 보기의 기본값으로, 쪽을 첫 쪽으로** 되돌린다.
   * `toSearchParams`가 `sel`을 만들지 않으므로 고른 LOT도 함께 풀린다(작업 2).
   */
  const changeView = (nextValue: string): void => {
    const nextView = readViewAxis(nextValue);

    if (nextView === view) return;

    apply(nextView, filters, defaultSortKey(nextView));
  };

  /**
   * 정렬 열 변경·해제(수명 표 4행).
   *
   * **첫 쪽으로 되돌린다** — 서버가 전체 결과를 다시 정렬해 쪽을 나누므로 지금 쪽 번호의 뜻이
   * 달라진다. 그대로 두면 사용자가 보던 것과 무관한 행이 온다.
   */
  const changeSort = (next: Parameters<typeof nextSortKey>[1]): void => {
    apply(view, filters, nextSortKey(sortKey, next, view));
  };

  /**
   * LOT 고르기·해제(수명 표 6행).
   *
   * **보이는 줄을 바꾸지 않는다** — 조건·보기·정렬·쪽을 그대로 두고 `sel`만 넣고 뺀다.
   * 고를 때 첫 쪽으로 튀면 사용자가 3쪽에서 고른 LOT의 상세를 보는 동안 목록은 1쪽이 된다.
   */
  const toggleSelectLot = (lotId: number): void => {
    const next = toSearchParams(view, filters, sortKey, page, pageSize);

    if (lotId !== selectedLotId) {
      next.set(SELECTION_KEYS.lot, String(lotId));

      /*
       * **이력 기간을 함께 채운다**(수명 표 6행). 영업일 범위 없이는 수불 이력을 부를 수
       * 없으므로(계획 결정 14), 비워 두면 LOT을 고를 때마다 사용자가 두 칸을 채워야 한다.
       *
       * 「오늘」은 여기서 정한다 — 기본 기간을 만드는 함수를 순수하게 두어야 테스트가
       * 실행 환경의 시각을 검사하지 않는다.
       */
      const period = defaultBusinessPeriod(new Date());

      next.set(SELECTION_KEYS.historyFrom, period.from);
      next.set(SELECTION_KEYS.historyTo, period.to);
    }

    guardDrafts(() => {
      setSearchParams(next);
    });
  };

  /**
   * 이력 조건을 주소에 반영한다(수명 표 9행).
   *
   * **고른 거래를 비운다** — 기간이 바뀌면 그 거래가 새 목록에 없을 수 있는데, 남기면
   * 아래 라인 표가 위에 보이지 않는 거래를 가리킨 채 열려 있다. 이력 쪽도 첫 쪽으로
   * 되돌린다(조건이 바뀌면 3쪽의 뜻이 달라진다 — 잔액 목록과 같은 규칙이다).
   *
   * **잔액 쪽 조건은 하나도 건드리지 않는다.** 이력은 고른 LOT에 대한 다른 질문이다.
   */
  const applyHistory = (
    period: BusinessPeriod,
    nextPage = 1,
    nextSize = historyPageSize,
    nextSort: HistorySortKey = historySort,
  ): void => {
    if (selectedLotId === null) return;

    const next = toSearchParams(view, filters, sortKey, page, pageSize);

    next.set(SELECTION_KEYS.lot, String(selectedLotId));
    next.set(SELECTION_KEYS.historyFrom, period.from);
    next.set(SELECTION_KEYS.historyTo, period.to);

    if (nextPage > 1) next.set(SELECTION_KEYS.historyPage, String(nextPage));
    if (nextSize !== PAGE_SIZE) next.set(SELECTION_KEYS.historySize, String(nextSize));
    if (nextSort !== DEFAULT_HISTORY_SORT) next.set(SELECTION_KEYS.historySort, nextSort);

    setSearchParams(next);
  };

  /**
   * 거래 고르기·해제(수명 표 10행).
   *
   * **보이는 이력 줄을 바꾸지 않는다** — 기간·쪽을 그대로 두고 `tx`만 넣고 뺀다.
   * 영업일과 번호를 함께 싣는다: 계약이 영업일을 식별자의 일부로 둔다.
   */
  const toggleSelectTransaction = (row: TransactionView): void => {
    if (selectedLotId === null) return;

    const ref = { businessDate: row.businessDate, transactionId: row.inventoryTransactionId };
    const isSelected =
      selectedTransaction !== null &&
      selectedTransaction.businessDate === ref.businessDate &&
      selectedTransaction.transactionId === ref.transactionId;

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);

      if (isSelected) next.delete(SELECTION_KEYS.transaction);
      else next.set(SELECTION_KEYS.transaction, toTransactionParam(ref));

      return next;
    });
  };

  /*
   * 갱신된 결과에 고른 LOT이 없으면 `sel`을 주소에서 뗀다(수명 표 7행).
   * 남겨 두면 아래 구획이 화면에 없는 LOT을 가리킨 채 주소만 남는다.
   *
   * **정리를 클릭 핸들러가 아니라 고른 식별자에 묶는다.** 뒤로가기·앞으로가기·주소 직접
   * 편집은 핸들러를 거치지 않고 `sel`만 바꾸므로, 핸들러에 두면 그 경로가 통째로 샌다.
   *
   * **받은 결과가 있을 때만 판정한다.** 조회를 기다리는 동안에는 줄이 비어 있어, 가드가 없으면
   * 「고른 LOT이 사라졌다」로 읽혀 상세가 깜빡 닫힌다.
   *
   * `replace`로 바꿔 정리가 뒤로가기 기록을 늘리지 않게 한다 — 사용자가 한 조작이 아니다.
   */
  useEffect(() => {
    if (selectedLotId === null) return;
    if (list.data === undefined) return;
    if (list.data.items.some((row) => row.lotId === selectedLotId)) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);

        /*
         * **고른 LOT에 매달린 키를 함께 뗀다.** 이력 기간·쪽·고른 거래는 그 LOT의 이력을
         * 가리키는 값이라, `sel`만 지우면 아무도 읽지 않는 상태가 주소에 남는다.
         */
        for (const key of Object.values(SELECTION_KEYS)) next.delete(key);

        return next;
      },
      { replace: true },
    );
  }, [selectedLotId, list.data, setSearchParams]);

  /**
   * 참조 실패의 복구 경로 — **이름이 보이는 자리마다 하나씩** 둔다.
   *
   * 나누는 기준은 「그 이름이 어느 구획에서 보이는가」다. 실패 안내와 「다시 시도」는
   * 그 이름이 실제로 실패로 보이는 자리에 있어야 사용자가 무엇을 되살리는지 알 수 있고,
   * **안내 문구가 적은 대상과 다시 부르는 대상이 어긋나지 않는다** — 어긋나면 눌러도
   * 한쪽은 실패인 채로 남는데 문구는 둘 다 고쳐질 것처럼 말한다.
   *
   * | 참조 | 언제 부르나 | 이름이 보이는 자리 | 복구 |
   * | --- | --- | --- | --- |
   * | 창고 | 항상 | 조건 줄 선택칸 · 조건 칩 · **거래 라인의 출발·도착 창고** | **조건 줄 · 라인 표** |
   * | 위치 | **창고를 고른 뒤** | 조건 줄 · 위치별 보기의 그룹 헤더·열 · **거래 라인의 출발·도착 위치** | **조건 줄 · 라인 표** |
   * | 품목 | 항상 | 조건 줄 · 세 보기의 품목 열·그룹 헤더 · **거래 라인의 품목** | **조건 줄 · 라인 표** |
   * | LOT | **품목 + LOT별 보기** | 조건 줄 · LOT별 보기의 LOT 열 · **거래 라인의 LOT** | **조건 줄 · 라인 표** |
   * | 단위 | 항상 | 세 보기의 단위 열 · LOT 상세의 수량·보류 · **거래 라인의 단위** | **목록 · 상세 · 라인 표** |
   * | 소유처 | 항상 | 세 보기의 소유 열 · **LOT 상세의 발급처** | **목록 구획 · 상세 구획** |
   *
   * 앞 넷이 조건 줄인 이유가 이 표의 요점이다 — 넷 다 **선택칸에 이름이 실린다.**
   * 뒤 둘은 조건에 없어 표에서만 보이므로 목록 구획이 소유한다.
   *
   * 복구가 **여러 자리에 있는 이유**: 같은 참조가 여러 구획에서 이름을 낸다. 규칙은
   * 「그 이름이 실제로 실패로 보이는 자리에 둔다」이므로, 아래 구획을 읽는 사람이 실패를
   * 보면서 위 구획까지 올라가 버튼을 찾게 두지 않는다. **각 버튼이 부르는 대상은 그 구획의
   * 문구가 적은 대상과 정확히 같다** — 그래야 눌렀을 때 문구가 말한 것만큼 고쳐진다.
   *
   * 이력 목록(헤더)에는 **참조가 하나도 없다** — 코드와 날짜뿐이라 복구할 이름이 없다.
   * 이름을 내는 것은 그 아래 라인 표다.
   *
   * **일곱째 참조가 생기면 이 표에 먼저 줄을 더한다.**
   */
  const filterReferences = [warehouses, locations, draftLocations, items, lots];
  const listReferences = [uoms, partners];
  const lineReferences = [items, lots, warehouses, locations, uoms];

  const retryFilterReferences = (): void => {
    for (const reference of filterReferences) reference.refetch();
  };

  const retryListReferences = (): void => {
    for (const reference of listReferences) reference.refetch();
  };

  const retryLineReferences = (): void => {
    for (const reference of lineReferences) reference.refetch();
  };

  /**
   * 보기 탭. **활성 보기의 `content`에만 표를 담는다** — `Tabs`는 패널을 전부 렌더하고
   * 비활성만 감추므로, 세 패널에 표를 두면 같은 자료가 세 번 그려지고 접근성 트리에
   * 표가 셋이 된다.
   *
   * **조회에 실패하면 표를 그리지 않는다.** 행이 0건인 표는 「결과가 없습니다」를 내는데,
   * 실패를 그렇게 말하면 사용자가 자료가 없는 줄 알고 조건을 넓힌다 — 무엇을 해도 결과가 같다.
   * 배너가 사유와 「다시 시도」를 이미 내고 있다. 조건 줄과 보기 탭은 남긴다 —
   * 조건을 고칠 수단까지 사라지면 안 된다.
   */
  /*
   * 「실사」 칸 — 진행 중 실사를 골랐을 때만, **지금 쪽에 보이는 행만** 계산한다(명세 1-1 · 10-1).
   * 위치별은 쪽에 나온 위치마다, 품목별 · LOT별은 쪽에 나온 품목마다 실사 줄을 읽는다. 창고 전체를 읽지 않는다.
   */
  const showCountColumn = canCount && count.column.isActive;
  const countLineFilters: CountLineFilter[] = !showCountColumn
    ? []
    : view === 'location'
      ? [...new Set(rows.flatMap((row) => (row.locationId === null ? [] : [row.locationId])))].map(
          (locationId) => ({ locationId }),
        )
      : [...new Set(rows.map((row) => row.itemId))].map((rowItemId) => ({ itemId: rowItemId }));
  const countLineSets = useCountLineSets(
    showCountColumn ? count.column.countId : null,
    countLineFilters,
  );
  const countCell = (row: BalanceView): ReactNode => {
    const lines =
      view === 'location'
        ? row.locationId === null
          ? []
          : countLineSets.get(countFilterKey({ locationId: row.locationId }))
        : countLineSets.get(countFilterKey({ itemId: row.itemId }));

    if (lines === undefined) return null;

    /* 위치별은 그 행(위치 · 품목 · LOT)의 줄 하나, LOT별은 그 LOT의 줄(위치가 여럿이면 모두), 품목별은 그 품목 전부(명세 1-2). */
    const rowLines = lines.filter((line) =>
      view === 'location'
        ? line.itemId === row.itemId && line.lotId === row.lotId
        : view === 'lot'
          ? line.lotId === row.lotId
          : true,
    );

    /* 칸 가운데 — 전 화면 「본문칸 왼쪽」 규칙이 칸 정렬을 덮어서 칸 안 상자로 가운데에 둔다(사용자 지시 2026-12-03). */
    return (
      <div className="stock-status-count-cell">
        {countCellText(countCellStatus(rowLines, count.drafts))}
      </div>
    );
  };

  const balancePane = list.isError ? null : (
    <>
      <BalanceTable
        view={view}
        rows={rows}
        locationLookup={locations}
        codeNames={codeNames}
        isLoading={list.isPending && listQuery !== null}
        hasQuery={listQuery !== null}
        isBeyondLast={pageView.isBeyondLast}
        sortKey={sortKey}
        selectedLotId={selectedLotId}
        onSortChange={changeSort}
        onFirstPage={() => {
          apply(view, filters, sortKey);
        }}
        onToggleSelect={toggleSelectLot}
        {...(scope === undefined
          ? {}
          : {
              pickedRowKey: pickedRow === null ? null : pickedRowKey,
              onPickRow: (row: BalanceView) => {
                const key = balanceRowKey(row);
                guardDrafts(() => {
                  setPickedRowKey((current) => (current === key ? null : key));
                });
              },
            })}
        {...(showCountColumn ? { countCell } : {})}
        {...(canCount
          ? {
              isRowBlind: (row: BalanceView) => isWarehouseBlind(row.warehouseId),
              hasBlindRow: rows.some((row) => isWarehouseBlind(row.warehouseId)),
            }
          : {})}
        uomLookup={uoms}
        partnerLookup={partners}
        onRetryReferences={retryListReferences}
      />
      {listQuery !== null && !list.isPending && (
        <PageNav
          view={pageView}
          onChange={(nextPage) => {
            apply(view, filters, sortKey, nextPage);
          }}
          sizes={LIST_PAGE_SIZES}
          onChangeSize={(nextSize) => {
            /* 쪽 이동과 같다 — 첫 쪽부터 그 크기로 다시 받는다. */
            apply(view, filters, sortKey, 1, nextSize);
          }}
        />
      )}
    </>
  );

  /*
   * 창의 줄에도 위 조회 조건을 그대로 적용한다(명세 결정 「창에 위 조회 조건 적용」) — 품목 선택 · 조건 더보기의
   * 위치 · LOT · 상태 · 0 재고 포함. 창고는 대상이 정하고, 입하 LOT · 처리 대기만은 조정 범위와 무관해 싣지 않는다.
   */
  const adjustFilterQuery: AdjustBalanceQuery = {
    ...(filterQuery.itemId === undefined ? {} : { itemId: filterQuery.itemId }),
    ...(filterQuery.lotId === undefined ? {} : { lotId: filterQuery.lotId }),
    ...(filterQuery.locationId === undefined ? {} : { locationId: filterQuery.locationId }),
    ...(filterQuery.qualityStatusCode === undefined
      ? {}
      : { qualityStatusCode: filterQuery.qualityStatusCode }),
    ...(filterQuery.inventoryStatusCode === undefined
      ? {}
      : { inventoryStatusCode: filterQuery.inventoryStatusCode }),
    ...(filterQuery.ownershipTypeCode === undefined
      ? {}
      : { ownershipTypeCode: filterQuery.ownershipTypeCode }),
    ...(filterQuery.includeZero === undefined ? {} : { includeZero: filterQuery.includeZero }),
  };

  /* 창을 여는 대상(명세 3-1) — 위치별은 고른 위치, 품목별은 고른 품목, LOT별은 고른 LOT. */
  const adjustTargetOf = (): AdjustTarget | null => {
    if (view === 'lot') {
      if (selectedLotId === null || selectedRow === null) return null;

      return {
        kind: 'lot',
        warehouseId,
        lotId: selectedLotId,
        label: selectedRow.lotNo ?? t.values.unknown,
      };
    }
    if (pickedRow === null || pickedTarget === null) return null;
    if (view === 'location' && pickedRow.locationId !== null) {
      return {
        kind: 'location',
        warehouseId: pickedTarget.warehouseId,
        locationId: pickedRow.locationId,
        label: locationLabelOf(pickedRow, locations),
        pin: { itemId: pickedRow.itemId, lotId: pickedRow.lotId },
      };
    }

    return {
      kind: 'item',
      warehouseId,
      itemId: pickedRow.itemId,
      label: pickedRow.itemCode ?? t.values.unknown,
    };
  };

  /*
   * 조정 이력의 검색 범위(명세 3-1 표 · 결정 「위치별 조정 이력 범위」) — 위치별은 그 위치 전체, 품목별 · LOT별은
   * 그 품목 / LOT(창고를 골랐으면 그 창고).
   */
  const adjustHistoryScope: AdjustHistoryScope | null =
    view === 'lot'
      ? selectedLotId === null
        ? null
        : { lotId: selectedLotId, ...(warehouseId === null ? {} : { warehouseId }) }
      : pickedRow === null
        ? null
        : view === 'location' && pickedRow.locationId !== null
          ? { locationId: pickedRow.locationId }
          : { itemId: pickedRow.itemId, ...(warehouseId === null ? {} : { warehouseId }) };
  const adjustHistoryKey = adjustHistoryScope === null ? '' : JSON.stringify(adjustHistoryScope);

  /* 다른 재고를 고르면 「전표번호로 열기」를 푼다 — 그 전표는 앞 재고에서 이어 온 것이다. */
  useEffect(() => {
    setAdjustFocus(null);
  }, [adjustHistoryKey]);

  /* 블라인드 실사 동안은 장부 수량을 보이는 재고조정 창을 줄에서 열지 않는다(명세 2장 · 수불 이력과 같은 규칙). */
  /*
   * 줄의 [재고 조정](`POST /inventory/adjustments`)은 서버가 W-01-07 로 막는다 — [일괄 폐기]와 같이 그 권한(`canDisposal`)이
   * 없으면 세우지 않는다(QA B4). 「조정 이력」 탭(조회)은 그대로 둔다.
   */
  const adjustButton = (hidden: boolean): ReactNode =>
    !hidden && canAdjust && canDisposal && !hideQuantities && adjustTargetOf() !== null ? (
      <Button
        size="sm"
        variant="outlined"
        leadingIcon={<Icon name="edit" size={18} aria-hidden="true" />}
        onClick={() => {
          setAdjustNotice(null);
          setAdjustTarget(adjustTargetOf());
        }}
      >
        {t.adjust.open}
      </Button>
    ) : null;

  const adjustHistorySection =
    adjustHistoryScope === null || scope === undefined ? null : (
      <AdjustHistoryPane
        key={adjustHistoryKey}
        scope={adjustHistoryScope}
        itemTypeCode={[...STOCK_SCOPE_ITEM_TYPES[scope]]}
        focus={adjustFocus}
        onClearFocus={() => {
          setAdjustFocus(null);
        }}
      />
    );

  /*
   * 품목별 · LOT별 · 위치별은 같은 재고를 묶는 방법이라 탭이 아니라 보기 단추다 — 목록 제목 줄 오른쪽 붙임 단추
   * (사용자 결정 2026-12-06 안 A · W/O 진행현황 [표 | 일정]과 같은 모양). 탭 줄 한 줄이 없어져 표가 한 줄 더 보인다.
   */
  const viewSwitch = (
    <div className="stock-status-view-switch">
      <Segmented
        label={t.views.label}
        options={VIEW_AXES.map((axis) => ({ value: axis, label: t.views[axis] }))}
        value={view}
        onChange={changeView}
      />
    </div>
  );

  /*
   * 정보 탭 제목 줄의 일 단추(사용자 지시 2026-12-03) — 고른 줄에 할 일은 모두 여기 있고, 다른 탭은 이력만 보인다.
   * [재고 조정]은 블라인드 중 숨김, [기타출고 처리]는 승인 끝난 출고 전 폐기 전표가 있을 때만, [재등록] · [폐기 요청]은
   * 처리 대기 판정이 있을 때만, [재상신]은 결재를 올리지 못한 폐기 전표가 있을 때만(폐기 쪽은 폐기 권한 · 블라인드 아닐
   * 때만 — 옛 폐기 탭과 같다).
   */
  const rowWarehouseId =
    view === 'lot' ? (selectedRow?.warehouseId ?? null) : (pickedTarget?.warehouseId ?? null);
  const rowCountId =
    canCount &&
    count.column.isActive &&
    count.column.countId !== null &&
    rowWarehouseId !== null &&
    rowWarehouseId === warehouseId
      ? count.column.countId
      : null;
  /*
   * 「실사 정보」가 실사 차이 [재고 조정]을 내는가 — 아래 `rowCountInput` 이 그 구획을 세우는 조건 + 단추 조건(권한 W-01-07) +
   * 지금 새로 담을 차이 줄(창이 싣는 목록과 같은 조회 · omf-all-around#451). 읽는 중에는 줄 단추를 감춰 둘이 겹쳐 보이지 않게 한다.
   */
  const isCountSummaryAdjust =
    rowCountId !== null &&
    canDisposal &&
    count.column.detail !== undefined &&
    showsCountAdjust(count.column.detail, count.column.isActive);
  const countAdjustable = useAdjustableVariance(count.column.detail, isCountSummaryAdjust);
  const isCountAdjustShown = isCountSummaryAdjust && countAdjustable !== false;
  const rowActions = (
    dispositionTarget: { lotId: number } | { warehouseId: number; itemId: number },
  ): ReactNode =>
    scope === undefined ? undefined : (
      <div className="stock-status-detail-actions">
        {/*
         * 같은 재고에 [재고 조정]은 하나만(사용자 지시 · omf-all-around#451) — 아래 「실사 정보」가 실사 차이 [재고 조정]을 내면
         * (조정할 차이가 남은 진행 중 실사) 줄의 [재고 조정]은 감춘다. 실사 쪽이 실사 줄에 이어 이중 조정을 막는다.
         */}
        {adjustButton(isCountAdjustShown)}
        {/* [기타출고 처리] — 승인 끝난 출고 전 폐기 전표가 있을 때만(옛 「폐기 이력」 체크 · 처리 · 사용자 지시 2026-12-03). */}
        {canDisposal && !hideQuantities && disposalTarget !== null && (
          <DisposalPostAction
            target={disposalTarget}
            scope={scope}
            onChanged={refreshAfterDisposal}
          />
        )}
        <LotDispositionActions
          target={dispositionTarget}
          scope={scope}
          {...(canDisposal && !hideQuantities ? {} : { only: 'reinstate' as const })}
        />
        {/* [재상신] — [폐기 요청] 옆. 결재를 올리지 못한 폐기 전표가 있을 때만(옛 「폐기 이력」 단추 · omf-all-around#405). */}
        {canDisposal && !hideQuantities && disposalTarget !== null && (
          <DisposalResubmitAction
            target={disposalTarget}
            scope={scope}
            onChanged={refreshAfterDisposal}
          />
        )}
      </div>
    );
  /*
   * 정보 탭 「실사 정보」 — 줄 창고의 진행 중 실사(실사번호 · 창고 · 유형 · 상태 · 계획일 · 블라인드), 제목 줄에 마감이 막힌
   * 까닭 · 실사 단위 [재고 조정] · [마감]. 그 아래 늘 「실사 입력」(누르지 않아도 · 사용자 지시 2026-12-03). 진행 중 실사가
   * 없거나 마감했으면 둘 다 없다. 함수로 둔다 — 대상(`countTarget`)은 아래에서 정한다.
   */
  /*
   * 실사 개시 · 입력 저장 · 마감 · 실사의 [재고 조정]은 현황 관리 권한(W-01-07)이 있을 때만(QA B4). [일괄 폐기]를 가르는
   * `canDisposal` 이 바로 그 권한이다(옛 폐기 처리 주소가 현황 관리 코드를 따른다 · `web-screen-catalog`).
   */
  const canCountWrite = canDisposal;
  const rowCountInput = (): ReactNode => (
    <>
      {rowCountId !== null && count.column.detail !== undefined && (
        <div className="stock-status-detail-block is-divided">
          <CountInfoSection
            detail={count.column.detail}
            isActive={count.column.isActive}
            isClosed={count.column.isClosed}
            warehouseLabel={warehouseLabel}
            isStacked={isStacked}
            {...(count.inProgress.length > 1
              ? {
                  countChoice: {
                    options: count.inProgress.map((choice) => ({
                      value: String(choice.inventoryCountId),
                      label: choice.inventoryCountNo,
                    })),
                    onChange: (inventoryCountId: number) => {
                      guardDrafts(() => {
                        count.chooseCount(inventoryCountId);
                      });
                    },
                  },
                }
              : {})}
            actions={
              canCountWrite
                ? {
                    guard: guardDrafts,
                    onAdjust: ({
                      inventoryCountId,
                      warehouseId: countWarehouseId,
                      countNo,
                      isBlind,
                    }) => {
                      setAdjustTarget({
                        kind: 'count',
                        warehouseId: countWarehouseId,
                        inventoryCountId,
                        label: countNo,
                        isBlind,
                      });
                    },
                    onClosed: (inventoryCountId) => {
                      count.markClosed(inventoryCountId);
                      count.clearDrafts();
                    },
                    onReload: count.column.refetch,
                  }
                : undefined
            }
          />
        </div>
      )}
      {rowCountInputSection()}
    </>
  );
  const rowCountInputSection = (): ReactNode =>
    rowCountId !== null && countTarget !== null ? (
      <CountRowInput
        key={`${String(rowCountId)}:${JSON.stringify(countTarget)}`}
        inventoryCountId={rowCountId}
        isBlind={count.column.isBlind}
        target={countTarget}
        targetTitle={countTargetTitle()}
        locationLookup={locations}
        knownLotNames={knownLotNames}
        state={count}
        isReadOnly={!canCountWrite}
        {...(canCountWrite && count.column.detail !== undefined
          ? {
              onRemainingVariance: () => {
                const detail = count.column.detail;

                if (detail === undefined) return;
                /* 다시 센 줄에 남은 차이 — 실사 정보 [재고 조정]과 같은 창(omf-all-around#451). */
                setAdjustTarget({
                  kind: 'count',
                  warehouseId: detail.count.warehouseId,
                  inventoryCountId: detail.count.inventoryCountId,
                  label: detail.count.inventoryCountNo,
                  isBlind: detail.count.blindCount,
                });
              },
            }
          : {})}
      />
    ) : null;

  /**
   * 아래 구획. 넷 중 하나만 낸다 — 사용자가 할 조치가 서로 다르다.
   *
   * **상세가 실패해도 위 목록은 그대로 둔다.** 배너를 이 구획 안에만 내는 것이 그 규칙을
   * 코드로 지키는 형태다 — 화면 전체를 덮으면 사용자가 목록까지 못 쓰게 되는데,
   * 실패한 것은 고른 LOT 한 벌뿐이다.
   */
  const detailPane = (): ReactNode => {
    if (view !== 'lot') {
      if (pickedRow === null || pickedTarget === null || scope === undefined) {
        return (
          <PickEmpty
            title={t.rowDetail.noSelectionTitle}
            description={t.rowDetail.noSelectionDescription}
          />
        );
      }
      /* 품목 · 위치는 표와 같이 응답의 값을 쓴다(omf-all-around#379). 위치가 응답에 비어 오면 위치 목록으로 푼다. */
      return (
        <RowDetailPane
          key={balanceRowKey(pickedRow)}
          row={pickedRow}
          warehouseId={pickedTarget.warehouseId}
          scope={scope}
          itemCode={pickedRow.itemCode ?? t.values.empty}
          itemName={pickedRow.itemName ?? t.values.empty}
          locationName={
            pickedRow.locationId === null ? null : locationLabelOf(pickedRow, locations)
          }
          uomLookup={uoms}
          codeNames={codeNames}
          hideQuantities={hideQuantities}
          actions={rowActions({ warehouseId: pickedTarget.warehouseId, itemId: pickedRow.itemId })}
          countInput={rowCountInput()}
        />
      );
    }

    if (selectedLotId === null) {
      return (
        <PickEmpty title={t.empty.noSelectionTitle} description={t.empty.noSelectionDescription} />
      );
    }

    if (lotDetail.isError) {
      return (
        <LoadErrorBanner
          error={lotDetail.error}
          onRetry={() => {
            void lotDetail.refetch();
          }}
        />
      );
    }

    /*
     * 고른 번호는 있는데 그 줄이나 상세가 아직 없다 — 기다리는 중이다.
     * **정리 effect가 결과를 보고 판정할 때까지 「고르지 않았다」로 되돌리지 않는다** —
     * 되돌리면 응답이 오는 사이에 구획이 깜빡 닫힌다.
     */
    if (selectedRow === null || lotDetail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.lotDetail}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <LotDetailPane
        row={selectedRow}
        detail={lotDetail.data}
        codeNames={codeNames}
        isStacked={isStacked}
        /*
         * **유효기한 판정의 「오늘」도 기준 시각이다.** 목록 응답이 도착한 시각을 쓴다 —
         * 이 구획의 수량이 그 응답에서 왔고 머리글의 「기준 …」이 그 시각을 말한다.
         * 렌더 시각을 쓰면 근거가 둘로 갈린다(자정을 넘겨 열어 둔 화면에서 실제로 갈린다).
         *
         * 여기까지 왔으면 `selectedRow`가 목록 응답에서 나온 줄이라 `dataUpdatedAt`은 0이
         * 아니다 — 0을 가르는 가지를 따로 두면 닿을 수 없는 죽은 가지가 된다.
         */
        today={new Date(list.dataUpdatedAt)}
        uomLookup={uoms}
        partnerLookup={partners}
        /* 이 구획이 이름을 내는 참조는 목록 구획과 같은 둘이다(위 표) — 같은 둘을 다시 부른다. */
        onRetryReferences={retryListReferences}
        hideQuantities={hideQuantities}
        /* 처리 대기 판정이 있으면 재등록 · 폐기 요청 창을 연다(omf-all-around#375 · 명세 4장). */
        actions={rowActions({ lotId: selectedLotId })}
        countInput={rowCountInput()}
      />
    );
  };

  /**
   * 이력 구획의 **아랫단** — 고른 거래의 라인. 넷 중 하나만 낸다.
   *
   * **라인 조회가 실패해도 위 이력 목록은 그대로 둔다.** 배너를 이 자리에만 내는 것이 그
   * 규칙을 코드로 지키는 형태다 — 실패한 것은 고른 거래 한 벌뿐이다.
   * 같은 이유로 이력 조회 실패는 LOT 상세와 잔액 목록을 가리지 않는다(각 구획이 자기 배너를 낸다).
   */
  const transactionLinePane = (scopeWarehouseId: number): ReactNode => {
    if (selectedTransaction === null) {
      /* 고르기 전 안내 — 다른 상세 칸과 같은 아이콘 + 제목 + 보조 문구(사용자 지시 2026-12-02). */
      return (
        <PickEmpty
          title={t.history.empty.noSelectionTitle}
          description={t.history.empty.noSelectionDescription}
        />
      );
    }

    if (transactionDetail.isError) {
      return (
        <LoadErrorBanner
          error={transactionDetail.error}
          onRetry={() => {
            void transactionDetail.refetch();
          }}
        />
      );
    }

    if (transactionDetail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.transactionLines}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <TransactionLineTable
        lines={transactionDetail.data.lines}
        /* **위치 이름을 풀 수 있는 범위**다 — 이 구획을 여는 자리(`historyScope`)가 정한다. */
        scopeWarehouseId={scopeWarehouseId}
        itemLookup={items}
        itemNames={itemNames}
        lotLookup={lineLots}
        warehouseLookup={warehouses}
        locationLookup={locations}
        uomLookup={uoms}
        onRetryReferences={retryLineReferences}
      />
    );
  };

  const refreshSlot = (
    <>
      {/*
       * 조회 시점 스냅샷임을 밝힌다 — 이 화면은 자동으로 갱신되지 않는다.
       * 조회하기 전에는 가리킬 시각이 없어 내지 않는다.
       *
       * **live 영역으로 두지 않는다**(`<output>`은 암묵적으로 `role="status"`다).
       * 쪽 이동·정렬 변경·새로고침마다 낭독되는데, 이 화면은 다른 자리에서도
       * 같은 사정이 두 번 읽히지 않게 `live`를 일부러 붙이지 않았다 —
       * 조회가 끝났음은 표의 빈 상태가 이미 알린다.
       */}
      {asOf !== null && (
        <span data-testid="as-of" className="dashboard-refresh-status">
          {t.asOf(asOf)}
        </span>
      )}
      {/* 갱신은 아이콘만(사용자 지시 2026-12-05). 접근 이름은 「갱신」 그대로다. */}
      <IconButton
        icon="refresh"
        aria-label={t.actions.refresh}
        title={t.actions.refresh}
        className="stock-status-refresh-button is-plain"
        disabled={listQuery === null}
        onClick={() => {
          /*
           * **화면이 보고 있는 조회를 전부 다시 한다.** 목록만 다시 부르면 상세 구획에
           * 갱신된 수량(고른 잔액 줄에서 온다)과 갱신되지 않은 보류·유효기한이 섞이고,
           * 그 위의 「기준 {시각}」이 화면 일부에 대해 거짓이 된다. 이 화면은 스스로를
           * 「조회 시점 스냅샷」으로 선언했고 기준 시각이 그 선언의 유일한 표시다.
           *
           * **고른 LOT이 없으면 부르지 않는다.** 설치본(`@tanstack/query-core@5.101.4`)의
           * `Query.fetch`는 `enabled`를 보지 않는다 — `refetch()`는 비활성 쿼리에서도
           * `queryFn`을 실행한다. 지금은 `queryFn`이 던져서 요청이 나가지 않지만,
           * 그것은 **가드가 막는 것**이지 훅이 무동작인 것이 아니다. 뜻을 던지기에
           * 기대지 않고 여기서 밝힌다.
           *
           * 조건·보기·정렬·쪽·선택은 하나도 바꾸지 않는다(수명 표 8행).
           */
          void list.refetch();

          if (selectedLotId !== null) void lotDetail.refetch();
          /* 이력도 같은 이유로 함께 부른다 — 기간이 없으면 부를 것이 없다. */
          if (historyQuery !== null) void history.refetch();
          if (selectedTransaction !== null) void transactionDetail.refetch();
          /* 실사 정보 · 실사 입력 · 「실사」 칸도 함께 다시 읽는다(부록 A — 화면 위 [갱신]). */
          if (canCount) void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
        }}
      />
    </>
  );

  /*
   * 품목별 · 위치별도 메뉴 범위가 있으면 LOT별처럼 오른쪽 상세 칸을 둔다(omf-all-around#375 · 사용자 지시 2026-12-02) —
   * 고른 줄의 LOT 과 처리 대기 판정, [재등록] · [폐기 요청]. 범위 없이 연 화면은 종전처럼 LOT별에만 둔다.
   */
  const hasLotDetail = (view === 'lot' || scope !== undefined) && !list.isError;

  /*
   * **셋째 구획 — 고른 LOT을 골랐을 때만 낸다.** 이력은 「이 LOT이 언제 얼마나
   * 움직였나」라는 물음이라 가리킬 LOT이 없으면 물음 자체가 성립하지 않는다.
   * 상세 구획처럼 「고르세요」를 두지 않는 이유가 그것이다 — 그 안내는 위 구획이 이미 낸다.
   *
   * **상세가 실패해도 낸다.** 이력은 고른 LOT 번호에만 매달리고 상세 응답을 쓰지 않는다 —
   * 한쪽이 실패했다고 다른 쪽을 감추면 사용자가 쓸 수 있는 것까지 잃는다.
   */
  const historySection =
    historyScope === null || list.isError ? null : (
      <section className="pane" aria-label={t.panes.history}>
        {/*
         * **실패해도 이 구획을 통째로 감추지 않는다.** 배너는 표 자리만 대신하고
         * 기간 두 칸과 조회는 남는다 — 감추면 사용자가 기간을 고칠 수단을 잃고,
         * 권한 없음이면 「다시 시도」도 없어 이 구획에서 할 수 있는 조치가 0이 된다.
         * 잔액 구획이 「조건을 고칠 수단이 사라지면 안 된다」로 쓰는 규칙과 같은 형태다.
         *
         * 이력 조회 실패는 **이 구획 안에만** 낸다 — 위 목록과 LOT 상세를 가리지 않는다.
         */}
        <TransactionPane
          appliedPeriod={historyPeriod}
          rows={historyRows}
          isLoading={history.isPending && historyQuery !== null}
          hasQuery={historyQuery !== null}
          pageView={historyPageView}
          isError={history.isError}
          error={history.error}
          onRetry={() => {
            void history.refetch();
          }}
          selected={selectedTransaction}
          onSearch={(nextPeriod) => {
            applyHistory(nextPeriod);
          }}
          onToggleSelect={toggleSelectTransaction}
          /* 이력 쪽 이동(수명 표 11행) — 기간은 그대로 두고 고른 거래를 비운다. */
          onChangePage={(nextPage) => {
            applyHistory(historyPeriod, nextPage);
          }}
          onChangePageSize={(nextSize) => {
            applyHistory(historyPeriod, 1, nextSize);
          }}
          /* 영업일 · 발생 일시 머리글 — 정렬이 바뀌면 첫 쪽으로(잔액 목록과 같은 규칙 · omf-all-around#379). */
          sort={toSortState(historySort)}
          onSortChange={(next) => {
            applyHistory(historyPeriod, 1, historyPageSize, nextHistorySortKey(historySort, next));
          }}
        />

        {/*
         * 라인은 이력 목록이 실패하면 낼 것이 없다 — 고를 줄이 화면에 없다.
         * 반대 방향(라인 실패)은 위 이력 목록을 가리지 않는다.
         * 목록이 0건이어도 고를 거래가 없다 — 「선택한 거래가 없습니다」를 두지 않는다(조정 이력과 같다 · omf-all-around#451).
         */}
        {!history.isError && historyRows.length > 0 && transactionLinePane(historyScope.warehouseId)}
      </section>
    );

  /* ---------- 정보 탭의 실사 입력(omf-all-around#393) ---------- */
  /*
   * 정보 탭 「실사 입력」의 대상 — 품목별은 그 창고의 그 품목, LOT별은 그 LOT, 위치별은 그 위치 전부(고른 줄을 맨 앞에 ·
   * 사용자 지시 2026-12-03).
   */
  const countTarget: CountTarget | null =
    view === 'lot'
      ? selectedRow === null
        ? null
        : { kind: 'lot', itemId: selectedRow.itemId, lotId: selectedRow.lotId }
      : pickedRow === null
        ? null
        : view === 'item'
          ? { kind: 'item', itemId: pickedRow.itemId }
          : pickedRow.locationId === null
            ? null
            : {
                kind: 'location',
                locationId: pickedRow.locationId,
                focus: { itemId: pickedRow.itemId, lotId: pickedRow.lotId },
              };
  const countTargetTitle = (): string | null => {
    if (countTarget === null) return null;

    switch (countTarget.kind) {
      case 'location':
        return countTarget.focus !== null && pickedRow?.locationCode != null
          ? pickedRow.locationCode
          : describeReference(toReference(locations, countTarget.locationId));
      case 'item':
        return pickedRow?.itemCode ?? null;
      case 'lot':
        return selectedRow?.lotNo ?? null;
    }
  };
  const knownLotNames = new Map(
    rows.flatMap((row) =>
      row.lotId === null || row.lotNo == null ? [] : [[row.lotId, row.lotNo] as const],
    ),
  );
  const warehouseLabel =
    warehouseId === null ? '' : describeReference(toReference(warehouses, warehouseId));
  /* [실사 개시] 창의 창고 — 진행 중 실사가 있는 창고는 뺀다(사용자 결정 2026-12-03). 못 읽으면 빼지 않는다(서버가 겹침을 허용한다). */
  const openWarehouseOptions = toSelectOptions(warehouses).filter(
    (option) => !(inProgressWarehouses.data?.all.has(Number(option.value)) ?? false),
  );

  /** 상세 탭 바꾸기(수명 표 12행) — 화면 안에 든다(주소에 적지 않는다). */
  const changeDetailTab = (next: string): void => {
    setDetailTab(next === 'history' || next === 'adjust' || next === 'disposal' ? next : 'info');
  };

  /*
   * 상세 탭 — LOT별 「LOT 정보 | 수불 이력 | 조정 이력 | 폐기 이력」, 품목별 · 위치별 「재고 정보 | 조정 이력 | 폐기 이력」
   * (명세 1-2 · omf-all-around#393 · #394 · #395). 실사 이력은 탭이 아니라 목록 제목 옆 [실사 이력] 창(조회만)이다.
   * 메뉴 범위가 없으면 종전대로 LOT별에서 LOT을 골랐을 때만 「LOT 정보 | 수불 이력」.
   * 고른 줄의 창고에 블라인드 실사가 진행 중이면 수량을 담은 수불 이력 · 조정 이력 · 폐기 이력은 탭째 내지 않는다(명세 2장).
   */
  const disposalTarget: DisposalTabTarget | null =
    !canDisposal || scope === undefined
      ? null
      : view === 'lot'
        ? selectedLotId === null
          ? null
          : { kind: 'lot', lotId: selectedLotId }
        : pickedTarget === null
          ? null
          : {
              kind: 'row',
              warehouseId: pickedTarget.warehouseId,
              itemId: pickedTarget.itemId,
              isLocationView: view === 'location',
            };
  /* 그 줄 · LOT 의 폐기 전표 · 결재 진행 · [기타출고 처리](omf-all-around#395). 줄 · LOT 을 바꾸면 쪽 · 정렬 · 고름을 새로 시작한다. */
  const disposalTabItem: TabItem | null =
    disposalTarget === null || scope === undefined
      ? null
      : {
          value: 'disposal',
          label: t.detailTabs.disposal,
          content:
            detailTab === 'disposal' ? (
              <DisposalTab
                key={
                  disposalTarget.kind === 'lot'
                    ? `lot:${String(disposalTarget.lotId)}`
                    : `row:${String(disposalTarget.warehouseId)}:${String(disposalTarget.itemId)}`
                }
                target={disposalTarget}
                scope={scope}
                locationNameOf={locationNameOf}
                onChanged={refreshAfterDisposal}
              />
            ) : null,
        };
  /* 왼쪽에서 줄을 고른 뒤에만 탭을 세운다 — 고르기 전에는 빈 상태 안내 하나만(사용자 지시 2026-12-03). */
  const showDetailTabs = view === 'lot' ? selectedLotId !== null : pickedRow !== null;
  const detailTabItems: TabItem[] = [
    {
      value: 'info',
      label: view === 'lot' ? t.detailTabs.info : t.detailTabs.stockInfo,
      content: detailTab === 'info' ? detailPane() : null,
    },
    ...(view === 'lot' && !hideQuantities
      ? [
          {
            value: 'history',
            label: t.detailTabs.history,
            content:
              detailTab === 'history'
                ? /* 고른 LOT 이 없으면 LOT 정보 탭과 같은 「고르세요」를 낸다. */
                  (historySection ?? detailPane())
                : null,
          },
        ]
      : []),
    ...(canAdjust && !hideQuantities
      ? [
          {
            value: 'adjust',
            label: t.detailTabs.adjustHistory,
            content: detailTab === 'adjust' ? adjustHistorySection : null,
          },
        ]
      : []),
    ...(disposalTabItem !== null && !hideQuantities ? [disposalTabItem] : []),
  ];
  /* 보기에 없는 탭(품목별의 수불 이력, 권한 없는 탭, 블라인드 중 수량 탭)을 가리키면 정보 탭으로 연다. */
  const detailTabValue = detailTabItems.some((item) => item.value === detailTab)
    ? detailTab
    : 'info';

  return (
    <>
      {/*
       * 탭 묶음(재고 관리) 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않고(사용자 지시
       * 2026-11-18 · `patterns/page-hub.tsx`), 기준 시각과 새로고침은 탭 막대 오른쪽 자리로 옮긴다.
       * 그 자리가 없으면 화면 맨 위에 그대로 둔다.
       */}
      {/* 기준 시각 · 갱신 아이콘은 조회 상자 오른쪽 끝으로 옮겼다(사용자 지시 2026-12-05). */}

      {/* 조회 실패는 빈 상태로 오인시키지 않는다 — 「없습니다」로 내면 자료가 없는 줄 안다. */}
      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}
      {/* 블라인드 판정(진행 중 실사)을 못 읽으면 수량을 모두 가린 채 다시 읽기를 낸다(PR #1881 리뷰). */}
      {canCount && inProgressWarehouses.isError && (
        <LoadErrorBanner
          error={inProgressWarehouses.error}
          onRetry={() => {
            void inProgressWarehouses.refetch();
          }}
        />
      )}

      {/* 재고조정 창의 결과 — 전표번호와 [조정 이력에서 보기](명세 3-5 · 4-1 「전표번호로 열기」). */}
      {adjustNotice !== null && (
        <div className="banner-slot">
          <AlertBanner
            variant={adjustNotice.tone}
            dismissLabel={messages.common.close}
            onDismiss={() => {
              setAdjustNotice(null);
            }}
            action={
              showDetailTabs ? (
                <Button
                  size="sm"
                  variant="outlined"
                  onClick={() => {
                    setAdjustFocus({
                      inventoryAdjustmentId: adjustNotice.inventoryAdjustmentId,
                      inventoryAdjustmentNo: adjustNotice.inventoryAdjustmentNo,
                    });
                    changeDetailTab('adjust');
                    setAdjustNotice(null);
                  }}
                >
                  {t.adjust.done.openHistory}
                </Button>
              ) : undefined
            }
          >
            {adjustNotice.message}
          </AlertBanner>
        </div>
      )}
      {adjustTarget !== null && scope !== undefined && (
        <AdjustDialog
          target={adjustTarget}
          filterQuery={adjustFilterQuery}
          scope={scope}
          onClose={() => {
            setAdjustTarget(null);
          }}
          onDone={(notice) => {
            setAdjustTarget(null);
            /*
             * 조정이 반영 · 상신되면 진행 중 실사의 요약(마감이 막힌 까닭) · 줄 · 잠긴 줄 · 왼쪽 「실사」 칸이 달라진다 — 실사 조회를
             * 모두 다시 읽는다(QA B2 · 새로고침해야 까닭 띠가 걷히던 것).
             */
            void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
            /* 실사 정보 [재고 조정]의 노출(조정할 차이 목록)도 다시 읽는다(omf-all-around#451). */
            void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.varianceLinesAll });
            /* 성공은 오른쪽 아래 짧은 알림만, 이어서 할 일이 남은 경고만 위 배너로(사용자 지시 2026-12-03). */
            if (notice.tone === 'success') {
              setAdjustNotice(null);
              toast.show({ variant: 'success', description: notice.message });
              return;
            }
            setAdjustNotice(notice);
          }}
        />
      )}

      {/* 조회 조건은 목록 위 별도 상자 — 수입검사 · 단말 관리와 같은 조회 묶음(filter-field-surface · 사용자 지시 2026-12-02). */}
      <section
        ref={aboveRef}
        className="pane stock-status-search filter-field-surface"
        aria-label={t.panes.search}
      >
        {/* 결과가 없어도 조건 줄은 감추지 않는다 — 조건을 고칠 수단이 사라지면 안 된다. */}
        <BalanceFilterBar
          appliedFilters={filters}
          warehouseOptions={toSelectOptions(warehouses)}
          lotOptions={toSelectOptions(lots)}
          locationOptions={toSelectOptions(draftLocations)}
          qualityStatusOptions={toCodeOptions(
            PLACEHOLDER_QUALITY_STATUS_CODES,
            rows,
            (row) => row.qualityStatusCode,
            filters.qualityStatus,
          )}
          inventoryStatusOptions={toCodeOptions(
            PLACEHOLDER_INVENTORY_STATUS_CODES,
            rows,
            (row) => row.inventoryStatusCode,
            filters.inventoryStatus,
          )}
          ownershipOptions={toCodeOptions(
            PLACEHOLDER_OWNERSHIP_TYPE_CODES,
            rows,
            (row) => row.ownershipTypeCode,
            filters.ownership,
          )}
          chipNames={{
            warehouse: describeReference(toReference(warehouses, warehouseId)),
            item: describeReference(
              toReference(itemId === null ? items : (itemNames.get(itemId) ?? items), itemId),
            ),
            lot: describeReference(toReference(lots, toLookupId(filters.lot))),
            location: describeReference(toReference(locations, toLookupId(filters.location))),
            qualityStatus: codeNames.quality(filters.qualityStatus),
            inventoryStatus: codeNames.inventory(filters.inventoryStatus),
            ownership: codeNames.ownership(filters.ownership),
          }}
          codeNames={codeNames}
          /* 「창고를 고르면 채워집니다」 안내는 걷었다(사용자 지시 2026-11-18). */
          onWarehouseChange={setDraftWarehouse}
          refreshSlot={refreshSlot}
          referencesFailed={filterReferences.some((reference) => reference.isError)}
          onRetryReferences={retryFilterReferences}
          onSearch={(nextFilters) => {
            apply(view, nextFilters, sortKey);
          }}
          onRemoveFilter={(key) => {
            apply(
              view,
              { ...filters, [key]: typeof filters[key] === 'boolean' ? false : '' },
              sortKey,
            );
          }}
          /*
           * **초기화는 정렬도 없앤다**(수명 표 3행 — 검증 1회차 F2 정정).
           * 첫 진입과 같은 상태로 되돌린다: 주소에 `sort`가 없는 것이 곧 「정렬 없음」이다.
           */
          onReset={() => {
            apply(view, EMPTY_FILTERS, null, 1, pageSize);
          }}
          /*
           * 「재고 작업」 펼침 — [실사 개시] · [재고 직접 등록] · [반려 건 재상신] · [일괄 폐기]를 한 단추에 접는다(사용자 시안
           * 2026-12-03 · omf-all-around#395 · #400 · 실사 개시 · 폐기는 늘 이 안에 · 사용자 지시 2026-12-04). [조건 더보기] 오른쪽,
           * 창고를 고르기 전에도 켜진다. 권한이 없는 항목은 세우지 않는다. 블라인드 실사 동안 [일괄 폐기]는 장부 수량을 보이므로
           * 끈 채로 두고 까닭을 단다(omf-all-around#393 — 명세 2장).
           */
          trailingAction={
            scope !== undefined ? (
              <PopoverButton
                className="stock-work-menu"
                trigger={
                  <>
                    <Icon name="inventory_2" size={18} />
                    {t.actions.stockWork}
                    <Icon name="expand_more" size={18} className="stock-work-menu-chevron" />
                  </>
                }
              >
                {(close) => (
                  <>
                    {canCount && canCountWrite && (
                      <button
                        type="button"
                        className="stock-work-menu-item"
                        onClick={() => {
                          close();
                          guardDrafts(() => {
                            setOpenDialogVisible(true);
                          });
                        }}
                      >
                        <Icon name="assignment_turned_in" size={20} aria-hidden="true" />
                        {messages.stocktaking.actions.open}
                      </button>
                    )}
                    {canDirectRegistration && (
                      <button
                        type="button"
                        className="stock-work-menu-item"
                        onClick={() => {
                          close();
                          setIsDirectRegistrationOpen(true);
                        }}
                      >
                        <Icon name="add_box" size={20} />
                        {messages.stockDirectRegistration.title}
                      </button>
                    )}
                    {/* 재고조정은 현황 관리를 여는 누구나 하므로 늘 선다 — 탭은 권한 따라(omf-all-around#400). */}
                    <button
                      type="button"
                      className="stock-work-menu-item"
                      onClick={() => {
                        close();
                        setIsRejectedOpen(true);
                      }}
                    >
                      <Icon name="replay" size={20} />
                      {messages.stockDirectRegistration.actions.resubmitRejected}
                    </button>
                    {canDisposal && (
                      <button
                        type="button"
                        className="stock-work-menu-item is-danger"
                        disabled={isAnyBlind}
                        title={isAnyBlind ? t.actions.batchDisposalBlind : undefined}
                        onClick={() => {
                          close();
                          setIsBatchOpen(true);
                        }}
                      >
                        <Icon name="delete" size={20} />
                        {t.actions.batchDisposal}
                      </button>
                    )}
                  </>
                )}
              </PopoverButton>
            ) : undefined
          }
        />
      </section>

      <div
        ref={splitRef}
        className={
          hasLotDetail
            ? `po-board-split inspection-split list-detail-split stock-status-split${isStacked ? ' is-stacked' : ''}`
            : 'stock-status-split'
        }
        style={hasLotDetail ? { ...split.style, ...layout.style } : undefined}
        data-left-collapsed={hasLotDetail && split.collapsed ? 'true' : undefined}
      >
        <section
          className={hasLotDetail ? 'pane list-detail-list' : 'pane'}
          aria-label={t.panes.list}
        >
          {/* 목록 제목 줄 — 다른 목록 · 상세 화면과 같은 「목록 N건 … [목록 접기]」(사용자 지시 2026-12-02). */}
          {hasLotDetail && (
            <PaneListHead
              title={t.panes.list}
              collapse={{ ...listCollapse, count: list.data?.page.total }}
            >
              {/* [실사 이력] — 목록 제목 옆, 조회 조건의 창고가 있을 때만(정보 탭 단추와 같은 작은 테두리 단추 · 사용자 지시 2026-12-03). */}
              {canCount && warehouseId !== null && (
                <Button
                  size="sm"
                  variant="outlined"
                  leadingIcon={<Icon name="history" size={18} aria-hidden="true" />}
                  onClick={() => {
                    setHistoryDialogVisible(true);
                  }}
                >
                  {tc.tab}
                </Button>
              )}
              {viewSwitch}
            </PaneListHead>
          )}
          {!hasLotDetail && (
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.list}</h2>
              {list.data !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(list.data.page.total)}
                </span>
              )}
              {viewSwitch}
            </div>
          )}
          {balancePane}
        </section>
        {hasLotDetail && (
          <PaneSplitter
            label={messages.common.inspectionHub.splitter}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={{ ...listCollapse, count: list.data?.page.total }}
          />
        )}
        {hasLotDetail && isStacked && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        {/*
         * **LOT별 보기에서만 낸다.** 다른 두 보기에는 고를 대상 자체가 없어, 구획을 두면
         * 「고르세요」가 할 수 없는 일을 시키는 안내가 된다.
         *
         * **목록이 실패하면 내지 않는다** — 상세의 수량 다섯이 목록의 줄에서 오므로 낼 것이 없고,
         * 배너가 이미 사유와 「다시 시도」를 냈다. 반대 방향(상세 실패)은 위 목록을 가리지 않는다.
         */}
        {/* LOT 정보와 수불 이력은 위아래로 늘어놓지 않고 탭으로 나눈다(사용자 지시 2026-12-02 · LOT별만). */}
        {hasLotDetail && (
          <div
            className="list-detail-detail is-bare"
            role="region"
            aria-label={`${t.panes.detail} · ${t.panes.history}`}
          >
            {/* 고른 줄이 없으면 탭을 세우지 않고 「선택한 재고가 없습니다」만 낸다(사용자 지시 2026-12-02 · 12-03). */}
            {!showDetailTabs ? (
              <section className="pane" aria-label={t.panes.detail}>
                {detailPane()}
              </section>
            ) : (
              <section className="pane stock-status-detail-tabs" aria-label={t.panes.detail}>
                <Tabs
                  aria-label={detailTabItems.map((item) => String(item.label)).join(' · ')}
                  items={detailTabItems}
                  value={detailTabValue}
                  onChange={changeDetailTab}
                />
              </section>
            )}
          </div>
        )}
      </div>

      {/* LOT별 보기면 위 상세 칸 안에 선다. */}
      {!hasLotDetail && historySection}

      {isOpenDialogVisible && !inProgressWarehouses.isPending && (
        <CountOpenDialog
          warehouseOptions={openWarehouseOptions}
          /*
           * 조건 줄에서 고른 창고(아직 [조회] 전인 고르는 중 값이 먼저, 없으면 적용된 창고)를 미리 채운다.
           * 진행 중 실사가 있어 고를 수 없는 창고면 비운다 — 이유는 창고 라벨 옆 ⓘ 가 말한다(사용자 지시 2026-12-03).
           */
          defaultWarehouse={((): string => {
            const preferred = draftWarehouse !== '' ? draftWarehouse : filters.warehouse;

            return openWarehouseOptions.some((option) => option.value === preferred)
              ? preferred
              : '';
          })()}
          onOpened={(_inventoryCountId, inventoryCountNo, openedWarehouseId) => {
            const nextWarehouse = String(openedWarehouseId);
            /* 연 창고를 조회 조건에 건다(창고가 바뀌면 위치 조건은 비운다) — 왼쪽 「실사」 칸 · 정보 탭이 새 실사를 쓴다. */
            const next = toSearchParams(
              view,
              {
                ...filters,
                warehouse: nextWarehouse,
                location: nextWarehouse === filters.warehouse ? filters.location : '',
              },
              sortKey,
              1,
              pageSize,
            );

            setOpenDialogVisible(false);
            count.clearDrafts();
            setSearchParams(next);
            void queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
            toast.show({ variant: 'success', description: tc.openedToast(inventoryCountNo) });
          }}
          onClose={() => {
            setOpenDialogVisible(false);
          }}
        />
      )}
      {discardConfirm.dialog}
      {/* 열 때만 세운다 — 닫으면 현황 관리의 조건 · 고른 줄 · 탭은 그대로다. */}
      {isHistoryDialogVisible && canCount && warehouseId !== null && (
        <CountHistoryDialog
          warehouseId={warehouseId}
          warehouseLabel={warehouseLabel}
          onClose={() => {
            setHistoryDialogVisible(false);
          }}
        />
      )}
      {isBatchOpen && canDisposal && !isAnyBlind && scope !== undefined && (
        <DisposalBatchDialog
          scope={scope}
          onClose={() => {
            setIsBatchOpen(false);
          }}
          onChanged={refreshAfterDisposal}
        />
      )}

      {/* 열 때만 세운다 — 등록 · 결재 상신 창. 닫아도 현황 관리의 조건 · 고른 줄은 그대로다. */}
      {isDirectRegistrationOpen && (
        <StockDirectRegistrationCreateDialog
          onClose={() => {
            setIsDirectRegistrationOpen(false);
          }}
          onDone={() => {
            setIsDirectRegistrationOpen(false);
          }}
        />
      )}

      {isRejectedOpen && scope !== undefined && (
        <RejectedResubmitDialog
          scope={scope}
          canDirectRegistration={canDirectRegistration}
          canDisposal={canDisposal && !isAnyBlind}
          onClose={() => {
            setIsRejectedOpen(false);
          }}
          onChanged={refreshAfterDisposal}
        />
      )}
    </>
  );
};
