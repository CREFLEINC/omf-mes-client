import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';

import { PageNav } from '../../patterns/page-nav';
import { useFitToViewport } from '../../patterns/po-board';
import { ErpProductionOrderFilterBar } from './filter-bar';
import {
  DEFAULT_FILTERS,
  LIST_PAGE_SIZE,
  LIST_PAGE_SIZES,
  type ListPageSize,
  readFilters,
  readPage,
  readSize,
  toListQuery,
  toSearchParams,
} from './filters';
import { ErpProductionOrderListPane } from './list-pane';
import { useItemNames, useStatusLookup, useStorageLocationNames, useUomLookup } from './lookups';
import { useErpProductionOrderList } from './queries';
import type { ErpProductionOrder } from './types';

const t = messages.erpProductionOrder;
const EMPTY_ROWS: ErpProductionOrder[] = [];

export const ErpProductionOrderScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const { splitRef, aboveRef } = useFitToViewport();

  const list = useErpProductionOrderList(toListQuery(filters, page, size));
  const status = useStatusLookup();
  const storageLocationOf = useStorageLocationNames();
  const uoms = useUomLookup();

  const rows = list.data?.items ?? EMPTY_ROWS;
  const itemNameOf = useItemNames(rows.map((row) => row.itemId));
  const meta = list.data?.page ?? { page, size: size ?? LIST_PAGE_SIZE, total: 0 };
  const isBeyondLast =
    meta.total > 0 && meta.page > Math.ceil(meta.total / (meta.size > 0 ? meta.size : 1));
  const names = {
    itemNameOf,
    uomNameOf: uoms.nameOf,
    storageLocationOf,
    statusNameOf: status.nameOf,
  };

  return (
    <div className="list-detail-workspace">
      <section
        ref={aboveRef}
        className="pane po-board-filter list-detail-filter"
        aria-label={t.panes.filters}
      >
        <ErpProductionOrderFilterBar
          appliedFilters={filters}
          statusOptions={status.options}
          onSearch={(next) => setSearchParams(toSearchParams(next, 1, size))}
          onReset={() => setSearchParams(toSearchParams(DEFAULT_FILTERS, 1, size))}
        />
      </section>
      <div ref={splitRef} className="po-board-split list-detail-split erp-data-list-only-split">
        <section className="pane list-detail-list" aria-label={t.panes.list}>
          <div className="po-board-list-head">
            <h2 className="pane-title">{t.panes.list}</h2>
            {list.data !== undefined && (
              <span className="po-board-list-count">
                {messages.common.paneList.count(list.data.page.total)}
              </span>
            )}
          </div>
          {list.isError ? (
            <AlertBanner variant="error" title={t.listLoadFailedTitle}>
              {t.loadFailedDescription}
            </AlertBanner>
          ) : (
            <>
              <ErpProductionOrderListPane
                rows={rows}
                isLoading={list.isPending}
                isBeyondLast={isBeyondLast}
                {...names}
              />
              {!list.isPending && (
                <PageNav<ListPageSize>
                  meta={meta}
                  sizes={LIST_PAGE_SIZES}
                  buttonSize="md"
                  onChangePage={(nextPage) =>
                    setSearchParams(toSearchParams(filters, nextPage, size))
                  }
                  onChangeSize={(nextSize) => setSearchParams(toSearchParams(filters, 1, nextSize))}
                />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
