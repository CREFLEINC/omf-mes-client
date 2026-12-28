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

export const WAREHOUSE_PATH = '/master-data/warehouse-location';

export const AUTO_SETTINGS_PATH = '/production/warehouse-replenishment-settings';

export const ProductionWarehouseReplenishmentScreen = () => {
  const navigate = useNavigate();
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

  if (searchParams.get('view') === ITEMS_VIEW_PARAM) {
    const moved = new URLSearchParams(searchParams);
    moved.delete('view');
    const query = moved.toString();
    return (
      <Navigate replace to={query === '' ? AUTO_SETTINGS_PATH : `${AUTO_SETTINGS_PATH}?${query}`} />
    );
  }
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
      <>
        <BoardFrame
          splitKey="omf-mes:replenishment:split"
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
                onUnpick={() => update({ id: null })}
              />
            ),
          }}
          detail={{
            label: t.detail.label,
            content: (
              <DetailPane
                plantId={plantId}
                requestId={state.id}
                productionWarehouses={productionWarehouses}
              />
            ),
            openKey: state.id === null ? null : String(state.id),
          }}
        />
        {state.creating && (
          <RequestForm
            plantId={plantId}
            productionWarehouses={productionWarehouses}
            onCancel={() => update({ creating: false })}
            onShowRequest={(id) => update({ page: 1, id, creating: false })}
          />
        )}
      </>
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
