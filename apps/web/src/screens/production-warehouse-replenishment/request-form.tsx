import {
  AlertBanner,
  Button,
  Dialog,
  Icon,
  IconButton,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ItemSelect, itemOptionLabel } from '../../patterns/item-select';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSpec } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import { useUomOptions } from '../../patterns/material-lot-batch';
import { PackageFitItems } from '../../patterns/package-fit-tip';
import { fetchPendingArrivalQty, type PendingArrival } from '../../patterns/pending-arrival-qty';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { AlreadyRequestedDialog, type AlreadyRequestedRow } from './already-requested-dialog';
import type {
  ReplenishmentItem,
  ReplenishmentRequestCreated,
  ReplenishmentSettings,
} from './api-types';
import { MATERIAL_ITEM_TYPES } from './items-dialog';
import { useCreateRequest } from './mutations';
import {
  materialSourceOptions,
  stockOf,
  useDetail,
  useManagedItems,
  usePlannedStock,
  usePlantManagedItems,
  useWarehouses,
  type StockLookup,
} from './queries';
import { formatQty, hasErrorCode, packageFitNotesOf, parseQty, warehouseText } from './types';

type Item = components['schemas']['Item'];

const t = messages.productionWarehouseReplenishment;
const tr = t.request;

export const PLANNED_STOCK_CONFLICT = 'PLANNED_STOCK_CONFLICT';

export interface DraftLine {
  key: number;
  itemId: string;
  itemText: string;
  uomCode: string;
  source: string;
  qty: string;
}

const groupDigits = (text: string): string => {
  const [whole = '', ...rest] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return rest.length === 0 ? grouped : `${grouped}.${rest.join('')}`;
};

let nextKey = 1;
const emptyLine = (): DraftLine => ({
  key: nextKey++,
  itemId: '',
  itemText: '',
  uomCode: '',
  source: '',
  qty: '',
});

export interface LineCheck {
  error: string | null;
  cap: { tone: 'warning' | 'error'; text: string } | null;
}

