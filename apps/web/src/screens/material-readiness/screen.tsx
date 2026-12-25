import type { MaterialReadinessLine, MaterialReadinessRequestLine } from '@omf-mes/api-client';
import { Breadcrumb, Button, EmptyState, Skeleton, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { BoardFrame } from '../../patterns/board-frame';
import { FilterChips } from '../../patterns/filter-chips';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { plantToday } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import { PAGE_SIZE, usePlants, useSettings } from '../production-warehouse-replenishment/queries';
import { ReadinessFilterBar } from './filter-bar';
import { ItemDetail } from './item-detail';
import { canRequestItem, ItemList } from './item-list';
import {
  combinedRequestLines,
  defaultFilters,
  earliestDue,
  itemRequestLines,
  lineKey,
  readState,
  requestPreview,
  STATUS_CODES,
  toQuery,
  toSearchParams,
  type ReadinessState,
  type RequestPreviewLine,
} from './model';
import { OrderDetail } from './order-detail';
import { canRequestOrder, orderId, OrderList } from './order-list';
import { useReadinessItems, useReadinessOrders, useRequestMaterials } from './queries';
import { RequestConfirmDialog } from './request-confirm-dialog';
import './material-readiness.css';

const t = messages.materialReadiness;
const common = messages.productionWarehouseReplenishment;
const hub = messages.common.inspectionHub;

interface PendingRequest {
  lines: MaterialReadinessRequestLine[];
  preview: RequestPreviewLine[];
  dueDate: string | null;
}

export const MaterialReadinessScreen = () => {
  const toast = useToast();
  const requestLockId = useId();
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const today = plantToday();
  const state = readState(searchParams, today);
  const isOrder = state.view === 'ORDER';
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [requestRound, setRequestRound] = useState(0);
  const [pending, setPending] = useState<PendingRequest | null>(null);

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === state.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const settings = useSettings(plantId);
  const query = plantId === null ? null : toQuery(plantId, state, pageSize);
  const orders = useReadinessOrders(isOrder ? query : null);
  const items = useReadinessItems(isOrder ? null : query);
  const list = isOrder ? orders : items;

  const request = useRequestMaterials((result) => {
    setPending(null);
    setExcluded(new Set());
    setRequestRound((round) => round + 1);
    toast.show({ variant: 'success', description: t.requested(result.requestedItemCount) });
  });

  const update = (next: Partial<ReadinessState>): void => {
    request.reset();
    setSearchParams(toSearchParams({ ...state, ...next }));
  };
  const send = (lines: MaterialReadinessRequestLine[]): void => {
    if (plantId === null) return;
    request.write({
      plantId,
      productionDateFrom: state.filters.from,
      productionDateTo: state.filters.to,
      lines,
    });
  };
  const ask = (
    lines: MaterialReadinessRequestLine[],
    sources: readonly MaterialReadinessLine[],
    dueDate: string | null,
  ): void => {
    request.reset();
    setPending({ lines, preview: requestPreview(lines, sources), dueDate });
  };
  const toggle = (id: string): void => {
    const next = new Set(excluded);
    if (!next.delete(id)) next.add(id);
    setExcluded(next);
  };

  const orderRows = orders.data?.items ?? [];
  const itemRows = items.data?.items ?? [];
  const pickedOrders = orderRows.filter(
    (row) => canRequestOrder(row) && !excluded.has(orderId(row)),
  );
  const pickedItems = itemRows.filter((row) => canRequestItem(row) && !excluded.has(lineKey(row)));
  const requestLines = isOrder ? combinedRequestLines(pickedOrders) : itemRequestLines(pickedItems);

  const detail = (): ReactNode => {
    if (isOrder) {
      const order = orderRows.find((row) => orderId(row) === state.id);
      return order === undefined ? (
        <EmptyState size="sm" title={t.orderDetail.pickTitle} />
      ) : (
        <OrderDetail
          key={`${state.id}:${String(requestRound)}`}
          order={order}
          isSaving={request.isSaving}
          onRequest={(lines) => ask(lines, order.lines, order.arrivalDueDate)}
        />
      );
    }
    const item = itemRows.find((row) => lineKey(row) === state.id);
    return item === undefined ? (
      <EmptyState size="sm" title={t.itemDetail.pickTitle} />
    ) : (
      <ItemDetail item={item} />
    );
  };

  const listContent = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    const shared = {
      busy: list.isPlaceholderData,
      selectedId: state.id,
      excluded,
      onToggle: toggle,
      onPick: (id: string) => update({ id }),
    };
    return (
      <>
        {request.error !== null && pending === null && <SaveErrorBanner error={request.error} />}
        {isOrder ? (
          <OrderList rows={orderRows} {...shared} />
        ) : (
          <ItemList rows={itemRows} {...shared} />
        )}
        {list.data.items.length > 0 && (
          <PageNav
            meta={{ page: state.page, size: pageSize, total: list.data.page.total }}
            sizes={pageSizes}
            buttonSize="md"
            onChangePage={(page) => update({ page, id: '' })}
            onChangeSize={changePageSize}
          />
        )}
        <p className="field-note readiness-note">{isOrder ? t.orders.note : t.items.note}</p>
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

    const counts = list.data?.statusCounts;
    return (
      <BoardFrame
        splitKey={`omf-mes:material-readiness:split:${state.view}`}
        initialRatio={isOrder ? 0.5 : 0.62}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.filters.label,
          content: (
            <div className="pane po-board-filter">
              <ReadinessFilterBar
                view={state.view}
                productionWarehouses={settings.data.warehouses}
                initial={defaultFilters(today)}
                filters={state.filters}
                onView={(view) => {
                  setExcluded(new Set());
                  update({ view, status: null, page: 1, id: '' });
                }}
                onSearch={(filters) => {
                  setExcluded(new Set());
                  update({ filters, page: 1, id: '' });
                  void list.refetch();
                }}
              />
            </div>
          ),
        }}
        list={{
          label: isOrder ? t.orders.label : t.items.label,
          count: list.data?.page.total,
          extra: (
            <FilterChips
              label={t.statusFilter}
              options={STATUS_CODES.map((code) => ({ value: code, label: t.status[code] }))}
              value={state.status}
              countOf={(code) => counts?.[code as keyof typeof counts] ?? 0}
              onChange={(value) =>
                update({
                  status: STATUS_CODES.find((code) => code === value) ?? null,
                  page: 1,
                  id: '',
                })
              }
            />
          ),
          action: (
            <>
              {requestLines.length === 0 && (
                <span id={requestLockId} className="visually-hidden">
                  {t.requestLock}
                </span>
              )}
              <Button
                size="sm"
                loading={request.isSaving}
                disabled={list.isPlaceholderData || requestLines.length === 0}
                aria-describedby={requestLines.length === 0 ? requestLockId : undefined}
                onClick={() =>
                  isOrder
                    ? ask(
                        requestLines,
                        pickedOrders.flatMap((order) => order.lines),
                        earliestDue(pickedOrders.map((order) => order.arrivalDueDate)),
                      )
                    : ask(
                        requestLines,
                        pickedItems,
                        earliestDue(pickedItems.map((item) => item.arrivalDueDate)),
                      )
                }
              >
                {isOrder
                  ? t.orders.request(pickedOrders.length)
                  : t.items.request(pickedItems.length)}
              </Button>
            </>
          ),
          content: listContent(),
        }}
        detail={{
          label: isOrder ? t.orderDetail.label : t.itemDetail.label,
          content: detail(),
          openKey: state.id === '' ? null : `${state.view}:${state.id}`,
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
      {pending !== null && (
        <RequestConfirmDialog
          lines={pending.preview}
          dueDate={pending.dueDate}
          isSaving={request.isSaving}
          error={request.error}
          onClose={() => setPending(null)}
          onProceed={() => send(pending.lines)}
        />
      )}
    </>
  );
};
