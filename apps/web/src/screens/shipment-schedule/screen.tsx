import { AlertBanner, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  toReference,
  useBusinessUnitOptions,
  useCustomerOptions,
  useShipToPartnerOptions,
  type DataScope,
  type LookupResult,
} from './lookups';
import { ShipmentDetailPane } from './detail-pane';
import { useLinkedRequest } from './shipment-queries';
import { PageNav } from './page-nav';
import { BoardFrame } from '../../patterns/board-frame';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import {
  EMPTY_PERIOD,
  readPeriodOrDefault,
  toPeriodQuery,
  validatePeriod,
  type PeriodInput,
} from './period';
import { PrintPreviewDialog } from './print-preview';
import { useItemLabels, useShipmentRequestDetail, useShipmentScheduleList } from './queries';
import { sessionKeys, type Session } from '../../patterns/session';
import { ShipmentFilterBar } from './shipment-filter-bar';
import { ShipmentTable } from './shipment-table';
import { nextSortKey, readSortKey, toSortQuery } from './sort';
import { SHIPMENT_PROGRESS_CODES } from './status-options';
import type { SelectOption, ShipmentRequestView } from './types';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  toFilterQuery,
  toSearchParams,
  type ShipmentFilters,
} from './filters';

const t = messages.shipmentSchedule;

const LIST_PAGE_SIZE = 50;

const EMPTY_ROWS: ShipmentRequestView[] = [];
const NO_SCOPES: readonly DataScope[] = [];
const NO_COUNTS: Readonly<Record<string, number>> = {};

const POSITIVE_INTEGER = /^\d+$/;

const readLinkId = (raw: string | null): number | null =>
  raw !== null && POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;

const CANCEL_PERMISSION = 'W-04-12';

const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));