const pairCounts = (lines: readonly DraftLine[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const pair = `${line.itemId}|${line.source}`;
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  return counts;
};

export const checkLine = (
  line: DraftLine,
  lines: readonly DraftLine[],
  stock: StockLookup,
  counts: ReadonlyMap<string, number> = pairCounts(lines),
): LineCheck => {
  if (line.itemId === '') return { error: null, cap: null };
  const qty = parseQty(line.qty);
  if (qty === null || qty <= 0) return { error: tr.qtyInvalid, cap: null };
  const duplicate = (counts.get(`${line.itemId}|${line.source}`) ?? 0) > 1;
  if (duplicate) return { error: tr.duplicate, cap: null };
  const free = line.source === '' ? undefined : stockOf(stock, line.source, line.itemId)?.free;
  if (free === undefined) return { error: null, cap: null };
  if (free <= 0) return { error: null, cap: { tone: 'error', text: tr.noFree } };
  if (qty > free) {
    return {
      error: null,
      cap: { tone: 'warning', text: tr.capped(formatQty(free), formatQty(qty - free)) },
    };
  }
  return { error: null, cap: null };
};

const usableOf = (stock: StockLookup, warehouseId: string, itemId: string): number | null => {
  const figures = stockOf(stock, warehouseId, itemId);
  return figures === undefined ? null : figures.available - figures.planned;
};

export interface RequestFormProps {
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  onCancel: () => void;
  onShowRequest: (requestId: number | null) => void;
}

export const RequestForm = ({
  plantId,
  productionWarehouses,
  onCancel,
  onShowRequest,
}: RequestFormProps) => {
  const noteId = useId();
  const toast = useToast();
  const warehouseFieldId = useId();
  const pickGroupName = useId();
  const [warehouse, setWarehouse] = useState(
    productionWarehouses.length === 1 ? String(productionWarehouses[0]?.warehouseId ?? '') : '',
  );
  const [pendingWarehouse, setPendingWarehouse] = useState<string | null>(null);
  const [warehousePick, setWarehousePick] = useState<{
    key: number;
    candidates: ReplenishmentItem[];
  } | null>(null);
  const [pickedWarehouse, setPickedWarehouse] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyLine()]);
  const [created, setCreated] = useState<ReplenishmentRequestCreated | null>(null);
  const [sent, setSent] = useState<DraftLine[]>([]);
  const [already, setAlready] = useState<AlreadyRequestedRow[]>([]);
  const { client } = useApiClient();
  const pendingArrival = useMutation({
    mutationFn: (itemIds: number[]) =>
      fetchPendingArrivalQty(client, { plantId, warehouseId: Number(warehouse) }, itemIds),
  });

  const warehouses = useWarehouses(plantId);
  const managed = useManagedItems(plantId, warehouse === '' ? null : Number(warehouse));
  const plantManaged = usePlantManagedItems(plantId, warehouse === '');
  const warehouseRows = useMemo(
    () =>
      managed.data ??
      (plantManaged.data ?? []).filter((row) => String(row.productionWarehouseId) === warehouse),
    [managed.data, plantManaged.data, warehouse],
  );
  const managedOf = (itemId: string): ReplenishmentItem | undefined =>
    warehouseRows.find((row) => String(row.itemId) === itemId);
  const pickable = useMemo(() => {
    const productionIds = new Set(productionWarehouses.map((row) => row.warehouseId));
    return warehouse === ''
      ? (plantManaged.data ?? []).filter((row) => productionIds.has(row.productionWarehouseId))
      : warehouseRows;
  }, [productionWarehouses, warehouse, plantManaged.data, warehouseRows]);
  const uoms = useUomOptions();
  const sources = useMemo(() => materialSourceOptions(warehouses.data ?? []), [warehouses.data]);

  const create = useCreateRequest((result) => {
    setCreated(result);
    setAlready([]);
    setLines([emptyLine()]);
    setRemarks('');
  });

  const forgetSubmit = (): void => {
    setAlready([]);
    create.reset();
    pendingArrival.reset();
  };

  const update = (key: number, patch: Partial<DraftLine>): void => {
    forgetSubmit();
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const lineOf = (row: ReplenishmentItem): Partial<DraftLine> => ({
    itemId: String(row.itemId),
    itemText: `${row.itemCode} ${row.itemName}`,
    uomCode: row.uomCode,
    source: String(row.sourceWarehouseId),
  });

  const pickItem = (key: number, item: Item): void => {
    const itemId = String(item.itemId);
    if (warehouse !== '') {
      update(
        key,
        managedOf(itemId) === undefined
          ? {
              itemId,
              itemText: `${item.itemCode} ${item.itemName}`,
              uomCode: uoms.data?.find((row) => row.uomId === item.baseUomId)?.uomCode ?? '',
              source: '',
            }
          : lineOf(managedOf(itemId) as ReplenishmentItem),
      );
      return;
    }
    const candidates = pickable.filter((row) => String(row.itemId) === itemId);
    const [only] = candidates;
    if (only === undefined) {
      toast.show({ variant: 'info', description: tr.warehouseFirst });
      return;
    }
    if (candidates.length === 1) {
      setWarehouse(String(only.productionWarehouseId));
      update(key, lineOf(only));
      return;
    }
    setPickedWarehouse('');
    setWarehousePick({ key, candidates });
  };

  const confirmWarehousePick = (): void => {
    const row = warehousePick?.candidates.find(
      (candidate) => String(candidate.productionWarehouseId) === pickedWarehouse,
    );
    if (warehousePick === null || row === undefined) return;
    setWarehouse(pickedWarehouse);
    update(warehousePick.key, lineOf(row));
    setWarehousePick(null);
  };

  const changeWarehouse = (value: string): void => {
    forgetSubmit();
    setWarehouse(value);
    setLines([emptyLine()]);
  };

  const loadBelow = (): void => {
    forgetSubmit();
    const rows = managed.data ?? [];
    const below = rows.filter((row) => row.belowPoint);
    if (below.length === 0) {
      toast.show({
        variant: 'info',
        description: rows.length === 0 ? tr.loadNoManaged : tr.loadBelowNone,
      });
      return;
    }
    setLines((prev) => {
      const kept = prev.filter((line) => line.itemId !== '');
      const added = below
        .filter((row) => !kept.some((line) => line.itemId === String(row.itemId)))
        .map((row): DraftLine => ({
          ...emptyLine(),
          itemId: String(row.itemId),
          itemText: `${row.itemCode} ${row.itemName}`,
          uomCode: row.uomCode,
          source: String(row.sourceWarehouseId),
          qty: String(Math.max(0, row.targetQty - row.usableQty)),
        }));
      return [...kept, ...added].length === 0 ? [emptyLine()] : [...kept, ...added];
    });
  };

  const stock = usePlannedStock(plantId, [warehouse, ...lines.map((line) => line.source)]);
  const counts = pairCounts(lines);
  const checks = lines.map((line) => checkLine(line, lines, stock, counts));
  const filled = lines.filter((line) => line.itemId !== '');
  const hasNoFree = lines.some(
    (line, index) => line.itemId !== '' && checks[index]?.cap?.tone === 'error',
  );
  const nothingToRequest =
    filled.length > 0 &&
    lines.every((line, index) => line.itemId === '' || checks[index]?.cap?.tone === 'error');
  const blocked =
    filled.length === 0 || nothingToRequest || checks.some((check) => check.error !== null);

  const send = (): void => {
    setSent(filled);
    create.write({
      productionWarehouseId: Number(warehouse),
      businessDate: plantToday(),
      ...(remarks.trim() === '' ? {} : { remarks: remarks.trim() }),
      lines: filled.map((line) => ({
        itemId: Number(line.itemId),
        requestedQty: parseQty(line.qty) ?? 0,
        ...(line.source === '' ? {} : { sourceWarehouseId: Number(line.source) }),
      })),
    });
  };

  const alreadyRows = (pending: ReadonlyMap<number, PendingArrival>): AlreadyRequestedRow[] =>
    [...pending].flatMap(([itemId, qty]) => {
      const same = filled.filter((line) => Number(line.itemId) === itemId);
      const [first] = same;
      if (first === undefined) return [];
      const withUom = (value: number): string => `${formatQty(value)} ${first.uomCode}`.trim();
      return [
        {
          itemId,
          itemText: first.itemText,
          pendingQty: withUom(qty.incomingQty),
          returnPendingQty: qty.returnPendingQty > 0 ? withUom(qty.returnPendingQty) : null,
          isRequested: qty.incomingQty > 0,
          requestQty: withUom(same.reduce((sum, line) => sum + (parseQty(line.qty) ?? 0), 0)),
        },
      ];
    });

  const submit = (): void => {
    setAlready([]);
    create.reset();
    pendingArrival.mutate(
      filled.map((line) => Number(line.itemId)),
      {
        onSuccess: (pending) => {
          const rows = alreadyRows(pending);
          if (rows.length === 0) send();
          else setAlready(rows);
        },
      },
    );
  };

  const errorBanner = (() => {
    if (pendingArrival.isError)
      return <AlertBanner variant="error">{tr.already.failed}</AlertBanner>;
    const error = create.error;
    if (error === null) return null;
    if (hasErrorCode(error, PLANNED_STOCK_CONFLICT)) {
      return <AlertBanner variant="error">{tr.conflict}</AlertBanner>;
    }
    return <SaveErrorBanner error={error} />;
  })();

  const saving = pendingArrival.isPending || create.isSaving;

  const itemName = (itemId: number): string =>
    sent.find((line) => line.itemId === String(itemId))?.itemText ??
    managedOf(String(itemId))?.itemCode ??
    String(itemId);

  const showsAlready = already.length > 0 && create.error === null;
  const hasPopup =
    showsAlready || pendingWarehouse !== null || warehousePick !== null || created !== null;

  return (
    <>
      <Dialog
        open={!hasPopup}
        className="replenishment-request-dialog dialog-icon-send"
        size="lg"
        title={tr.title}
        closeOnBackdropClick={false}
        onClose={() => {
          if (!saving) onCancel();
        }}
        footer={
          <div className="replenishment-actions">
            <span className="replenishment-actions-end">
              {hasNoFree && (
                <p className="iqc-inspection-action-note" data-tone="info" role="status">
                  <Icon name="info" size={14} aria-hidden />
                  {tr.noFree}
                </p>
              )}
              {blocked && (
                <span id={noteId} className="visually-hidden">
                  {tr.submitBlocked}
                </span>
              )}
              <Button variant="outlined" disabled={saving} onClick={onCancel}>
                {tr.cancel}
              </Button>
              <Button
                disabled={blocked || saving}
                loading={saving}
                aria-describedby={blocked ? noteId : undefined}
                onClick={submit}
              >
                {tr.submit}
              </Button>
              <InfoTip text={tr.splitNote} />
            </span>
          </div>
        }
      >
        <div className="replenishment-request">
          <div className="replenishment-request-head">
            <div className="field-cell filter-field-place">
              <label className="field-label" htmlFor={warehouseFieldId}>
                {tr.productionWarehouse}
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </label>
              <Select
                id={warehouseFieldId}
                aria-label={tr.productionWarehouse}
                value={warehouse === '' ? null : warehouse}
                placeholder={tr.warehousePlaceholder}
                options={productionWarehouses.map((row) => ({
                  value: String(row.warehouseId),
                  label: warehouseText(row.warehouseCode, row.warehouseName),
                }))}
                onChange={(value) => {
                  if (value === warehouse) return;
                  if (lines.some((line) => line.itemId !== '')) setPendingWarehouse(value);
                  else changeWarehouse(value);
                }}
              />
            </div>
            <div className="replenishment-request-load">
              <Button
                variant="outlined"
                disabled={warehouse === '' || managed.isPending}
                onClick={loadBelow}
              >
                {tr.loadBelow}
              </Button>
              <InfoTip text={tr.lead} />
            </div>
          </div>
          <section className="iwr-section" aria-label={tr.linesTitle}>
            <div className="iwr-section-head">
              <h3 className="iwr-section-title">{tr.linesTitle}</h3>
              <span className="iwr-section-count">{tr.linesCount(filled.length)}</span>
              <span className="iwr-section-actions">
                <Button
                  variant="outlined"
                  size="sm"
                  leadingIcon={<Icon name="add" size={18} aria-hidden />}
                  onClick={() => {
                    forgetSubmit();
                    setLines((prev) => [...prev, emptyLine()]);
                  }}
                >
                  {tr.addLine}
                </Button>
              </span>
            </div>
            {errorBanner}
            <div className="replenishment-table-scroll replenishment-box">
              <table
                className="replenishment-table replenishment-request-lines"
                aria-label={tr.title}
              >
                <thead>
                  <tr>
                    <th scope="col">
                      {tr.columns.item}
                      <span className="required-mark" aria-hidden="true">
                        {' *'}
                      </span>
                    </th>
                    <th scope="col">{messages.common.itemSpec}</th>
                    <th scope="col">{tr.columns.source}</th>
                    <th scope="col">
                      {tr.columns.qty}
                      <span className="required-mark" aria-hidden="true">
                        {' *'}
                      </span>
                    </th>
                    <th scope="col">{tr.columns.uom}</th>
                    <th scope="col" className="is-number">
                      {tr.columns.usable}
                    </th>
                    <th scope="col" className="is-number">
                      {tr.columns.free}
                    </th>
                    <th scope="col">
                      <span className="visually-hidden">{tr.columns.remove}</span>
                    </th>
                  </tr>
                </thead>
                {lines.map((line, index) => {
                  const row = index + 1;
                  const check = checks[index] ?? { error: null, cap: null };
                  const usable =
                    line.itemId === '' ? null : usableOf(stock, warehouse, line.itemId);
                  const free =
                    line.itemId === '' || line.source === ''
                      ? undefined
                      : stockOf(stock, line.source, line.itemId)?.free;
                  const qtyValue = parseQty(line.qty);
                  const sourceError = check.error === tr.duplicate ? tr.duplicate : null;
                  const qtyError =
                    line.itemId === '' ||
                    line.qty.trim() === '' ||
                    (qtyValue !== null && qtyValue > 0)
                      ? null
                      : tr.qtyInvalid;
                  return (
                    <tbody key={line.key} className="replenishment-line">
                      <tr>
                        <td
                          data-align="start"
                          className={`replenishment-item-cell${line.itemId === '' ? ' replenishment-required-empty' : ''}`}
                        >
                          <ItemSelect
                            aria-label={tr.itemLabel(row)}
                            placeholder={tr.itemPlaceholder}
                            itemTypeCodes={MATERIAL_ITEM_TYPES}
                            plantId={String(plantId)}
                            value={line.itemId === '' ? null : line.itemId}
                            onItemChange={(item) => pickItem(line.key, item)}
                          />
                        </td>
                        <td data-align="start" className="replenishment-spec-cell">
                          {line.itemId === '' ? null : (
                            <ItemSpec of={{ itemId: Number(line.itemId) }} />
                          )}
                        </td>
                        <td data-align="start" className="replenishment-source-cell">
                          <Select
                            aria-label={tr.sourceLabel(row)}
                            placeholder={tr.sourceAuto}
                            value={line.source === '' ? null : line.source}
                            invalid={sourceError !== null}
                            options={sources}
                            onChange={(value) => update(line.key, { source: value })}
                          />
                          {sourceError !== null && (
                            <span className="field-error" role="alert">
                              {sourceError}
                            </span>
                          )}
                        </td>
                        <td
                          className={`replenishment-qty-cell${line.qty.trim() === '' ? ' replenishment-required-empty' : ''}`}
                        >
                          <TextField
                            inputMode="decimal"
                            aria-label={tr.qtyLabel(row)}
                            aria-required="true"
                            value={groupDigits(line.qty)}
                            {...(qtyError === null ? {} : { error: qtyError })}
                            onChange={(event) =>
                              update(line.key, { qty: event.target.value.replaceAll(',', '') })
                            }
                          />
                        </td>
                        <td data-align="center">{line.uomCode}</td>
                        <td data-align="center">
                          {usable === null ? t.common.none : formatQty(usable)}
                        </td>
                        <td data-align="center">
                          {free === undefined ? t.common.none : formatQty(free)}
                        </td>
                        <td data-align="end">
                          <IconButton
                            icon="delete"
                            size="sm"
                            aria-label={tr.removeLabel(row)}
                            onClick={() => {
                              forgetSubmit();
                              setLines((prev) =>
                                prev.length === 1
                                  ? [emptyLine()]
                                  : prev.filter((other) => other.key !== line.key),
                              );
                            }}
                          />
                        </td>
                      </tr>
                      {qtyError === null && check.cap?.tone === 'warning' && (
                        <tr className="replenishment-cap-row">
                          <td colSpan={3} />
                          <td colSpan={5}>
                            <span className={`replenishment-cap is-${check.cap.tone}`}>
                              {check.cap.text}
                            </span>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })}
              </table>
            </div>
          </section>
          <div className="replenishment-remarks">
            <div className="field-cell">
              <TextArea
                label={tr.remarks}
                rows={3}
                fullWidth
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
              />
            </div>
          </div>
        </div>
      </Dialog>
      {showsAlready && (
        <AlreadyRequestedDialog
          rows={already}
          isSaving={create.isSaving}
          onCancel={() => setAlready([])}
          onConfirm={send}
        />
      )}
      <Dialog
        className="dialog-icon-warning"
        open={pendingWarehouse !== null}
        size="md"
        title={tr.warehouseChange.title}
        onClose={() => setPendingWarehouse(null)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setPendingWarehouse(null)}>
              {tr.warehouseChange.cancel}
            </Button>
            <Button
              onClick={() => {
                if (pendingWarehouse !== null) changeWarehouse(pendingWarehouse);
                setPendingWarehouse(null);
              }}
            >
              {tr.warehouseChange.confirm}
            </Button>
          </>
        }
      >
        <p>{tr.warehouseChange.body}</p>
        <p>{tr.warehouseChange.question}</p>
      </Dialog>
      <Dialog
        open={warehousePick !== null}
        size="sm"
        title={tr.warehousePick.title}
        onClose={() => setWarehousePick(null)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setWarehousePick(null)}>
              {tr.warehousePick.cancel}
            </Button>
            <Button disabled={pickedWarehouse === ''} onClick={confirmWarehousePick}>
              {tr.warehousePick.confirm}
            </Button>
          </>
        }
      >
        {warehousePick !== null && (
          <>
            <p>
              {tr.warehousePick.body(
                itemOptionLabel(warehousePick.candidates[0] ?? { itemCode: '', itemName: '' }),
              )}
            </p>
            <RadioGroup
              name={pickGroupName}
              value={pickedWarehouse}
              aria-label={tr.productionWarehouse}
              onChange={setPickedWarehouse}
            >
              {warehousePick.candidates.map((candidate) => (
                <Radio
                  key={candidate.productionWarehouseId}
                  value={String(candidate.productionWarehouseId)}
                >
                  {warehouseText(
                    candidate.productionWarehouseCode,
                    candidate.productionWarehouseName,
                  )}
                </Radio>
              ))}
            </RadioGroup>
          </>
        )}
      </Dialog>
      <Dialog
        className="dialog-icon-check"
        open={created !== null}
        onClose={() => setCreated(null)}
        title={tr.result.title}
        size="sm"
        footer={
          <>
            <Button variant="outlined" onClick={() => setCreated(null)}>
              {tr.result.close}
            </Button>
            <Button
              onClick={() => {
                const first = created?.requests[0]?.materialIssueRequestId ?? null;
                setCreated(null);
                onShowRequest(first);
              }}
            >
              {tr.result.showRequest}
            </Button>
          </>
        }
      >
        {created !== null && (
          <div className="replenishment-result">
            <AlertBanner variant="success">
              {tr.result.created(created.requests.length)}
            </AlertBanner>
            <ul className="replenishment-result-list">
              {created.requests.map((request) => (
                <li key={request.materialIssueRequestId}>
                  {tr.result.request(
                    request.sourceWarehouseName ?? String(request.sourceWarehouseId ?? ''),
                    request.issueRequestNo,
                    request.lineCount ?? 0,
                  )}
                </li>
              ))}
            </ul>
            {created.requests.map((request) => (
              <PackageFitNotes
                key={`fit-${String(request.materialIssueRequestId)}`}
                requestId={request.materialIssueRequestId}
              />
            ))}
            {created.requests
              .filter((request) => (request.shortageQtyTotal ?? 0) > 0)
              .map((request) => (
                <AlertBanner key={request.materialIssueRequestId} variant="warning">
                  {tr.result.shortage(
                    request.issueRequestNo,
                    formatQty(request.shortageQtyTotal ?? 0),
                  )}
                </AlertBanner>
              ))}
            {created.skippedLines.length > 0 && (
              <section aria-label={tr.result.skippedTitle}>
                <h3 className="subsection-title">{tr.result.skippedTitle}</h3>
                <ul className="replenishment-result-list">
                  {created.skippedLines.map((line) => (
                    <li key={`${String(line.itemId)}-${String(line.sourceWarehouseId)}`}>
                      {tr.result.skipped(itemName(line.itemId), formatQty(line.requestedQty))}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
};

const PackageFitNotes = ({ requestId }: { requestId: number }) => {
  const detail = useDetail(requestId);
  const notes = detail.data === undefined ? [] : packageFitNotesOf(detail.data.lines);

  return <PackageFitItems notes={notes} />;
};
