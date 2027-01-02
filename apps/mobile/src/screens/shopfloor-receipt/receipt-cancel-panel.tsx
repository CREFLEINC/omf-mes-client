import { demandLineCodes, demandLines } from '@omf-mes/api-client';
import { AlertBanner, IconButton, TextField } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { ActionMenu } from '../../patterns/action-menu';
import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ChoiceRow } from '../../patterns/choice-row';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import type { DayPeriod } from '../../patterns/day-period';
import { dayBefore } from '../../patterns/day-stepper';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useIdempotencyKey } from '../../patterns/idempotency';
import { ItemSearch } from '../../patterns/item-filter';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { PUTAWAY_STAGING, useLocation } from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { formatPackQty } from '../../patterns/package-qty';
import { PeriodBar } from '../../patterns/period-bar';
import {
  plantClock,
  plantShortDateTime,
  plantToday,
  toPlantParts,
} from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { useWorkerSession } from '../../patterns/worker-session';
import { CancelledNotice } from '../material-picking/cancelled-notice';
import {
  cancelFailureOf,
  lineChoicesOf,
  REASON_MAX,
  rowsOfLine,
  workOrderNosOf,
  type CancelFailure,
  type GoodsIssue,
  type LineFilter,
} from '../material-picking/issue-cancel';
import type { PickingOrder } from '../material-picking/picking';
import { LineFilterField } from '../material-picking/line-filter-field';
import {
  isCancelled,
  receivedItemRowsOf,
  receivedItemsOf,
  type ReceivedItemRow,
  type ShopfloorReceipt,
} from './receipt-cancel';
import { requestTallyOf } from './request-history';
import { RequestHistoryDetail, RequestTable } from './request-history-list';
import {
  useCancelReceipt,
  useIssuesOfReceipts,
  useReceiptsOfPeriod,
  useRequestsOfPeriod,
  type ReceiptPeriod,
} from './receipt-cancel-queries';
import '../material-picking/screen.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.receiptCancel;
const h = messages.shopfloorReceipt.requestHistory;
const { lotCount } = messages.shopfloorReceipt.waiting;
const { filters } = messages.materialPicking.issueCancel;
const cartName = messages.materialPicking.cart.name;

const REASONS = ['qty', 'issue', 'absent', 'other'] as const;
type Reason = (typeof REASONS)[number];

interface ReceiptCancelPanelProps {
  warehouseId: number | 'plant';
  warehouseCode: string | null;
  takesTransfers: boolean;
  onReceiveAgain: (goodsIssueNo: string) => void;
}

export const ReceiptCancelPanel = ({
  warehouseId,
  warehouseCode,
  takesTransfers,
  onReceiveAgain,
}: ReceiptCancelPanelProps) => (
  <div className="picking-out with-bottom-action-bar">
    {warehouseId === 'plant' ? (
      <AlertBanner variant="warning" title={t.noWarehouse}>
        {t.noWarehouseWhy}
      </AlertBanner>
    ) : (
      <WarehouseReceipts
        warehouseId={warehouseId}
        warehouseCode={warehouseCode}
        takesTransfers={takesTransfers}
        onReceiveAgain={onReceiveAgain}
      />
    )}
  </div>
);

interface ReceiptFilter {
  period: DayPeriod;
  line: LineFilter | null;
  term: string;
}

type HistoryView = 'request' | 'item';

