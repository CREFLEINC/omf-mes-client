import { Breadcrumb, Button, EmptyState, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardFrame } from '../../patterns/board-frame';
import { FilterChips } from '../../patterns/filter-chips';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { plantToday } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import {
  PAGE_SIZE,
  usePlants,
  useSettings,
  useWarehouses,
} from '../production-warehouse-replenishment/queries';
import { warehouseText } from '../production-warehouse-replenishment/types';
import { MovementFilterBar } from './filter-bar';
import {
  defaultFilters,
  readState,
  RESULT_CODES,
  toQuery,
  toRange,
  toSearchParams,
  type MovementState,
} from './model';
import { MovementDetail } from './movement-detail';
import { MovementList } from './movement-list';
import { useDownloadMovements, useMovements } from './queries';
import './warehouse-movement.css';

const t = messages.warehouseMovement;
const common = messages.productionWarehouseReplenishment;
const hub = messages.common.inspectionHub;

export const WarehouseMovementScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const today = plantToday();
  const state = readState(searchParams, today);

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const warehouses = useWarehouses(plantId);
  const query = plantId === null ? null : toQuery(plantId, state, pageSize);
  const list = useMovements(query);
  const download = useDownloadMovements(t.list.fileName(state.filters.from, state.filters.to));

  const update = (next: Partial<MovementState>): void => {
    setSearchParams(toSearchParams({ ...state, ...next }));
  };

  const listContent = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    return (
      <>
        {download.isError && (
          <LoadErrorAlert
            error={download.error}
            onRetry={() => {
              if (query !== null) download.mutate(query);
            }}
          />
        )}
        <MovementList
          rows={list.data.items}
          busy={list.isPlaceholderData}
          selectedId={state.id}
          onPick={(id) => update({ id })}
        />
        {list.data.items.length > 0 && (
          <PageNav
            meta={{ page: state.page, size: pageSize, total: list.data.page.total }}
            sizes={pageSizes}
            buttonSize="md"
            onChangePage={(page) => update({ page, id: null })}
            onChangeSize={changePageSize}
          />
        )}
        <p className="field-note movement-note">{t.list.note}</p>
      </>
    );
  };

  const body = (): ReactNode => {
    if (plants.isError || settings.isError) {
      const retry = plants.isError ? plants.refetch : settings.refetch;
      return <LoadErrorAlert error={plants.error ?? settings.error} onRetry={() => void retry()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null || query === null) return <EmptyState size="sm" title={common.noPlant} />;
    if (settings.isPending) return <Skeleton variant="rect" height="16rem" />;

    const production = settings.data.warehouses.map((row) => ({
      value: String(row.warehouseId),
      label: warehouseText(row.warehouseCode, row.warehouseName),
    }));
    const productionIds = new Set(production.map((row) => row.value));
    const material = (warehouses.data ?? [])
      .filter((row) => !row.isDefect && !productionIds.has(row.value))
      .map(({ value, label }) => ({ value, label }));
    const counts = list.data?.resultCounts;

    return (
      <BoardFrame
        splitKey="omf-mes:warehouse-movement:split"
        initialRatio={0.57}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.filters.label,
          content: (
            <div className="pane po-board-filter">
              <MovementFilterBar
                materialWarehouses={material}
                productionWarehouses={production}
                initial={defaultFilters(today)}
                filters={state.filters}
                onSearch={(filters) => {
                  update({ filters, page: 1, id: null });
                  void list.refetch();
                }}
              />
            </div>
          ),
        }}
        list={{
          label: t.list.label,
          count: list.data?.page.total,
          extra: (
            <FilterChips
              label={t.resultFilter}
              options={RESULT_CODES.map((code) => ({ value: code, label: t.result[code] }))}
              value={state.result}
              countOf={(code) => counts?.[code as keyof typeof counts] ?? 0}
              onChange={(value) =>
                update({
                  result: RESULT_CODES.find((code) => code === value) ?? null,
                  page: 1,
                  id: null,
                })
              }
            />
          ),
          action: (
            <Button
              size="sm"
              variant="outlined"
              disabled={download.isPending || (list.data?.items.length ?? 0) === 0}
              onClick={() => download.mutate(query)}
            >
              {t.list.download}
            </Button>
          ),
          content: listContent(),
        }}
        detail={{
          label: t.detail.label,
          content:
            state.id === null ? (
              <EmptyState size="sm" title={t.detail.pickTitle} />
            ) : (
              <MovementDetail
                key={state.id}
                itemId={state.id}
                range={toRange(plantId, state.filters)}
                endsToday={state.filters.to === today}
              />
            ),
          openKey: state.id === null ? null : String(state.id),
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
