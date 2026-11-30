import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { sessionKeys, type Session } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { CustomsClearanceAction } from './customs-clearance-action';
import { ERP_DATA_ORIENTATION_KEY } from '../erp-item/erp-data-parts';
import { ErpPurchaseOrderDetailPane, type DetailState } from './detail-pane';
import { ErpPurchaseOrderFilterBar } from './filter-bar';
import { ProgressHubChips } from './progress';
import {
  DEFAULT_FILTERS,
  LIST_PAGE_SIZE,
  readFilters,
  readPage,
  readSelectedId,
  readListSort,
  readSize,
  withListSort,
  toListQuery,
  toSearchParams,
  toClearedSelectionSearchParams,
  toSelectionSearchParams,
} from './filters';
import { ErpPurchaseOrderListPane } from './list-pane';
import {
  useCodeLookup,
  useItemNames,
  usePlantLookup,
  useStatusLookup,
  useSupplierLookup,
  useUomLookup,
} from './lookups';
import { usePurchaseOrderDetail, usePurchaseOrderList } from './queries';
import { isForeignOrder, type PurchaseOrderListItem } from './types';

const t = messages.erpPurchaseOrder;
const EMPTY_ROWS: PurchaseOrderListItem[] = [];

/** 통관번호 받아오기의 권한 화면 — 「지금 읽기」와 같이 W-06-10(연동 현황·이력)에 묶였다(서버 장부 P-143). */
const ERP_SYNC_PATH = '/master-data/integration-sync';

/**
 * 구매발주 조회(ERP) — ERP 가 내려 준 P/O(구매오더)를 **읽기만** 한다.
 *
 * 조회 · 목록 | 상세 통일 배치(#358): 위에 조건 상자, 왼쪽 헤더 목록 | 오른쪽 고른 건의 상세·라인. 조건·쪽·고른
 * 건은 전부 주소가 소유한다. **쓰기 조작이 하나도 없다** — ERP 에서 온 P/O 는 서버가 수정을 거절한다(읽기 전용 안내
 * 문구는 두지 않는다 — 사용자 지시 2026-10-27).
 */