const WarehouseReceipts = ({
  warehouseId,
  warehouseCode,
  takesTransfers,
  onReceiveAgain,
}: ReceiptCancelPanelProps & { warehouseId: number }) => {
  const failureText = useLoadFailure();
  const [chosen, setChosen] = useState<ShopfloorReceipt | null>(null);
  const [view, setView] = useState<HistoryView>('request');
  const [chosenOrder, setChosenOrder] = useState<PickingOrder | null>(null);
  const [filter, setFilter] = useState<ReceiptFilter>({
    period: { from: 0, to: 0 },
    line: null,
    term: '',
  });
  const today = plantToday();
  const { period, line, term } = filter;
  const dates = {
    warehouseId,
    from: dayBefore(today, period.from),
    to: dayBefore(today, period.to),
  };
  const byRequest = view === 'request';
  const requests = useRequestsOfPeriod(dates, byRequest);
  const found = useReceiptsOfPeriod(dates, !byRequest);
  const receipts = found.data?.receipts ?? [];
  const issues = useIssuesOfReceipts(dates, receipts);

  if (chosen !== null) {
    const latest = receipts.find((each) => each.shopfloorReceiptId === chosen.shopfloorReceiptId);

    return (
      <ReceiptDetail
        period={dates}
        receipt={latest ?? chosen}
        issue={issues.data?.get(chosen.goodsIssueId)}
        onClose={() => {
          setChosen(null);
        }}
        onReceiveAgain={onReceiveAgain}
      />
    );
  }

  if (chosenOrder !== null) {
    return (
      <RequestHistoryDetail
        order={chosenOrder}
        warehouseCode={warehouseCode}
        onClose={() => {
          setChosenOrder(null);
        }}
      />
    );
  }

  const orders = requests.data?.orders ?? [];
  const orderRows = orders.map((order) => ({ order, issue: order }));
  const shownOrders = (line === null ? orderRows : rowsOfLine(orderRows, line.key)).map(
    ({ order }) => order,
  );
  const missing = shownOrders.filter(
    (order) => requestTallyOf(order).state === 'notReceived',
  ).length;
  const itemRows = receivedItemRowsOf(receipts, issues.data ?? new Map(), term);
  const rows = line === null ? itemRows : rowsOfLine(itemRows, line.key);
  const loading = found.isPending || (line !== null && issues.isLoading);
  const search = (next: string) => {
    setFilter({ ...filter, term: next });
  };

  return (
    <section className="picking-out__section">
      <div className="issue-filter">
        <span>{filters.period}</span>
        <div>
          <PeriodBar
            today={today}
            period={period}
            withIcon
            onChange={(next) => {
              setFilter({ ...filter, period: next });
            }}
          />
        </div>
        <span>{filters.line}</span>
        <div>
          <LineFilterField
            line={line}
            choices={lineChoicesOf(byRequest ? orderRows : itemRows)}
            total={byRequest ? orders.length : itemRows.length}
            onChange={(next) => {
              setFilter({ ...filter, line: next });
            }}
          />
        </div>
        <span>{h.view}</span>
        <div className="request-history__views">
          <ChoiceRow
            label={h.view}
            options={[
              { value: 'request', label: h.views.request },
              { value: 'item', label: h.views.item },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
        {byRequest ? null : (
          <>
            <span>{filters.item}</span>
            <ItemSearch term={term} onTerm={search} onScan={search} autoFocus={false} />
          </>
        )}
      </div>
      {byRequest ? (
        <>
          {requests.isError ? (
            <FailureBanner variant="error" title={failureText(requests.error, t.loadFailed)} />
          ) : null}
          {requests.isSuccess && shownOrders.length === 0 ? (
            <EmptyList
              text={
                orders.length > 0 ? t.noMatch : period.from === period.to ? t.dayNone : t.periodNone
              }
            />
          ) : null}
          {shownOrders.length === 0 && !requests.isPending ? null : (
            <>
              <div className="picking-out__title-row">
                <h2 className="picking-out__title">
                  {requests.isPending ? t.open : h.count(shownOrders.length)}
                </h2>
                {missing === 0 ? null : (
                  <span className="request-history__missing">{h.missing(missing)}</span>
                )}
              </div>
              <RequestTable
                orders={shownOrders}
                warehouseCode={warehouseCode}
                loading={requests.isPending}
                onChoose={setChosenOrder}
              />
            </>
          )}
          {requests.data?.isComplete === false ? (
            <p className="list-cut-off">{t.cutOff(orders.length)}</p>
          ) : null}
        </>
      ) : null}
      {byRequest ? null : found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.loadFailed)} />
      ) : issues.isError ? (
        <FailureBanner variant="error" title={failureText(issues.error, t.linesFailed)} />
      ) : null}
      {found.isSuccess && !loading && !issues.isError && rows.length === 0 ? (
        <EmptyList
          text={
            receipts.length === 0
              ? period.from === period.to
                ? t.dayNone
                : t.periodNone
              : itemRows.length === 0
                ? messages.common.itemFilter.noMatch
                : t.noMatch
          }
        />
      ) : null}
      {byRequest || (rows.length === 0 && !loading) ? null : (
        <>
          <h2 className="picking-out__title">{loading ? t.open : t.dayCount(rows.length)}</h2>
          <ReceivedItemTable rows={loading ? [] : rows} loading={loading} onChoose={setChosen} />
        </>
      )}
      {found.data?.isComplete === false ? (
        <p className="list-cut-off">{t.cutOff(receipts.length)}</p>
      ) : null}
      {takesTransfers ? <p className="shopfloor-receipt__limits">{t.transfers}</p> : null}
    </section>
  );
};

