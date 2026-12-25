import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  usePaused,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { issueRequestRowsOf, type IssueRequestRow } from '../pop-home/issue-requests';
import { useLocationNames } from '../pop-location-label/use-location-names';
import { useUomCodes } from '../pop-stock-inquiry/queries';
import type { UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { issueRequestColumns } from './columns';
import {
  filterRequests,
  REQUEST_STATES,
  requestItemsOf,
  requestPlacesOf,
  type RequestItem,
  type RequestPlace,
  type RequestStateChoice,
} from './model';
import { DONE_LIMIT, issueRequestKeys, useRequestDetail, useRequestList } from './queries';

const t = messages.popIssueRequests;
const home = messages.popChrome.home;
const stock = messages.popStockInquiry;

const ROW_PAUSE_MS = 120;

const itemState = (item: RequestItem, isDone: boolean) => {
  if (isDone || item.remainingQty === 0) return { text: t.items.done, tone: undefined };
  if (item.hasNoStock) return { text: t.items.noStock, tone: 'psi-bad' };

  return item.pickedQty > 0
    ? { text: t.items.picking, tone: 'psi-new' }
    : { text: t.items.waiting, tone: undefined };
};

export const PcIssueRequests = ({ warehouseId }: { warehouseId: number | null }) => {
  const queryClient = useQueryClient();
  const uomOf = useUomCodes();
  const placeNameOf = useLocationNames(warehouseId);
  const [state, setState] = useState<RequestStateChoice>('OPEN');
  const [due, setDue] = useState<UnitPeriod | null>(null);
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [itemId, setItemId] = useState<number | null>(null);

  const open = useRequestList(warehouseId, false, state !== 'DONE');
  const done = useRequestList(warehouseId, true, state === 'ALL' || state === 'DONE');
  const wanted = state === 'ALL' ? [open, done] : [state === 'DONE' ? done : open];
  const failed = wanted.filter((list) => list.isError);
  const isListPending = wanted.some((list) => list.isPending);
  const sorted = useMemo(() => {
    const today = plantToday();

    return [
      ...issueRequestRowsOf(open.data?.orders ?? [], today),
      ...issueRequestRowsOf(done.data?.orders ?? [], today).reverse(),
    ];
  }, [open.data, done.data]);
  const rows = useMemo(() => filterRequests(sorted, { state, due, q }), [sorted, state, due, q]);
  const openId = rows.some((row) => row.pickingOrderId === selectedId) ? selectedId : null;
  const openRow = rows.find((row) => row.pickingOrderId === openId);
  const settledId = usePaused(openId, ROW_PAUSE_MS);
  const isSettling = settledId !== openId;
  const detail = useRequestDetail(isSettling ? null : openId);
  const items = useMemo(
    () => (detail.data === undefined ? [] : requestItemsOf(detail.data)),
    [detail.data],
  );
  const places = useMemo(
    () => (detail.data === undefined ? [] : requestPlacesOf(detail.data)),
    [detail.data],
  );
  const shownPlaces =
    itemId === null ? places : places.filter((candidate) => candidate.itemId === itemId);

  const select = (id: number | null): void => {
    setSelectedId(id);
    setItemId(null);
  };

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: issueRequestKeys.all });
  };

  const reset = (): void => {
    setState('OPEN');
    setDue(null);
    setQ('');
    select(null);
  };

  usePcShortcuts({ F8: refresh });
  usePcRowKeys({ ids: rows.map((row) => row.pickingOrderId), current: openId, onMove: select });

  const itemColumns: PcColumn<RequestItem>[] = [
    pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
    pcMidColumn('state', t.state, 90, (row) => {
      const { text, tone } = itemState(row, openRow?.isDone === true);

      return <span className={tone}>{text}</span>;
    }),
    pcQtyColumn('remaining', t.items.remaining, 84, (row) => formatQty(row.remainingQty)),
    pcQtyColumn('requested', t.items.requested, 84, (row) => formatQty(row.requestedQty)),
    pcQtyColumn('picked', t.items.picked, 84, (row) => formatQty(row.pickedQty)),
    pcMidColumn('uom', stock.columns.uom, 54, (row) =>
      typeof row.uom === 'number' ? uomOf(row.uom) : row.uom,
    ),
    pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => row.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 140,
      render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
    },
  ];

  const placeColumns: PcColumn<RequestPlace>[] = [
    pcTextColumn('location', t.lots.location, 170, (row) =>
      placeNameOf(row.locationId, row.locationCode),
    ),
    pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => row.itemCode),
    pcTextColumn('lotNo', stock.detail.lotNo, undefined, (row) => row.lotNo ?? stock.none),
    pcQtyColumn('planned', t.lots.planned, 96, (row) => formatQty(row.plannedQty)),
    pcQtyColumn('picked', t.items.picked, 84, (row) => formatQty(row.pickedQty)),
    pcMidColumn('state', t.state, 70, (row) =>
      row.isHeld ? <span className="psi-warn">{t.lots.held}</span> : stock.none,
    ),
  ];

  const isDetailLoading = openId !== null && (isSettling || detail.isPending);
  const detailFailed = detail.isError ? (
    <PcLoadFailed
      title={t.detailFailed}
      retryLabel={stock.retry}
      onRetry={() => void detail.refetch()}
    />
  ) : null;

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSelect
            label={t.state}
            value={state}
            options={REQUEST_STATES.map((value) => ({ value, text: t.states[value] }))}
            onChange={(next) => {
              setState(next);
              select(null);
            }}
          />
          <PeriodField
            label={home.issueDue}
            value={due}
            onChange={setDue}
            onAll={() => {
              setDue(null);
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.search}
            value={q}
            onChange={setQ}
            onSubmit={refresh}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            onReset={reset}
            onSubmit={refresh}
          />
        </div>

        <PcSplit axis="y" name="issue-requests">
          <PcSection
            title={t.list}
            head={
              isListPending || failed.length > 0 ? null : (
                <>
                  <span className="psi-note">{home.issueCount(rows.length)}</span>
                  {wanted.some((list) => list.data?.truncated) ? (
                    <span className="psi-note">{t.onlyRecent(DONE_LIMIT)}</span>
                  ) : null}
                </>
              )
            }
          >
            <PcGrid
              key={state}
              label={t.list}
              storageKey="omf-mes:pop-pc:columns:issue-requests"
              columns={[
                ...issueRequestColumns(),
                pcTextColumn<IssueRequestRow>(
                  'requestNo',
                  t.requestNo,
                  170,
                  (row) => row.requestNo ?? stock.none,
                ),
              ]}
              rows={rows}
              rowKey={(row) => String(row.pickingOrderId)}
              isCurrent={(row) => row.pickingOrderId === openId}
              revealKey={openId}
              isLoading={warehouseId !== null && isListPending}
              onRowClick={(row) => {
                select(row.pickingOrderId);
              }}
              empty={
                warehouseId === null ? (
                  stock.empty.awaitingWarehouse
                ) : failed.length > 0 ? (
                  <PcLoadFailed
                    title={home.issueFailed}
                    retryLabel={stock.retry}
                    onRetry={() => {
                      failed.forEach((list) => void list.refetch());
                    }}
                  />
                ) : (
                  t.empty
                )
              }
            />
          </PcSection>

          <PcSplit axis="x" name="issue-requests:items" className="is-request">
            <PcSection
              title={t.items.title}
              head={
                openRow === undefined ? null : (
                  <>
                    <span className="psi-note">{openRow.requestNo}</span>
                    {detail.data === undefined ? null : (
                      <span className="psi-note">{stock.counts.items(items.length)}</span>
                    )}
                  </>
                )
              }
            >
              <PcGrid
                key={openId}
                label={t.items.title}
                storageKey="omf-mes:pop-pc:columns:issue-request-items"
                columns={itemColumns}
                rows={items}
                rowKey={(row) => String(row.itemId)}
                isCurrent={(row) => row.itemId === itemId}
                isLoading={isDetailLoading}
                onRowClick={(row) => {
                  setItemId(row.itemId === itemId ? null : row.itemId);
                }}
                empty={detailFailed ?? (openId === null ? t.awaiting : t.noItems)}
              />
            </PcSection>
            <PcSection title={t.lots.title}>
              <PcGrid
                key={openId}
                label={t.lots.title}
                storageKey="omf-mes:pop-pc:columns:issue-request-places"
                columns={placeColumns}
                rows={shownPlaces}
                rowKey={(row) => row.key}
                rowClass={() => 'is-fixed'}
                isLoading={isDetailLoading}
                empty={openId === null || detail.isError ? null : t.lots.empty}
              />
            </PcSection>
          </PcSplit>
        </PcSplit>
      </PuScreen>
    </main>
  );
};
