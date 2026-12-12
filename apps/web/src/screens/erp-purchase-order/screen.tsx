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

const ERP_SYNC_PATH = '/master-data/integration-sync';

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
  const go = (params: URLSearchParams): void => {
    setSearchParams(withListSort(params, sort));
  };
  const detail = usePurchaseOrderDetail(selectedId);
  const suppliers = useSupplierLookup();
  const plants = usePlantLookup();
  const status = useStatusLookup();
  const uoms = useUomLookup(selectedId !== null);
  const orderTypes = useCodeLookup('ORDER_TYPE');
  const purchaseGroups = useCodeLookup('PUR_GROUP');
  const storageLocations = useCodeLookup('SL_TYPE', selectedId !== null);
  const lines = detail.data?.lines ?? [];
  const itemNameOf = useItemNames(lines.map((line) => line.itemId));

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
            {list.isError && (
              <AlertBanner variant="error" title={t.listLoadFailedTitle}>
                {t.loadFailedDescription}
              </AlertBanner>
            )}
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
