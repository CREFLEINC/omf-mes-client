import { Link } from 'react-router';
import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { activeLocale, messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DatePicker } from '../../patterns/date-picker';
import { Select } from '../../patterns/select';
import { ItemPickerDialog } from '../../patterns/item-picker';
import { ItemSpecEntry } from '../../patterns/item-spec';
import { runRequest, toApiError } from '../../patterns/request';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { productionOrderKeys, toProductionOrderFact } from './queries';
import {
  defaultReceiptWarehouse,
  goesToInProcessWarehouse,
  isInProcessWarehouse,
} from './receipt-warehouse';
import { receiptWarehouseLabel } from './process/work-order-overview';
import type { ProductionOrderFact } from './types';
import { useUomReferenceLookup } from './reference-lookups';

const ti = messages.erpWorkOrderFlow.internalOrder;
const DATE_LOCALE = { ko: 'ko-KR', vi: 'vi-VN' } as const;

function OrderError({ error }: { error: unknown }) {
  if (!error) return null;
  const failure = toApiError(error);
  const message =
    failure.kind === 'conflict'
      ? failure.message
      : 'errors' in failure && Array.isArray(failure.errors)
        ? failure.errors.map((entry) => entry.message).join(' ')
        : '';
  return <AlertBanner variant="error">{message || ti.requestFailed}</AlertBanner>;
}

const warehouseOption = (row: { warehouseCode: string; warehouseName: string }) => ({
  value: row.warehouseCode,
  label: `${row.warehouseName} (${row.warehouseCode})`,
});