const lineNamesOf = (issue: GoodsIssue | undefined): string[] =>
  demandLines(issue?.demandWorkOrders).map((line) => masterName(line, line.lineName));

const ReceivedItemTable = ({
  rows,
  loading,
  onChoose,
}: {
  rows: readonly ReceivedItemRow[];
  loading: boolean;
  onChoose: (receipt: ShopfloorReceipt) => void;
}) => {
  const uoms = useUomCodes(true);

  return (
    <div className="list-box">
      <table className="pick-table" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="pick-table__col-no" />
          <col className="pick-table__col-clock" />
          <col />
          <col className="pick-table__col-dest" />
          <col className="pick-table__col-issued" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="pick-table__no">
              {t.columns.no}
            </th>
            <th scope="col">{t.columns.time}</th>
            <th scope="col">{t.columns.item}</th>
            <th scope="col">{t.columns.line}</th>
            <th scope="col">{t.columns.qty}</th>
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={5} /> : null}
        <tbody>
          {rows.map(({ key, receipt, issue, item }, index) => {
            const cancelled = isCancelled(receipt);
            const itemCode = item.itemCode ?? receipt.goodsIssueNo;

            return (
              <tr
                key={key}
                className="pick-table__row-open"
                data-cancelled={cancelled || undefined}
                onClick={() => {
                  onChoose(receipt);
                }}
              >
                <td className="pick-table__no">{index + 1}</td>
                <td className="pick-table__at">
                  <small>{toPlantParts(receipt.receivedAt)?.date.slice(5)}</small>
                  <span>{plantClock(receipt.receivedAt)}</span>
                </td>
                <td className="pick-table__item">
                  <button
                    type="button"
                    className="pick-table__open"
                    aria-label={t.view(receipt.goodsIssueNo, itemCode)}
                  >
                    <span className="pick-table__lead-line">
                      <FitName
                        className="pick-table__code"
                        text={itemCode}
                        min={10}
                        lines={1}
                        plain
                      />
                      {cancelled ? <small>{t.cancelled}</small> : null}
                    </span>
                    {issue?.pickingCart == null ? null : (
                      <small className="pick-table__worker">
                        {cartName(issue.pickingCart.cartNo)}
                      </small>
                    )}
                  </button>
                </td>
                <td className="pick-table__to">
                  {demandLineCodes(issue?.demandWorkOrders).join(', ') || '—'}
                </td>
                <td className="pick-table__num">
                  <span>{formatPackQty(item.qty)}</span>
                  <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const ReceiptDetail = ({
  period,
  receipt,
  issue,
  onClose,
  onReceiveAgain,
}: {
  period: ReceiptPeriod;
  receipt: ShopfloorReceipt;
  issue: GoodsIssue | undefined;
  onClose: () => void;
  onReceiveAgain: (goodsIssueNo: string) => void;
}) => {
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const items = receivedItemsOf(receipt.lines ?? []);
  const uoms = useUomCodes(items.length > 0);
  const destination = useLocation(receipt.destinationLocationId);
  const { cancel, busy, isKnownCancelled } = useCancelReceipt(period);

  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<CancelFailure | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const cancelReason = reason === null ? '' : reason === 'other' ? typed.trim() : t.reasons[reason];
  const idempotencyKey = useIdempotencyKey(cancelReason);
  const settled = isCancelled(receipt) && !busy;
  const locked = settled && failure === null;
  const failureRef = useRef<HTMLDivElement | null>(null);

  useAdvanceTo(failure !== null, failureRef, 'end');

  useBackStep(true, () => {
    if (busy) return;
    if (cancelling && !cancelled) setCancelling(false);
    else onClose();
  });

  useBackStep(menuOpen, () => {
    setMenuOpen(false);
  });
  useBackStep(confirming, () => {
    setConfirming(false);
  });

  const send = async () => {
    if (worker === null || busy) return;

    setConfirming(false);
    setFailure(null);

    try {
      await cancel({
        shopfloorReceiptId: receipt.shopfloorReceiptId,
        versionNo: receipt.versionNo,
        cancelReason,
        workerNo: worker.workerNo,
        idempotencyKey: idempotencyKey.current(),
      });
    } catch (cause) {
      const next = cancelFailureOf(toApiError(cause));

      if (next.kind === 'refused' || !isKnownCancelled(receipt.shopfloorReceiptId)) {
        if (next.kind === 'refused') idempotencyKey.reset();
        setFailure(next);
        signal('reject');
        return;
      }
    }

    setCancelled(true);
    signal('confirm');
  };

  const hasPutaway = destination.data?.systemRoleCode === PUTAWAY_STAGING;
  const effects = [
    ...(items.length > 1 ? [t.effects.whole] : []),
    t.effects.before,
    ...(hasPutaway ? [t.effects.putaway] : []),
    t.effects.again,
  ];

  if (cancelled) {
    return (
      <>
        <AlertBanner variant="success" title={t.done}>
          {hasPutaway ? (
            <span className="issue-cancel__effect">{t.effects.putawayDone}</span>
          ) : null}
          <span className="issue-cancel__effect">{t.effects.again}</span>
        </AlertBanner>
        <Button
          variant="filled"
          size="2xl"
          className="picking-out__wide"
          onClick={() => {
            onReceiveAgain(receipt.goodsIssueNo);
          }}
        >
          {t.receiveAgain}
        </Button>
        <Button variant="outlined" size="xl" className="picking-out__wide" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const lockReason = settled
    ? undefined
    : !online
      ? t.needConnection
      : worker === null
        ? messages.shopfloorReceipt.noWorker
        : cancelReason === ''
          ? reason === 'other'
            ? t.reasonPlaceholder
            : t.needReason
          : undefined;

  const facts = [
    { label: t.facts.no, values: [receipt.goodsIssueNo] },
    ...(cancelling
      ? []
      : [
          { label: t.facts.receivedAt, values: [plantShortDateTime(receipt.receivedAt)] },
          { label: t.facts.workOrder, values: issue === undefined ? [] : workOrderNosOf(issue) },
          { label: t.facts.line, values: lineNamesOf(issue) },
        ]),
    {
      label: t.facts.cart,
      values: issue?.pickingCart == null ? [] : [cartName(issue.pickingCart.cartNo)],
    },
  ].filter(({ values }) => values.length > 0);

  const cancellation = [
    {
      label: t.facts.cancelledAt,
      value: receipt.cancelledAt ? plantShortDateTime(receipt.cancelledAt) : '',
    },
    { label: t.facts.cancelledBy, value: receipt.cancelledByName ?? '' },
    { label: t.reasonLegend, value: receipt.cancelReason ?? '' },
  ].filter(({ value }) => value !== '');

  return (
    <>
      <div className="picking-out__title-row issue-cancel__head">
        <h2 className="picking-out__title">{cancelling ? t.submit : t.detail}</h2>
        {cancelling || settled ? null : (
          <IconButton
            icon="more_vert"
            size="md"
            aria-label={t.more}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen(true);
            }}
          />
        )}
        {menuOpen ? (
          <ActionMenu
            label={t.more}
            items={[
              {
                icon: 'undo',
                label: t.submit,
                onSelect: () => {
                  setCancelling(true);
                },
              },
            ]}
            onClose={() => {
              setMenuOpen(false);
            }}
          />
        ) : null}
      </div>
      {locked ? <CancelledNotice title={t.locked} facts={cancellation} /> : null}
      <dl className="issue-cancel__facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>
              {fact.values.map((value) => (
                <span key={value}>{value}</span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <div className="list-box" data-cancelled={locked || undefined}>
        <table className="pick-table" style={rowNumberStyle(items.length)}>
          <colgroup>
            <col className="pick-table__col-no" />
            <col />
            <col className="pick-table__col-lots" />
            <col className="pick-table__col-issued" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pick-table__no">
                {t.columns.no}
              </th>
              <th scope="col">{t.columns.item}</th>
              <th scope="col" className="pick-table__num">
                {t.columns.lots}
              </th>
              <th scope="col" className="pick-table__num">
                {t.columns.qty}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={item.key}>
                <td className="pick-table__no">{index + 1}</td>
                <td className="pick-table__item">
                  <span className="pick-table__code issue-cancel__code">{item.itemCode}</span>
                  {item.shortQty > 0 ? (
                    <small className="shopfloor-receipt__remainder">
                      {messages.shopfloorReceipt.lines.short(
                        `${formatPackQty(item.shortQty)} ${uomLabelOf(uoms.data, item.uomId)}`.trim(),
                      )}
                    </small>
                  ) : null}
                </td>
                <td className="pick-table__num">{lotCount(item.lotCount)}</td>
                <td className="pick-table__num">
                  <span>{formatPackQty(item.qty)}</span>
                  <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!cancelling || locked ? null : (
        <>
          <section className="picking-out__section">
            <h2 className="picking-out__title">{t.reasonLegend}</h2>
            <div className="issue-cancel__reasons" role="group" aria-label={t.reasonLegend}>
              {REASONS.map((each) => (
                <button
                  key={each}
                  type="button"
                  className="issue-cancel__reason"
                  aria-pressed={reason === each}
                  disabled={busy || settled}
                  onClick={() => {
                    setReason(each);
                  }}
                >
                  {t.reasons[each]}
                </button>
              ))}
            </div>
            {reason === 'other' ? (
              <TextField
                label={t.reasonLabel}
                placeholder={t.reasonPlaceholder}
                value={typed}
                maxLength={REASON_MAX}
                disabled={busy || settled}
                onChange={(event) => {
                  setTyped(event.target.value);
                }}
              />
            ) : null}
          </section>
          {failure === null ? null : (
            <div ref={failureRef} className="shopfloor-receipt__failure">
              {failure.kind === 'unknown' ? (
                <AlertBanner variant="warning" title={t.unknown} />
              ) : (
                <AlertBanner variant="error" title={t.failedTitle}>
                  <span className="shopfloor-receipt__refusal">{failure.message ?? t.failed}</span>
                </AlertBanner>
              )}
            </div>
          )}
          <BottomActionBar
            primary={{
              label: t.submit,
              busy,
              disabled: busy || settled || !online || worker === null || cancelReason === '',
              lockReason,
              onClick: () => {
                setConfirming(true);
              },
            }}
          />
          <ConfirmDialog
            open={confirming}
            title={t.confirmTitle}
            cancelLabel={t.back}
            proceedLabel={t.submit}
            onCancel={() => {
              setConfirming(false);
            }}
            onProceed={() => {
              void send();
            }}
          >
            {effects.map((text) => (
              <p key={text} className="picking-out__note">
                {text}
              </p>
            ))}
          </ConfirmDialog>
        </>
      )}
    </>
  );
};
