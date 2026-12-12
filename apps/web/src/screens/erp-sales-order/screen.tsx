import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ERP_DATA_ORIENTATION_KEY } from '../erp-item/erp-data-parts';
import { ErpSalesOrderDetailPane, type DetailState } from './detail-pane';
import { ErpSalesOrderFilterBar } from './filter-bar';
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

export const ErpSalesOrderScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const list = useSalesOrderList(toListQuery(filters, page, size));
  const detail = useSalesOrderDetail(selectedId);
  const partners = usePartnerLookup();
  const uoms = useUomLookup(selectedId !== null);
  const status = useSalesOrderStatusLookup();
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
            {list.isError && (
              <AlertBanner variant="error" title={t.listLoadFailedTitle}>
                {t.loadFailedDescription}
              </AlertBanner>
            )}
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
