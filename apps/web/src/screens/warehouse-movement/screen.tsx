import { AlertBanner, Breadcrumb, Button, EmptyState, Skeleton } from '@crefle/web-ui';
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
  DOCUMENT_STATUS_CODES,
  documentNoOf,
  movementRowKey,
  readState,
  RESULT_CODES,
  toDocumentQuery,
  toQuery,
  toRange,
  toSearchParams,
  type MovementState,
} from './model';
import { MovementDetail } from './movement-detail';
import { MovementDocumentList } from './movement-document-list';
import { MovementList } from './movement-list';
import {
  DOWNLOAD_LIMIT,
  DownloadTooLargeError,
  useDownloadMovementDocuments,
  useDownloadMovements,
  useMovementDocuments,
  useMovements,
} from './queries';
import './warehouse-movement.css';

const t = messages.warehouseMovement;
const common = messages.productionWarehouseReplenishment;
const hub = messages.common.inspectionHub;

export const WarehouseMovementScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const today = plantToday();
  const state = readState(searchParams, today);
  const isDocument = state.view === 'DOCUMENT';

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const warehouses = useWarehouses(plantId);
  const { from, to } = state.filters;
  const itemQuery = plantId === null || isDocument ? null : toQuery(plantId, state, pageSize);
  const documentQuery =
    plantId === null || !isDocument ? null : toDocumentQuery(plantId, state, pageSize);
  const items = useMovements(itemQuery);
  const documents = useMovementDocuments(documentQuery);
  const list = isDocument ? documents : items;
  const itemDownload = useDownloadMovements(t.list.fileName(from, to));
  const documentDownload = useDownloadMovementDocuments(t.documents.fileName(from, to));
  const download = isDocument ? documentDownload : itemDownload;
  const startDownload = (): void => {
    if (documentQuery !== null) documentDownload.mutate(documentQuery);
    if (itemQuery !== null) itemDownload.mutate(itemQuery);
  };

  const update = (next: Partial<MovementState>): void => {
    if ('filters' in next || 'result' in next || 'documentStatus' in next) {
      itemDownload.reset();
      documentDownload.reset();
    }
    setSearchParams(toSearchParams({ ...state, ...next }));
  };

  const listContent = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    return (
      <>
        {download.error instanceof DownloadTooLargeError ? (
          <AlertBanner variant="warning">{t.list.downloadTooMany(DOWNLOAD_LIMIT)}</AlertBanner>
        ) : (
          download.isError && <LoadErrorAlert error={download.error} onRetry={startDownload} />
        )}
        {isDocument ? (
          <MovementDocumentList
            rows={documents.data?.items ?? []}
            busy={documents.isPlaceholderData}
            selectedKey={state.documentRow}
            onPick={(row) =>
              update(
                row === null
                  ? { id: null, documentRow: '' }
                  : { id: row.itemId, documentRow: movementRowKey(row) },
              )
            }
          />
        ) : (
          <MovementList
            rows={items.data?.items ?? []}
            busy={items.isPlaceholderData}
            selectedId={state.id}
            onPick={(id) => update({ id })}
          />
        )}
        {list.data.items.length > 0 && (
          <PageNav
            meta={{ page: state.page, size: pageSize, total: list.data.page.total }}
            sizes={pageSizes}
            buttonSize="md"
            onChangePage={(page) => update({ page, id: null })}
            onChangeSize={changePageSize}
          />
        )}
        <p className="field-note movement-note">{isDocument ? t.documents.note : t.list.note}</p>
      </>
    );
  };

  const body = (): ReactNode => {
    if (plants.isError || settings.isError) {
      const retry = plants.isError ? plants.refetch : settings.refetch;
      return <LoadErrorAlert error={plants.error ?? settings.error} onRetry={() => void retry()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={common.noPlant} />;
    if (settings.isPending) return <Skeleton variant="rect" height="16rem" />;

    const production = settings.data.warehouses.map((row) => ({
      value: String(row.warehouseId),
      label: warehouseText(row.warehouseCode, row.warehouseName),
    }));
    const productionIds = new Set(production.map((row) => row.value));
    const material = (warehouses.data ?? [])
      .filter((row) => !row.isDefect && !productionIds.has(row.value))
      .map(({ value, label }) => ({ value, label }));
    const itemCounts = items.data?.resultCounts;
    const documentCounts = documents.data?.statusCounts;
    const filterChips = isDocument ? (
      <FilterChips
        label={t.documentStatusFilter}
        options={DOCUMENT_STATUS_CODES.map((code) => ({
          value: code,
          label: t.documentStatus[code],
        }))}
        value={state.documentStatus}
        countOf={(code) => documentCounts?.[code as keyof typeof documentCounts] ?? 0}
        onChange={(value) =>
          update({
            documentStatus: DOCUMENT_STATUS_CODES.find((code) => code === value) ?? null,
            page: 1,
            id: null,
          })
        }
      />
    ) : (
      <FilterChips
        label={t.resultFilter}
        options={RESULT_CODES.map((code) => ({ value: code, label: t.result[code] }))}
        value={state.result}
        countOf={(code) => itemCounts?.[code as keyof typeof itemCounts] ?? 0}
        onChange={(value) =>
          update({
            result: RESULT_CODES.find((code) => code === value) ?? null,
            page: 1,
            id: null,
          })
        }
      />
    );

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
                view={state.view}
                materialWarehouses={material}
                productionWarehouses={production}
                initial={defaultFilters(today)}
                filters={state.filters}
                onView={(view) =>
                  update({
                    view,
                    filters: { ...state.filters, direction: '' },
                    result: null,
                    documentStatus: null,
                    page: 1,
                    id: null,
                  })
                }
                onSearch={(filters) => {
                  update({ filters, page: 1, id: null });
                  void list.refetch();
                }}
              />
            </div>
          ),
        }}
        list={{
          label: isDocument ? t.documents.label : t.list.label,
          count: list.data?.page.total,
          extra: filterChips,
          action: (
            <Button
              size="sm"
              variant="outlined"
              disabled={download.isPending || (list.data?.items.length ?? 0) === 0}
              onClick={startDownload}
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
              <EmptyState
                size="sm"
                title={isDocument ? t.documents.pickTitle : t.detail.pickTitle}
              />
            ) : (
              <MovementDetail
                key={state.id}
                itemId={state.id}
                range={toRange(plantId, state.filters)}
                endsToday={state.filters.to === today}
                currentDocumentNo={documentNoOf(state.documentRow)}
              />
            ),
          openKey: state.id === null ? null : `${String(state.id)}:${state.documentRow}`,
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
