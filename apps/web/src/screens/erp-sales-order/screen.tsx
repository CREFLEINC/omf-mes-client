import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ERP_DATA_ORIENTATION_KEY } from '../erp-item/erp-data-parts';
import { ErpSalesOrderDetailPane, type DetailState } from './detail-pane';
import { ErpSalesOrderFilterBar } from './filter-bar';
import { ProgressHubChips } from './progress';
import {
  DEFAULT_FILTERS,
  LIST_PAGE_SIZE,
  readFilters,
  readPage,
  readSelectedId,
  readSize,
  toListQuery,
  toSearchParams,
  toClearedSelectionSearchParams,
  toSelectionSearchParams,
} from './filters';
import { ErpSalesOrderListPane } from './list-pane';
import {
  useCodeLookup,
  useItemNames,
  usePartnerLookup,
  useSalesOrderStatusLookup,
  useUomLookup,
} from './lookups';
import { useSalesOrderDetail, useSalesOrderList } from './queries';
import type { SalesOrder } from './types';

const t = messages.erpSalesOrder;
const EMPTY_ROWS: SalesOrder[] = [];

/**
 * 수주정보 조회(ERP) — ERP 가 내려 준 수주를 **읽기만** 한다.
 *
 * 조회 · 목록 | 상세 통일 배치(#358): 위에 조건 상자, 왼쪽 수주 목록 | 오른쪽 고른 건의 상세·라인. 조건·쪽·고른
 * 건은 전부 주소가 소유한다. **쓰기 조작이 하나도 없다** — 수주는 연계가 채우고 MES 에는 고치는 경로가 없다(읽기
 * 전용 안내 문구는 두지 않는다 — 사용자 지시 2026-10-27).
 * 출하지시를 만드는 일은 출하요청 화면이 진다 — 이 화면은 원천을 보여 줄 뿐이다.
 */
export const ErpSalesOrderScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const list = useSalesOrderList(toListQuery(filters, page, size));
  /* 진행 라벨의 건수 — 같은 조건에 진행만 바꿔 총 건수만 읽는다(한 줄만 받는다 · 사용자 지시 2026-11-24). */
  const openCount = useSalesOrderList({
    ...toListQuery({ ...filters, progress: 'open' }, 1),
    size: 1,
  });
  const doneCount = useSalesOrderList({
    ...toListQuery({ ...filters, progress: 'done' }, 1),
    size: 1,
  });
  const detail = useSalesOrderDetail(selectedId);
  const partners = usePartnerLookup();
  const uoms = useUomLookup(selectedId !== null);
  const status = useSalesOrderStatusLookup();
  /* ERP 원본 코드 칸(서버 #737 · P-67)의 이름. 창고는 라인에만 있어 고른 뒤에 부른다. */
  const orderTypes = useCodeLookup('SO_TYPE');
  const salesGroups = useCodeLookup('SALE_GROUP');
  const storageLocations = useCodeLookup('SL_TYPE', selectedId !== null);
  const lines = detail.data?.lines ?? [];
  const itemNameOf = useItemNames(lines.map((line) => line.itemId));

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
      storageKey="omf-mes:erp-sales-order"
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
              onChange={(progress) =>
                setSearchParams(toSearchParams({ ...filters, progress }, 1, size))
              }
            />
            <ErpSalesOrderFilterBar
              appliedFilters={filters}
              statusOptions={status.options}
              onSearch={(next) => setSearchParams(toSearchParams(next, 1, size))}
              onReset={() => setSearchParams(toSearchParams(DEFAULT_FILTERS, 1, size))}
            />
          </>
        ),
      }}
      list={{
        label: t.panes.list,
        title: t.panes.list,
        count: list.data?.page.total,
        content: list.isError ? null : (
          <ErpSalesOrderListPane
            rows={rows}
            isLoading={list.isPending}
            meta={meta}
            selectedId={selectedId}
            partnerCodeOf={partners.codeOf}
            partnerNameOf={partners.plainNameOf}
            statusNameOf={status.nameOf}
            orderTypeNameOf={orderTypes.nameOf}
            salesGroupNameOf={salesGroups.nameOf}
            onSelect={(id) => setSearchParams(toSelectionSearchParams(searchParams, id))}
            onUnselect={() => setSearchParams(toClearedSelectionSearchParams(searchParams))}
            onChangePage={(nextPage) => setSearchParams(toSearchParams(filters, nextPage, size))}
            onChangeSize={(nextSize) => setSearchParams(toSearchParams(filters, 1, nextSize))}
          />
        ),
      }}
      detail={{
        label: t.panes.detail,
        content: (
          <ErpSalesOrderDetailPane
            state={detailState}
            partnerNameOf={partners.nameOf}
            itemNameOf={itemNameOf}
            uomNameOf={uoms.nameOf}
            statusNameOf={status.nameOf}
            orderTypeNameOf={orderTypes.nameOf}
            salesGroupNameOf={salesGroups.nameOf}
            storageLocationNameOf={storageLocations.nameOf}
          />
        ),
      }}
    />
  );
};
