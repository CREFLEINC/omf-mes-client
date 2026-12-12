import { Breadcrumb, Button, EmptyState, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { BoardFrame } from '../../patterns/board-frame';
import { ListEmpty } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { plantToday } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import {
  readItems,
  readPage,
  readPlant,
  toAutoSettingsParams,
  type AutoSettingsState,
} from './filters';
import { ItemFilterBar, ManagedItemsSection } from './items-view';
import { PAGE_SIZE, usePlants, useRuns, useSettings } from './queries';
import { PlantDefaultTime, WarehouseList, WarehouseRunHead } from './run-time-panel';
import { WAREHOUSE_PATH } from './screen';

const t = messages.productionWarehouseReplenishment;
const ta = t.autoSettings;
const hub = messages.common.inspectionHub;

export const AutoReplenishmentSettingsScreen = () => {
  const navigate = useNavigate();
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const state: AutoSettingsState = {
    plant: readPlant(searchParams),
    items: readItems(searchParams),
    page: readPage(searchParams),
  };
  const go = (next: Partial<AutoSettingsState>): void => {
    setSearchParams(toAutoSettingsParams({ ...state, page: 1, ...next }));
  };

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const runs = useRuns(plantId, plantToday());
  const warehouses = settings.data?.warehouses ?? [];
  const selected = warehouses.find((row) => String(row.warehouseId) === state.items.warehouse);
  const pick = (warehouseId: number | null): void =>
    go({ items: { ...state.items, warehouse: warehouseId === null ? '' : String(warehouseId) } });

  const header = (
    <ScreenHeader
      title={t.runTime.title}
      breadcrumb={
        <Breadcrumb
          items={[
            { label: t.breadcrumb.root },
            { label: t.breadcrumb.parent },
            { label: t.runTime.title },
          ]}
          aria-label={messages.common.shell.breadcrumb}
        />
      }
    />
  );

  const blocker = (): ReactNode => {
    if (plants.isError || settings.isError) {
      const retry = plants.isError ? plants.refetch : settings.refetch;
      return <LoadErrorAlert error={plants.error ?? settings.error} onRetry={() => void retry()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.noPlant} />;
    if (settings.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (settings.data.warehouses.length === 0) {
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
    return null;
  };

  const blocked = blocker();
  if (blocked !== null || plantId === null || settings.data === undefined) {
    return (
      <>
        {header}
        {blocked}
      </>
    );
  }

  const detail = (): ReactNode =>
    selected === undefined ? (
      <EmptyState size="sm" title={ta.pickTitle} description={ta.pickHint} />
    ) : (
      <div key={selected.warehouseId} className="replenishment-auto-detail">
        <WarehouseRunHead
          plantId={plantId}
          settings={settings.data}
          warehouse={selected}
          runs={runs.data}
        />
        <ManagedItemsSection
          plantId={plantId}
          settings={settings.data}
          filters={state.items}
          page={state.page}
          onPage={(page) => go({ page })}
          pageSize={pageSize}
          pageSizes={pageSizes}
          onPageSize={(size) => changePageSize(size)}
        />
      </div>
    );

  return (
    <>
      {header}
      <BoardFrame
        splitKey="omf-mes:replenishment-auto:split"
        initialRatio={0.3}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: ta.filterLabel,
          content: (
            <div className="pane po-board-filter">
              <ItemFilterBar
                plantId={plantId}
                filters={state.items}
                onSearch={(items) => go({ items })}
                trailing={
                  <PlantDefaultTime plantId={plantId} settings={settings.data} runs={runs.data} />
                }
              />
            </div>
          ),
        }}
        list={{
          label: ta.listLabel,
          count: warehouses.length,
          content: (
            <WarehouseList
              settings={settings.data}
              runs={runs.data}
              selectedId={selected?.warehouseId ?? null}
              onPick={(warehouseId) => pick(warehouseId)}
              onUnpick={() => pick(null)}
            />
          ),
        }}
        detail={{
          label: ta.detailLabel,
          content: detail(),
          openKey: selected === undefined ? null : String(selected.warehouseId),
        }}
      />
    </>
  );
};