export const ShipmentScheduleScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  const session = useQueryClient().getQueryData<Session>(sessionKeys.current) ?? null;

  const period = useMemo<PeriodInput>(() => readPeriodOrDefault(searchParams), [searchParams]);
  const filters = useMemo<ShipmentFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const sortKey = readSortKey(searchParams.get('sort'));

  const periodReason = validatePeriod(period);
  const listQuery =
    periodReason === null
      ? {
          ...toPeriodQuery(period),
          ...toFilterQuery(filters),
          ...toSortQuery(sortKey),
          ...(page > 1 ? { page } : {}),
          ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
        }
      : null;

  const list = useShipmentScheduleList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const customers = useCustomerOptions();
  const shipToPartners = useShipToPartnerOptions();
  const scopes = session?.scopes ?? NO_SCOPES;
  const businessUnits = useBusinessUnitOptions(scopes);
  const canAct =
    session?.permissions === undefined || session.permissions.includes(CANCEL_PERMISSION);
  const [detailRequestId, setDetailRequestId] = useState<number | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const requestDetail = useShipmentRequestDetail(detailRequestId);
  const itemLabel = useItemLabels((requestDetail.data?.lines ?? []).map((line) => line.itemId));

  const linkApprovalId = readLinkId(searchParams.get('approvalRequestId'));
  const linkShipmentId = readLinkId(searchParams.get('shipmentId'));
  const linked = useLinkedRequest({
    approvalRequestId: linkApprovalId,
    shipmentId: linkShipmentId,
  });
  const [openedFrom, setOpenedFrom] = useState<'approval' | 'shipment' | null>(null);

  useEffect(() => {
    if (linked.data === undefined || linked.data === null) return;

    setIsPrinting(false);
    setDetailRequestId(linked.data.shipmentRequestId);
    setOpenedFrom(linkApprovalId === null ? 'shipment' : 'approval');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked.data]);

  const linkMissing =
    (linkApprovalId !== null || linkShipmentId !== null) &&
    (linked.isError || (linked.isSuccess && linked.data === null));

  const openedOutOfPeriod =
    openedFrom !== null &&
    requestDetail.data !== undefined &&
    requestDetail.data.shipmentRequestId === detailRequestId &&
    (requestDetail.data.requestedShipDate < period.from ||
      (period.to !== '' && requestDetail.data.requestedShipDate > period.to));
  const applyQuery = (
    nextPeriod: PeriodInput,
    nextFilters: ShipmentFilters,
    nextSort: ReturnType<typeof readSortKey>,
    nextPage = 1,
  ): void => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextSort, nextPage));
  };

  const changeSort = (next: SortState | null): void => {
    applyQuery(period, filters, nextSortKey(sortKey, next));
  };

  const customerReference = toReference(
    customers,
    filters.customer === '' ? null : Number(filters.customer),
  );
  const shipToPartnerReference = toReference(
    shipToPartners,
    filters.shipToPartner === '' ? null : Number(filters.shipToPartner),
  );

  const retryReferences = (): void => {
    customers.refetch();
    shipToPartners.refetch();
  };

  const filterBar = (
    <div className="pane po-board-filter shipment-schedule-filter-stack">
      <ShipmentFilterBar
        appliedPeriod={period}
        appliedFilters={filters}
        businessUnitOptions={toSelectOptions(businessUnits)}
        customerOptions={toSelectOptions(customers)}
        shipToPartnerOptions={toSelectOptions(shipToPartners)}
        progressOptions={SHIPMENT_PROGRESS_CODES}
        erpCounts={list.data?.erpSendStatusCounts ?? NO_COUNTS}
        chipNames={{
          customer: describeReference(customerReference),
          shipToPartner: describeReference(shipToPartnerReference),
        }}
        onSearch={(nextPeriod, nextFilters) => {
          applyQuery(nextPeriod, nextFilters, sortKey);
        }}
        onRemoveFilter={(key) => {
          applyQuery(period, { ...filters, [key]: '' }, sortKey);
        }}
        onReset={() => {
          applyQuery(EMPTY_PERIOD, EMPTY_FILTERS, null);
        }}
      />
    </div>
  );

  const listContent = (
    <>
      {linkMissing && <AlertBanner variant="warning" title={t.bu012.linkedNotFound} />}
      {openedOutOfPeriod && requestDetail.data !== undefined && (
        <AlertBanner
          variant="info"
          title={t.bu012.outOfPeriod(requestDetail.data.shipmentRequestNo)}
        />
      )}
      {list.isError ? (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : (
        <>
          <ShipmentTable
            rows={rows}
            erpFiltered={filters.erp !== ''}
            isLoading={list.isPending && listQuery !== null}
            hasQuery={listQuery !== null}
            isBeyondLast={pageView.isBeyondLast}
            sortKey={sortKey}
            onSortChange={changeSort}
            customerLookup={customers}
            onFirstPage={() => {
              applyQuery(period, filters, sortKey);
            }}
            onRetryReferences={retryReferences}
            openedId={detailRequestId}
            onOpen={(shipmentRequestId) => {
              setIsPrinting(false);
              setDetailRequestId(shipmentRequestId);
              setOpenedFrom(null);
            }}
            onClose={() => {
              setDetailRequestId(null);
              setOpenedFrom(null);
            }}
          />
          {listQuery !== null && !list.isPending && (
            <PageNav
              view={pageView}
              onChange={(nextPage) => {
                applyQuery(period, filters, sortKey, nextPage);
              }}
              sizes={PAGE_SIZES}
              onChangeSize={(size) => {
                changePageSize(size);
              }}
            />
          )}
        </>
      )}
    </>
  );

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:shipment-schedule:split"
        initialRatio={0.55}
        splitter={{
          label: t.board.splitter,
          collapseLabel: t.board.listCollapse,
          expandLabel: t.board.listExpand,
        }}
        above={{ label: t.board.filters, content: filterBar }}
        list={{
          label: t.panes.list,
          count: listQuery === null || list.data === undefined ? undefined : pageView.total,
          content: listContent,
        }}
        detail={{
          label: t.board.detail,
          openKey: detailRequestId === null ? null : String(detailRequestId),
          content: (
            <ShipmentDetailPane
              requestId={detailRequestId}
              detail={requestDetail.data}
              error={requestDetail.isError ? requestDetail.error : null}
              onRetry={() => {
                void requestDetail.refetch();
              }}
              names={{
                customer: describeReference(
                  toReference(customers, requestDetail.data?.customerId ?? null),
                ),
                shipToPartner: describeReference(
                  toReference(shipToPartners, requestDetail.data?.shipToPartnerId ?? null),
                ),
              }}
              itemLabel={itemLabel}
              canAct={canAct}
              linkedBanner={
                openedFrom === 'approval' ? (
                  <AlertBanner variant="info" title={t.bu012.fromApproval}>
                    {t.bu012.fromApprovalNote}
                  </AlertBanner>
                ) : null
              }
              onPrint={() => {
                setIsPrinting(true);
              }}
            />
          ),
        }}
      />

      {detailRequestId !== null && isPrinting && requestDetail.data !== undefined && (
        <PrintPreviewDialog
          detail={requestDetail.data}
          names={{
            customer: describeReference(toReference(customers, requestDetail.data.customerId)),
            shipToPartner: describeReference(
              toReference(shipToPartners, requestDetail.data.shipToPartnerId),
            ),
            businessUnit:
              requestDetail.data.businessUnit?.businessUnitName ?? t.bu012.noBusinessUnit,
            item: (itemId) => {
              const label = itemLabel(itemId);
              return label === null ? String(itemId) : `${label.code} ${label.name}`;
            },
            printedBy: session?.userName ?? '',
          }}
          onClose={() => {
            setIsPrinting(false);
          }}
        />
      )}
    </>
  );
};
