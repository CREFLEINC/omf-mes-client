import { Breadcrumb, Button, EmptyState, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { ListEmpty } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { ListAddButton } from '../../patterns/po-board';
import { ScreenHeader } from '../../patterns/screen-header';
import { DetailPane } from './detail-pane';
import {
  ITEMS_VIEW_PARAM,
  readCreating,
  readLegacyView,
  readPage,
  readPlant,
  readRequestFilters,
  readSelectedId,
  toSearchParams,
  type ScreenState,
} from './filters';
import { PAGE_SIZE, usePlants, useSettings } from './queries';
import { RequestForm } from './request-form';
import { RequestFilterBar, RequestList, useRequestCount } from './request-list';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;
const hub = messages.common.inspectionHub;

/** 창고·위치(창고 유형을 생산창고로 지정) — W-06-07. */
export const WAREHOUSE_PATH = '/master-data/warehouse-location';

/** 자동 보충 설정 탭 — 실행 시각 · 실행 결과 · 관리 품목(사용자 지시 2026-12-09 「기능 단위로 분리」). */
export const AUTO_SETTINGS_PATH = '/production/warehouse-replenishment-settings';

/**
 * W-02-12 생산 창고 보충(004, omf-all-around#230). 「구매 / 자재 관리 › 출고 관리」의 탭, W-02-11 다음.
 *
 * 요청 · 진행 · 도착 대기 세 보기를 창고 보충 요청 목록 하나로 합쳤다(사용자 결정 2026-12-09) — 입고 관리 짜임:
 * 위 조회 상자(생산 창고 · 품목 · 기간 · 구분 · 상태 · 도착 대기만), 왼쪽 요청 목록, 오른쪽 고른 요청 상세. 작성은 목록 제목 줄
 * [+ 보충 요청]이 오른쪽 칸에 연다. 공장 · 조건 · 쪽 · 고른 요청(`id`) · 작성 중(`new`)은 주소가 갖는다.
 * 자동 보충의 실행 시각 · 실행 결과 · 관리 품목은 「자동 보충 설정」 탭이다.
 */
export const ProductionWarehouseReplenishmentScreen = () => {
  const navigate = useNavigate();
  /* 쪽 크기(10 · 20 · 50)는 주소 `size` — 기본 50건은 적지 않고, 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const state: ScreenState = {
    plant: readPlant(searchParams),
    filters: readRequestFilters(searchParams),
    page: readPage(searchParams),
    id: readSelectedId(searchParams),
    creating: readCreating(searchParams),
  };

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const count = useRequestCount(plantId, state.filters, state.page, pageSize);
  const productionWarehouses = settings.data?.warehouses ?? [];

  const update = (next: Partial<ScreenState>): void => {
    setSearchParams(toSearchParams({ ...state, ...next }));
  };

  /* 옛 관리 품목 보기 주소(`?view=items`) — 공장 · 관리 품목 조건을 들고 자동 보충 설정 탭으로 넘긴다. */
  if (searchParams.get('view') === ITEMS_VIEW_PARAM) {
    const moved = new URLSearchParams(searchParams);
    moved.delete('view');
    const query = moved.toString();
    return (
      <Navigate replace to={query === '' ? AUTO_SETTINGS_PATH : `${AUTO_SETTINGS_PATH}?${query}`} />
    );
  }
  /* 옛 보기 주소(요청 · 진행 · 도착 대기) — 한 목록의 주소로 바꾼다. */
  const legacy = readLegacyView(searchParams);
  if (legacy !== null) return <Navigate replace to={{ search: legacy.toString() }} />;

  const body = (): ReactNode => {
    if (plants.isError || settings.isError) {
      const retry = plants.isError ? plants.refetch : settings.refetch;
      return <LoadErrorAlert error={plants.error ?? settings.error} onRetry={() => void retry()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (settings.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (productionWarehouses.length === 0) {
      return (
        <ListEmpty
          icon="warehouse"
          title={t.noProductionWarehouse.title}
          description={t.noProductionWarehouse.description}
          action={
            <Button variant="outlined" onClick={() => void navigate(WAREHOUSE_PATH)}>
              {t.noProductionWarehouse.action}
            </Button>
          }
        />
      );
    }

    return (
      <BoardFrame
        splitKey="omf-mes:replenishment:split"
        /* 오른쪽 상세(요청 줄 · 출고 전표)와 작성 양식이 열이 많아 목록은 좁게 시작한다. */
        initialRatio={0.42}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: tp.filters.label,
          content: (
            <div className="pane po-board-filter">
              <RequestFilterBar
                productionWarehouses={productionWarehouses}
                filters={state.filters}
                /* 조건을 바꾸면 첫 쪽으로 — 고른 요청 · 작성 중인 양식은 그대로 둔다([조회]가 열린 상세도 새로 받는다). */
                onSearch={(filters) => update({ filters, page: 1 })}
              />
            </div>
          ),
        }}
        list={{
          label: tp.listLabel,
          count,
          action: (
            <ListAddButton
              label={tp.addTarget}
              onClick={() => update({ id: null, creating: true })}
            />
          ),
          content: (
            <RequestList
              plantId={plantId}
              productionWarehouses={productionWarehouses}
              filters={state.filters}
              page={state.page}
              onPage={(page) => update({ page })}
              pageSize={pageSize}
              pageSizes={pageSizes}
              onPageSize={(size) => changePageSize(size)}
              selectedId={state.id}
              onPick={(id) => update({ id, creating: false })}
              /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-27 · #360). */
              onUnpick={() => update({ id: null })}
            />
          ),
        }}
        detail={{
          label: state.creating ? t.request.title : t.detail.label,
          content: state.creating ? (
            <RequestForm
              plantId={plantId}
              productionWarehouses={productionWarehouses}
              onCancel={() => update({ creating: false })}
              onShowRequest={(id) => update({ page: 1, id, creating: false })}
            />
          ) : (
            <DetailPane
              plantId={plantId}
              requestId={state.id}
              productionWarehouses={productionWarehouses}
            />
          ),
          openKey: state.creating ? 'new' : state.id === null ? null : String(state.id),
        }}
      />
    );
  };

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[
              { label: t.breadcrumb.root },
              { label: t.breadcrumb.parent },
              { label: t.title },
            ]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      {body()}
    </>
  );
};