export function CreateInternalOrderDialog({
  plants,
  plantUnavailableMessage,
  onClose,
  onCreated,
}: {
  plants: readonly { value: string; label: string }[];
  plantUnavailableMessage: string;
  onClose: () => void;
  onCreated: (orderNo: string) => void;
}) {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);
  const units = useUomReferenceLookup();
  const [item, setItem] = useState<{
    id: number;
    label: string;
    uomId: number;
    itemTypeCode: string;
  } | null>(null);
  const unit = units.entries.find((entry) => entry.value === String(item?.uomId))?.label;
  const [qty, setQty] = useState('');
  const [chosenPlant, setChosenPlant] = useState('');
  const plant =
    plants.length === 1 ? plants[0] : plants.find((entry) => entry.value === chosenPlant);
  const plantId = plant ? Number(plant.value) : undefined;
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [chosenWarehouse, setChosenWarehouse] = useState('');
  const warehouses = useQuery({
    queryKey: ['internal-order-warehouses', plantId],
    enabled: plantId !== undefined,
    queryFn: (context) => fetchWarehouseList(context, client, { plantId }),
  });
  const receiptOptions = (warehouses.data?.items ?? [])
    .filter(
      (row) =>
        row.isActive &&
        !row.isDefect &&
        !row.isExternal &&
        row.warehouseTypeCode !== 'MATERIAL' &&
        !isInProcessWarehouse(row) &&
        row.warehouseCode.length <= 7,
    )
    .map(warehouseOption);
  const semiFinished = goesToInProcessWarehouse(item?.itemTypeCode);
  const inProcess = semiFinished ? warehouses.data?.items.find(isInProcessWarehouse) : undefined;
  const storageLocationCode =
    chosenWarehouse ||
    (item === null || semiFinished
      ? ''
      : (defaultReceiptWarehouse(receiptOptions, (option) => option.value)?.value ?? ''));
  const [requestKey, setRequestKey] = useState(() => createIdempotencyKey());
  const create = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/internal', {
          params: { header: { 'Idempotency-Key': requestKey } },
          body: {
            plantId,
            itemId: item!.id,
            orderQty: Number(qty),
            ...(plannedStartDate ? { plannedStartDate } : {}),
            ...(inProcess === undefined ? { storageLocationCode } : {}),
          },
        }),
      ),
    onSuccess: (order) => {
      void queryClient.invalidateQueries({ queryKey: productionOrderKeys.all });
      onCreated(order.productionOrderNo);
    },
  });
  const valid = Boolean(
    plantId !== undefined &&
    item &&
    Number.isFinite(Number(qty)) &&
    Number(qty) > 0 &&
    (storageLocationCode || inProcess),
  );
  if (plants.length === 0) {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        title={ti.createTitle}
        showCloseButton={false}
        onClose={onClose}
        footer={
          <Button variant="outlined" onClick={onClose}>
            {ti.close}
          </Button>
        }
      >
        <AlertBanner variant="warning" title={plantUnavailableMessage} />
      </Dialog>
    );
  }
  if (picking && plantId !== undefined) {
    return (
      <ItemPickerDialog
        multiple={false}
        compact
        showAvailability={false}
        productionPlantId={plantId}
        emptyText={ti.noItems}
        confirmLabel={ti.select}
        onClose={() => setPicking(false)}
        onConfirm={([row]) => {
          if (row) {
            setItem({
              id: row.itemId,
              uomId: row.baseUomId,
              itemTypeCode: row.itemTypeCode,
              label: `${row.itemName} (${row.itemCode})`,
            });
            setChosenWarehouse('');
            setRequestKey(createIdempotencyKey());
          }
          setPicking(false);
        }}
      />
    );
  }
  return (
    <Dialog
      open
      title={ti.createTitle}
      className="dialog-icon-add erp-wo-plan-add-dialog mes-order-create-dialog"
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={create.isPending} onClick={onClose}>
            {ti.cancel}
          </Button>
          <Button form="mes-internal-order" type="submit" disabled={!valid || create.isPending}>
            {ti.createAndOpen}
          </Button>
        </>
      }
    >
      <form
        id="mes-internal-order"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) create.mutate();
        }}
      >
        <div className="erp-wo-plan-add-form">
          {plants.length > 1 && (
            <div className="field-cell">
              <span className="field-label">{ti.plant}</span>
              <Select
                aria-label={ti.plant}
                value={chosenPlant}
                options={[{ value: '', label: ti.choosePlant }, ...plants]}
                disabled={create.isPending}
                onChange={(value) => {
                  setChosenPlant(value);
                  setItem(null);
                  setChosenWarehouse('');
                  setRequestKey(createIdempotencyKey());
                  create.reset();
                }}
              />
            </div>
          )}
          <div className="field-cell">
            <span className="field-label" id="mes-production-item-label">
              {ti.item} *
            </span>
            <Button
              type="button"
              variant="outlined"
              aria-describedby="mes-production-item-label"
              aria-haspopup="dialog"
              disabled={plantId === undefined || create.isPending}
              onClick={() => setPicking(true)}
            >
              {item?.label ?? ti.chooseItem}
            </Button>
          </div>
          <div className="mes-order-fields">
            <div className="field-cell">
              <label className="field-label" htmlFor="mes-order-qty">
                {ti.qty}
                {unit ? ` (${unit})` : ''}
              </label>
              <TextField
                id="mes-order-qty"
                fullWidth
                inputMode="decimal"
                required
                value={qty}
                disabled={create.isPending}
                onChange={(event) => {
                  setQty(event.target.value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">{ti.plannedStartDate}</span>
              <DatePicker
                aria-label={ti.plannedStartDate}
                placeholder={ti.chooseDate}
                value={plannedStartDate}
                disabled={create.isPending}
                onChange={(value) => {
                  setPlannedStartDate(value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">
                {ti.fgWarehouse}
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </span>
              <Select
                aria-label={ti.fgWarehouse}
                value={inProcess?.warehouseCode ?? storageLocationCode}
                options={
                  inProcess
                    ? [warehouseOption(inProcess)]
                    : [
                        ...(storageLocationCode === ''
                          ? [{ value: '', label: ti.chooseWarehouse }]
                          : []),
                        ...receiptOptions,
                      ]
                }
                disabled={
                  plantId === undefined ||
                  warehouses.isPending ||
                  inProcess !== undefined ||
                  create.isPending
                }
                onChange={(value) => {
                  setChosenWarehouse(value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
              <OrderError error={warehouses.error} />
            </div>
          </div>
        </div>
        <OrderError error={create.error} />
      </form>
    </Dialog>
  );
}

const receiptStatusLabel = ti.receiptStatus;

function dateLabel(date?: string | null) {
  return date ? (
    <time className="nowrap-cell" dateTime={date}>
      {date}
    </time>
  ) : (
    ti.unassigned
  );
}

const ERP_CANDIDATES_PER_PAGE = 5;

export function InternalOrderLinkDialog({
  id,
  uomId,
  item,
  plannedQty,
  current,
  onClose,
}: {
  id: number;
  uomId: number;
  item?: { itemCode: string; itemName: string };
  plannedQty: number;
  current: ProductionOrderFact;
  onClose: () => void;
}) {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [erpOrderNo, setErpOrderNo] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const path = { productionOrderId: id };
  const queryKey = ['internal-order-erp-link', id];
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const review = useQuery({
    queryKey,
    refetchInterval: (query) =>
      query.state.data?.receipts.some((row) => row.status === 'QUEUED') ? 5000 : false,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      runRequest(() =>
        client.GET('/planning/production-orders/{productionOrderId}/erp-link', {
          params: { path },
          signal,
        }),
      ),
  });
  const candidates = useQuery({
    queryKey: ['mes-erp-link-candidates', id, term, page, ERP_CANDIDATES_PER_PAGE],
    enabled: review.isSuccess && !review.data?.erpOrderNo,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              linkTargetFor: id,
              ...(term.trim() ? { q: term.trim() } : {}),
              page,
              size: ERP_CANDIDATES_PER_PAGE,
            },
          },
          signal,
        }),
      ),
  });
  const eligible = candidates.data?.items ?? [];
  const target = eligible.find((row) => row.productionOrderNo === erpOrderNo);
  const units = useUomReferenceLookup();
  const unit = units.entries.find((entry) => entry.value === String(uomId))?.label ?? '';
  const format = (quantity: number) =>
    `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(quantity)} ${unit}`.trim();
  const connect = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}/erp-link', {
          params: { path },
          body: {
            erpOrderNo: erpOrderNo.trim(),
            mesVersion: current.versionNo,
            erpVersion: target?.versionNo,
            plannedQty,
          },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      void queryClient.invalidateQueries({ queryKey: ['production-orders'] });
    },
  });
  const send = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}/erp-link/receipts', {
          params: { path },
          body: { workOrderIds: selected },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setSelected([]);
    },
  });
  const busy = connect.isPending || send.isPending;
  return (
    <Dialog
      open
      title={review.data?.erpOrderNo ? ti.link.infoTitle : ti.link.title}
      className="dialog-icon-link mes-erp-link-dialog"
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            {ti.close}
          </Button>
          {!review.data?.erpOrderNo && (
            <Button disabled={!target || busy} onClick={() => connect.mutate()}>
              {ti.link.connect}
            </Button>
          )}
        </>
      }
    >
      <dl className="mes-link-overview">
        <div className="mes-link-status">
          <dt>{ti.link.erpOrderNo}</dt>
          <dd>{(review.data ? review.data.erpOrderNo : current.erpOrderNo) ?? ti.notLinked}</dd>
        </div>
        <div>
          <dt>{ti.link.itemCode}</dt>
          <dd>{item?.itemCode ?? '—'}</dd>
        </div>
        <div>
          <dt>{ti.link.itemName}</dt>
          <dd>{item?.itemName ?? '—'}</dd>
        </div>
        <ItemSpecEntry of={{ itemCode: item?.itemCode }} />
        <div>
          <dt>{ti.link.orderQty}</dt>
          <dd>{format(current.orderQty)}</dd>
        </div>
        <div>
          <dt>{ti.plannedStartDate}</dt>
          <dd>{current.plannedStartDate ?? ti.unassigned}</dd>
        </div>
      </dl>
      {review.isPending && (
        <p className="mes-link-note" role="status">
          {ti.link.checking}
        </p>
      )}
      {review.data && !review.data.erpOrderNo && (
        <div className="erp-wo-plan-add-form">
          <div className="field-cell">
            <label htmlFor="mes-erp-search" className="field-label">
              {ti.link.search}
            </label>
            <TextField
              id="mes-erp-search"
              fullWidth
              placeholder={ti.link.searchPlaceholder}
              value={term}
              disabled={busy}
              onChange={(event) => {
                setTerm(event.target.value);
                setPage(1);
                setErpOrderNo('');
              }}
            />
          </div>
          <div className="erp-wo-dense-table-scroll">
            <table className="erp-wo-dense-table" aria-label={ti.link.candidates}>
              <thead>
                <tr>
                  <th scope="col">{ti.link.erpOrderNo}</th>
                  <th className="numeric">{ti.link.orderQty}</th>
                  <th className="numeric">{ti.link.unplannedAfter}</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((row) => (
                  <tr
                    key={row.productionOrderId}
                    onClick={() => !busy && setErpOrderNo(row.productionOrderNo)}
                  >
                    <td>
                      <label className="mes-link-candidate">
                        <input
                          type="radio"
                          name="mes-erp-order"
                          disabled={busy}
                          checked={erpOrderNo === row.productionOrderNo}
                          onChange={() => setErpOrderNo(row.productionOrderNo)}
                        />
                        {row.productionOrderNo}
                      </label>
                    </td>
                    <td className="numeric" data-align="end">
                      {format(row.orderQty)}
                    </td>
                    <td className="numeric" data-align="end">
                      {format(row.orderQty - plannedQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {candidates.isPending && (
            <p className="mes-link-note" role="status">
              {ti.link.loadingCandidates}
            </p>
          )}
          {candidates.isSuccess && eligible.length === 0 && (
            <p className="mes-link-note" role="status">
              {term.trim() ? ti.link.noMatch : ti.link.noCandidates}
            </p>
          )}
          {(page > 1 || (candidates.data?.page.total ?? 0) > ERP_CANDIDATES_PER_PAGE) && (
            <div className="mes-order-fields">
              <Button
                variant="outlined"
                disabled={page === 1 || busy}
                onClick={() => {
                  setPage(page - 1);
                  setErpOrderNo('');
                }}
              >
                {ti.link.prev}
              </Button>
              <Button
                variant="outlined"
                disabled={
                  page * ERP_CANDIDATES_PER_PAGE >= (candidates.data?.page.total ?? 0) || busy
                }
                onClick={() => {
                  setPage(page + 1);
                  setErpOrderNo('');
                }}
              >
                {ti.link.next}
              </Button>
            </div>
          )}
          <section className="mes-link-comparison" aria-labelledby="mes-link-comparison-title">
            <h3 id="mes-link-comparison-title">{ti.link.comparison}</h3>
            <div className="erp-wo-dense-table-scroll">
              <table className="erp-wo-dense-table" aria-labelledby="mes-link-comparison-title">
                <thead>
                  <tr>
                    <th>{ti.link.field}</th>
                    <th>{ti.link.current}</th>
                    <th>{ti.link.after}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">{ti.link.orderQty}</th>
                    <td data-align="end">{format(current.orderQty)}</td>
                    <td data-align="end">{target ? format(target.orderQty) : '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row">{ti.plannedStartDate}</th>
                    <td data-align="center">{dateLabel(current.plannedStartDate)}</td>
                    <td data-align="center">{target ? dateLabel(target.plannedStartDate) : '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row">{ti.fgWarehouse}</th>
                    <td>{receiptWarehouseLabel(current)}</td>
                    <td>{target ? receiptWarehouseLabel(toProductionOrderFact(target)) : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <AlertBanner variant="info">{ti.link.keepNote}</AlertBanner>
          </section>
        </div>
      )}
      {review.data?.erpOrderNo && review.data.receipts.length > 0 && (
        <section aria-label={ti.link.receipts}>
          <h3>{ti.link.receipts}</h3>
          <div className="erp-wo-dense-table-scroll">
            <table className="erp-wo-dense-table" aria-label={ti.link.receipts}>
              <thead>
                <tr>
                  <th aria-label={ti.select} />
                  <th>{ti.link.workOrderNo}</th>
                  <th>{ti.link.closedAt}</th>
                  <th>{ti.link.sendStatus}</th>
                </tr>
              </thead>
              <tbody>
                {review.data.receipts.map((receipt) => (
                  <tr key={receipt.workOrderId}>
                    <td data-align="center">
                      {receipt.status === 'AWAITING_APPROVAL' && (
                        <input
                          type="checkbox"
                          aria-label={receipt.workOrderNo}
                          disabled={
                            busy ||
                            (!selected.includes(receipt.workOrderId) && selected.length >= 100)
                          }
                          checked={selected.includes(receipt.workOrderId)}
                          onChange={(event) =>
                            setSelected((ids) =>
                              event.target.checked
                                ? [...ids, receipt.workOrderId]
                                : ids.filter((id) => id !== receipt.workOrderId),
                            )
                          }
                        />
                      )}
                    </td>
                    <td>{receipt.workOrderNo}</td>
                    <td data-align="center">
                      <time className="nowrap-cell" dateTime={receipt.closedAt}>
                        {new Date(receipt.closedAt).toLocaleString(DATE_LOCALE[activeLocale()])}
                      </time>
                    </td>
                    <td>
                      {receiptStatusLabel[receipt.status]}
                      {receipt.error && <p className="mes-link-note">{receipt.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {review.data.receipts.some((receipt) => receipt.status === 'AWAITING_APPROVAL') && (
            <Button disabled={busy || selected.length === 0} onClick={() => send.mutate()}>
              {ti.link.send}
            </Button>
          )}
          {review.data.receipts.some((receipt) => receipt.status === 'FAILED') && (
            <Link to="/master-data/integration-sync">{ti.link.retry}</Link>
          )}
          {send.isSuccess && <AlertBanner variant="success">{ti.link.sent}</AlertBanner>}
        </section>
      )}
      <OrderError error={review.error ?? candidates.error ?? connect.error ?? send.error} />
    </Dialog>
  );
}
