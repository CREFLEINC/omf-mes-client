import { Breadcrumb, Button, EmptyState, PageHeader, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { ListEmpty } from '../../patterns/list-empty';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { plantToday } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import { Select } from '../../patterns/select';
import { ArrivalView } from './arrival-view';
import {
  EMPTY_ARRIVAL,
  EMPTY_ITEMS,
  EMPTY_PROGRESS,
  readArrival,
  readItems,
  readPage,
  readPlant,
  readProgress,
  readSelectedId,
  readView,
  toSearchParams,
  type ReplenishmentView,
  type ScreenState,
} from './filters';
import { ItemsView } from './items-view';
import { ProgressView } from './progress-view';
import { PAGE_SIZE, useHeaderCounts, usePlants, useSettings } from './queries';
import { RequestView } from './request-view';
import { formatDay } from './types';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

const t = messages.productionWarehouseReplenishment;

/** 창고·위치(창고 유형을 생산창고로 지정) — W-06-07. */
export const WAREHOUSE_PATH = '/master-data/warehouse-location';

/**
 * W-02-12 생산 창고 보충(004, omf-all-around#230). 「구매 / 자재 관리 › 출고 관리」의 탭, W-02-11 다음.
 * 보기(`view`) · 공장 · 조건 · 쪽 · 고른 요청(`id`)은 주소가 갖는다(screens/W-02-12.md 「진입·이동」).
 */
export const ProductionWarehouseReplenishmentScreen = () => {
  const navigate = useNavigate();
  /* 쪽 크기(10 · 20 · 50)는 주소 `size` — 기본 50건은 적지 않고, 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const sizeProps = { pageSize, pageSizes, onPageSize: (size: number) => changePageSize(size) };
  const state: ScreenState = {
    view: readView(searchParams),
    plant: readPlant(searchParams),
    progress: readProgress(searchParams),
    arrival: readArrival(searchParams),
    items: readItems(searchParams),
    page: readPage(searchParams),
    id: readSelectedId(searchParams),
  };

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const counts = useHeaderCounts(plantId);
  const productionWarehouses = settings.data?.warehouses ?? [];

  const go = (next: Partial<ScreenState>): void => {
    setSearchParams(toSearchParams({ ...state, page: 1, id: null, ...next }));
  };
  const showView = (view: ReplenishmentView, id: number | null = null): void => go({ view, id });

  const viewButton = (view: ReplenishmentView, label: string): ReactNode => (
    <Button
      variant={state.view === view ? 'filled' : 'outlined'}
      size="sm"
      aria-pressed={state.view === view}
      onClick={() => showView(view)}
    >
      {label}
    </Button>
  );

  const active = counts.data?.active ?? 0;
  const below = counts.data?.below ?? 0;
  const arrivals = counts.data?.arrivals ?? 0;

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

    switch (state.view) {
      case 'progress':
        return (
          <ProgressView
            plantId={plantId}
            productionWarehouses={productionWarehouses}
            settings={settings.data}
            filters={state.progress}
            page={state.page}
            selectedId={state.id}
            onSearch={(progress) => go({ view: 'progress', progress })}
            onReset={() => go({ view: 'progress', progress: EMPTY_PROGRESS })}
            onPage={(page) => go({ view: 'progress', page })}
            {...sizeProps}
            /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-27 · #360). */
            onSelect={(id) =>
              setSearchParams(
                toSearchParams({ ...state, view: 'progress', id: id === state.id ? null : id }),
              )
            }
          />
        );
      case 'arrival':
        return (
          <ArrivalView
            plantId={plantId}
            productionWarehouses={productionWarehouses}
            filters={state.arrival}
            page={state.page}
            onSearch={(arrival) => go({ view: 'arrival', arrival })}
            onReset={() => go({ view: 'arrival', arrival: EMPTY_ARRIVAL })}
            onPage={(page) => go({ view: 'arrival', page })}
            {...sizeProps}
          />
        );
      case 'items':
        return (
          <ItemsView
            plantId={plantId}
            settings={settings.data}
            filters={state.items}
            page={state.page}
            onSearch={(items) => go({ view: 'items', items })}
            onReset={() => go({ view: 'items', items: EMPTY_ITEMS })}
            onPage={(page) => go({ view: 'items', page })}
            {...sizeProps}
          />
        );
      default:
        return (
          <RequestView
            plantId={plantId}
            productionWarehouses={productionWarehouses}
            onShowProgress={(id) => showView('progress', id)}
          />
        );
    }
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
      <div className="replenishment-views">
        <div role="group" aria-label={t.views.label}>
          {viewButton('request', t.views.request)}
          {viewButton('progress', active > 0 ? t.views.progressCount(active) : t.views.progress)}
          {viewButton('arrival', arrivals > 0 ? t.views.arrivalCount(arrivals) : t.views.arrival)}
          {viewButton('items', below > 0 ? t.views.itemsBelow(below) : t.views.items)}
        </div>
        <div className="replenishment-plant filter-field-surface">
          {(plants.data?.length ?? 0) > 1 && (
            <Select
              size="sm"
              aria-label={t.plant}
              value={plantId === null ? '' : String(plantId)}
              options={(plants.data ?? []).map((plant) => ({
                value: String(plant.plantId),
                label: plant.plantName,
              }))}
              onChange={(value) =>
                go({
                  plant: value,
                  progress: EMPTY_PROGRESS,
                  arrival: EMPTY_ARRIVAL,
                  items: EMPTY_ITEMS,
                })
              }
            />
          )}
          {(plants.data?.length ?? 0) === 1 && (
            <span className="field-note">{plants.data?.[0]?.plantName}</span>
          )}
          <span className="field-note">{t.today(formatDay(plantToday()))}</span>
        </div>
      </div>
      {body()}
    </>
  );
};