export const ErpPurchaseOrderScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const sort = readListSort(searchParams);
  const list = usePurchaseOrderList({
    ...toListQuery(filters, page, size),
    ...(sort === null ? {} : { sort }),
  });
  /* 진행 라벨의 건수 — 같은 조건에 진행만 바꿔 총 건수만 읽는다(한 줄만 받는다 · 사용자 지시 2026-11-24). */
  const openCount = usePurchaseOrderList({
    ...toListQuery({ ...filters, progress: 'open' }, 1),
    size: 1,
  });
  const doneCount = usePurchaseOrderList({
    ...toListQuery({ ...filters, progress: 'done' }, 1),
    size: 1,
  });
  /* 조건 · 쪽을 다시 적어도 정렬은 이어 간다. */
  const go = (params: URLSearchParams): void => {
    setSearchParams(withListSort(params, sort));
  };
  const detail = usePurchaseOrderDetail(selectedId);
  const suppliers = useSupplierLookup();
  const plants = usePlantLookup();
  const status = useStatusLookup();
  const uoms = useUomLookup(selectedId !== null);
  /* ERP 원본 코드 칸(서버 #737 · P-67)의 이름. 창고는 라인에만 있어 고른 뒤에 부른다. */
  const orderTypes = useCodeLookup('ORDER_TYPE');
  const purchaseGroups = useCodeLookup('PUR_GROUP');
  const storageLocations = useCodeLookup('SL_TYPE', selectedId !== null);
  const lines = detail.data?.lines ?? [];
  const itemNameOf = useItemNames(lines.map((line) => line.itemId));

  /* 세션은 로그인 때 조회 캐시에 들어 있다(`erp-outbound/send-chips.tsx` 와 같은 길). 권한 목록이 없으면 거르지 않는다. */
  const session = useQueryClient().getQueryData<Session | null>(sessionKeys.current);
  const canFetchCustoms = toWebAccess(session?.permissions).allows(ERP_SYNC_PATH);
  const order = detail.data?.purchaseOrder;
  const linesAction =
    order !== undefined && isForeignOrder(order) && canFetchCustoms ? (
      <CustomsClearanceAction key={order.purchaseOrderId} purchaseOrderId={order.purchaseOrderId} />
    ) : null;

  const rows = list.data?.items ?? EMPTY_ROWS;
  const meta = list.data?.page ?? { page, size: size ?? LIST_PAGE_SIZE, total: 0 };

  const detailState: DetailState =
    selectedId === null
      ? { kind: 'idle' }
      : detail.isError
        ? { kind: 'failed' }
        : detail.data === undefined
          ? { kind: 'loading' }
          : { kind: 'ready', data: detail.data };

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:erp-purchase-order"
      orientationKey={ERP_DATA_ORIENTATION_KEY}
      initialRatio={0.55}
      filter={{
        label: t.panes.filters,
        content: (
          <>
            {/* 조회에 실패했으면 표도 빈 상태도 내지 않는다 — 실패를 「없습니다」로 보이면 안 된다. */}
            {list.isError && (
              <AlertBanner variant="error" title={t.listLoadFailedTitle}>
                {t.loadFailedDescription}
              </AlertBanner>
            )}
            {/* 진행 「미완료 N건 · 완료 N건」은 탭 줄 위 라벨(사용자 지시 2026-11-24). */}
            <ProgressHubChips
              value={filters.progress}
              counts={{ open: openCount.data?.page.total, done: doneCount.data?.page.total }}
              onChange={(progress) => go(toSearchParams({ ...filters, progress }, 1, size))}
            />
            <ErpPurchaseOrderFilterBar
              appliedFilters={filters}
              plantOptions={plants.options}
              statusOptions={status.options}
              orderTypeOptions={orderTypes.options}
              onSearch={(next) => go(toSearchParams(next, 1, size))}
              onReset={() => go(toSearchParams(DEFAULT_FILTERS, 1, size))}
            />
          </>
        ),
      }}
      list={{
        label: t.panes.list,
        title: t.panes.list,
        count: list.data?.page.total,
        content: list.isError ? null : (
          <ErpPurchaseOrderListPane
            rows={rows}
            isLoading={list.isPending}
            meta={meta}
            selectedId={selectedId}
            supplierCodeOf={suppliers.codeOf}
            supplierNameOf={suppliers.plainNameOf}
            plantNameOf={plants.nameOf}
            orderTypeNameOf={orderTypes.nameOf}
            purchaseGroupNameOf={purchaseGroups.nameOf}
            statusNameOf={status.nameOf}
            onSelect={(id) => setSearchParams(toSelectionSearchParams(searchParams, id))}
            onUnselect={() => setSearchParams(toClearedSelectionSearchParams(searchParams))}
            onChangePage={(nextPage) => go(toSearchParams(filters, nextPage, size))}
            onChangeSize={(nextSize) => go(toSearchParams(filters, 1, nextSize))}
            sort={sort}
            onChangeSort={(next) => {
              const params = toSearchParams(filters, 1, size);
              const selected = searchParams.get('sel');
              if (selected !== null) params.set('sel', selected);
              setSearchParams(withListSort(params, next));
            }}
          />
        ),
      }}
      detail={{
        label: t.panes.detail,
        content: (
          <ErpPurchaseOrderDetailPane
            state={detailState}
            supplierNameOf={suppliers.nameOf}
            plantNameOf={plants.nameOf}
            statusNameOf={status.nameOf}
            itemNameOf={itemNameOf}
            uomNameOf={uoms.nameOf}
            orderTypeNameOf={orderTypes.nameOf}
            purchaseGroupNameOf={purchaseGroups.nameOf}
            storageLocationNameOf={storageLocations.nameOf}
            linesAction={linesAction}
          />
        ),
      }}
    />
  );
};
