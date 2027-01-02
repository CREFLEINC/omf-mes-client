import { demandLines } from '@omf-mes/api-client';
import { AlertBanner, Icon, IconButton, TextField } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { Link } from 'react-router';

import { ActionMenu } from '../../patterns/action-menu';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import type { DayPeriod } from '../../patterns/day-period';
import { dayBefore } from '../../patterns/day-stepper';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useIdempotencyKey } from '../../patterns/idempotency';
import { ItemSearch } from '../../patterns/item-filter';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { formatPackQty } from '../../patterns/package-qty';
import { PeriodBar } from '../../patterns/period-bar';
import { plantClock, plantShortDateTime, plantToday } from '../../patterns/plant-time';
import { referenceLabel } from '../../patterns/reference';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  cancelFailureOf,
  cancelLockOf,
  ISSUE_STATUS,
  issuedItemRowsOf,
  cartOfIssue,
  issuedItemsOf,
  REASON_MAX,
  type CancelFailure,
  type GoodsIssue,
  type IssuedItemRow,
  type LoadedCart,
} from './issue-cancel';
import {
  useCancelIssue,
  useCancellableCutOffCount,
  useCancellableIssues,
  useIssueLines,
  useIssuesOfPeriod,
} from './issue-cancel-queries';
import type { PickingOrder } from './picking';
import { usePickingOrder } from './queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.materialPicking.issueCancel;
const moreItems = messages.materialPicking.orders.moreItems;
const cartName = messages.materialPicking.cart.name;
const workOrderColumn = messages.productionIssue.list.columns.workOrder;

const REASONS = ['qty', 'item', 'request', 'other'] as const;
type Reason = (typeof REASONS)[number] | 'resend';
const KEPT_PICK_REASONS: readonly Reason[] = ['resend', ...REASONS];
const PICK_FAULTS: readonly (Reason | null)[] = ['qty', 'item', 'request'];
const WHOLE_LOT_REASONS: readonly Reason[] = REASONS.filter((reason) => reason !== 'qty');

const destinationOf = (issue: GoodsIssue): string =>
  issue.destinationWarehouse?.warehouseCode ??
  (issue.workOrderNo ? messages.materialPicking.orders.toWorkOrder : '—');

const workOrderNosOf = (issue: GoodsIssue): string[] => {
  const demanded = (issue.demandWorkOrders ?? []).map((each) => each.workOrderNo);

  return demanded.length > 0 || issue.workOrderNo === null ? demanded : [issue.workOrderNo];
};

const lineNamesOf = (issue: GoodsIssue, order: PickingOrder | undefined): string[] =>
  (order?.productionLine ? [order.productionLine] : demandLines(issue.demandWorkOrders)).map(
    (line) => masterName(line, line.lineName),
  );

interface IssueCancelPanelProps {
  wholeLot?: boolean;
  onRepick: (pickingOrderId: number, itemCodes: string[]) => void;
  onReissue?: (pickingOrderId: number) => void;
}

export const IssueCancelPanel = ({
  wholeLot = false,
  onRepick,
  onReissue = (pickingOrderId) => {
    onRepick(pickingOrderId, []);
  },
}: IssueCancelPanelProps) => {
  const scope = useTerminalWarehouseScope();
  const [chosen, setChosen] = useState<GoodsIssue | null>(null);
  const [filter, setFilter] = useState<IssueFilter>({ period: { from: 0, to: 0 }, term: '' });

  if (scope === null) return <AlertBanner variant="error" title={t.terminalFailed} />;
  if (scope === 'plant') {
    return (
      <AlertBanner variant="warning" title={t.noWarehouse}>
        {t.noWarehouseWhy}
      </AlertBanner>
    );
  }
  if (chosen === null) {
    return wholeLot ? (
      <WholeLotIssueList warehouseId={scope} onChoose={setChosen} />
    ) : (
      <PeriodIssueList
        warehouseId={scope}
        filter={filter}
        onFilter={setFilter}
        onChoose={setChosen}
      />
    );
  }

  if (scope === undefined) return null;

  return (
    <IssueCancelDetail
      issue={chosen}
      warehouseId={scope}
      wholeLot={wholeLot}
      onClose={() => {
        setChosen(null);
      }}
      onRepick={onRepick}
      onReissue={onReissue}
    />
  );
};

interface IssueTableProps {
  issues: readonly GoodsIssue[];
  wholeLot: boolean;
  loading?: boolean;
  withDate?: boolean;
  onChoose: (issue: GoodsIssue) => void;
}

const IssueTable = ({
  issues,
  wholeLot,
  loading = false,
  withDate = false,
  onChoose,
}: IssueTableProps) => (
  <div className="list-box">
    <table className="pick-table" style={rowNumberStyle(issues.length)}>
      <colgroup>
        <col className="pick-table__col-no" />
        {wholeLot ? null : (
          <col className={withDate ? 'pick-table__col-at' : 'pick-table__col-clock'} />
        )}
        <col />
        <col className={wholeLot ? 'pick-table__col-to' : 'pick-table__col-dest'} />
        {wholeLot ? <col className="pick-table__col-at" /> : null}
        <col className={wholeLot ? 'pick-table__col-go' : 'pick-table__col-state'} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pick-table__no">
            {t.columns.no}
          </th>
          {wholeLot ? null : <th scope="col">{withDate ? t.columns.issuedAt : t.columns.time}</th>}
          <th scope="col">{wholeLot ? workOrderColumn : t.columns.item}</th>
          {wholeLot ? (
            <th scope="col" className="pick-table__num">
              {t.columns.item}
            </th>
          ) : (
            <th scope="col">{t.columns.to}</th>
          )}
          {wholeLot ? <th scope="col">{t.columns.issuedAt}</th> : null}
          <th scope="col" aria-hidden="true" />
        </tr>
      </thead>
      {loading ? <LoadingRows label={t.loading} columns={5} /> : null}
      <tbody>
        {issues.map((issue, index) => {
          const cancelled = issue.statusCode === ISSUE_STATUS.cancelled;

          return (
            <tr
              key={issue.goodsIssueId}
              className="pick-table__row-open"
              data-cancelled={cancelled || undefined}
              onClick={() => {
                onChoose(issue);
              }}
            >
              <td className="pick-table__no">{index + 1}</td>
              {wholeLot ? null : (
                <td className="pick-table__at">
                  {withDate ? plantShortDateTime(issue.issuedAt) : plantClock(issue.issuedAt)}
                </td>
              )}
              <td className="pick-table__item">
                <button
                  type="button"
                  className="pick-table__open"
                  aria-label={wholeLot ? t.choose(issue.goodsIssueNo) : t.view(issue.goodsIssueNo)}
                >
                  <span className={wholeLot ? 'pick-table__lead' : 'pick-table__lead-line'}>
                    <span className="pick-table__code">
                      {(wholeLot ? issue.workOrderNo : issue.leadItem?.itemCode) ??
                        issue.goodsIssueNo}
                    </span>
                    {!wholeLot && issue.itemCount > 1 ? (
                      <small>{moreItems(issue.itemCount - 1)}</small>
                    ) : null}
                    {wholeLot || issue.pickingCart == null ? null : (
                      <small>{cartName(issue.pickingCart.cartNo)}</small>
                    )}
                  </span>
                  {wholeLot || issue.issuedByName == null ? null : (
                    <small className="pick-table__worker">{issue.issuedByName}</small>
                  )}
                </button>
              </td>
              {wholeLot ? (
                <td className="pick-table__num">{t.itemKinds(issue.itemCount)}</td>
              ) : (
                <td className="pick-table__to">{destinationOf(issue)}</td>
              )}
              {wholeLot ? (
                <td className="pick-table__at">{plantShortDateTime(issue.issuedAt)}</td>
              ) : null}
              <td className="pick-table__go">
                {cancelled ? <small>{t.cancelled}</small> : <Icon name="chevron_right" size={20} />}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

const IssuedItemTable = ({
  rows,
  loading,
  onChoose,
}: {
  rows: readonly IssuedItemRow[];
  loading: boolean;
  onChoose: (issue: GoodsIssue) => void;
}) => {
  const uoms = useUomCodes(true);

  return (
    <div className="list-box">
      <table className="pick-table" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="pick-table__col-no" />
          <col className="pick-table__col-at" />
          <col />
          <col className="pick-table__col-issued" />
          <col className="pick-table__col-state" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="pick-table__no">
              {t.columns.no}
            </th>
            <th scope="col">{t.columns.issuedAt}</th>
            <th scope="col">{t.columns.item}</th>
            <th scope="col" className="pick-table__num">
              {t.columns.qty}
            </th>
            <th scope="col" aria-hidden="true" />
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={5} /> : null}
        <tbody>
          {rows.map(({ key, issue, item, itemCode }, index) => {
            const cancelled = issue.statusCode === ISSUE_STATUS.cancelled;

            return (
              <tr
                key={key}
                className="pick-table__row-open"
                data-cancelled={cancelled || undefined}
                onClick={() => {
                  onChoose(issue);
                }}
              >
                <td className="pick-table__no">{index + 1}</td>
                <td className="pick-table__at">{plantShortDateTime(issue.issuedAt)}</td>
                <td className="pick-table__item">
                  <button
                    type="button"
                    className="pick-table__open"
                    aria-label={t.view(issue.goodsIssueNo)}
                  >
                    <span className="pick-table__code">{itemCode}</span>
                    {issue.pickingCart == null ? null : (
                      <small className="pick-table__worker">
                        {cartName(issue.pickingCart.cartNo)}
                      </small>
                    )}
                    {issue.issuedByName == null ? null : (
                      <small className="pick-table__worker">{issue.issuedByName}</small>
                    )}
                  </button>
                </td>
                <td className="pick-table__num">
                  <span>{formatPackQty(item.qty)}</span>
                  <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                </td>
                <td className="pick-table__go">
                  {cancelled ? (
                    <small>{t.cancelled}</small>
                  ) : (
                    <Icon name="chevron_right" size={20} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

interface IssueFilter {
  period: DayPeriod;
  term: string;
}

const PeriodIssueList = ({
  warehouseId,
  filter,
  onFilter,
  onChoose,
}: {
  warehouseId: number | undefined;
  filter: IssueFilter;
  onFilter: (filter: IssueFilter) => void;
  onChoose: (issue: GoodsIssue) => void;
}) => {
  const failureText = useLoadFailure();
  const today = plantToday();
  const { period, term } = filter;
  const searching = term.trim() !== '';
  const found = useIssuesOfPeriod(
    warehouseId,
    dayBefore(today, period.from),
    dayBefore(today, period.to),
    searching,
  );
  const issues = found.data?.issues ?? [];
  const rows =
    searching && found.data !== undefined ? issuedItemRowsOf(issues, found.data.items, term) : [];
  const count = searching ? rows.length : issues.length;
  const singleDay = period.from === period.to;
  const search = (next: string) => {
    onFilter({ period, term: next });
  };

  return (
    <section className="picking-out__section">
      <PeriodBar
        today={today}
        period={period}
        onChange={(next) => {
          onFilter({ period: next, term });
        }}
      />
      <ItemSearch term={term} onTerm={search} onScan={search} autoFocus={false} />
      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.loadFailed)} />
      ) : null}
      {found.isSuccess && count === 0 ? (
        <EmptyList
          text={
            issues.length > 0
              ? messages.common.itemFilter.noMatch
              : singleDay
                ? t.dayNone
                : t.periodNone
          }
        />
      ) : null}
      {count === 0 && !found.isPending ? null : (
        <>
          <h2 className="picking-out__title">{found.isPending ? t.legend : t.dayCount(count)}</h2>
          {searching ? (
            <IssuedItemTable rows={rows} loading={found.isPending} onChoose={onChoose} />
          ) : (
            <IssueTable
              issues={issues}
              wholeLot={false}
              loading={found.isPending}
              withDate={!singleDay}
              onChoose={onChoose}
            />
          )}
        </>
      )}
      {found.data?.isComplete === false ? (
        <p className="list-cut-off">{t.cutOff(issues.length)}</p>
      ) : null}
    </section>
  );
};

const WholeLotIssueList = ({
  warehouseId,
  onChoose,
}: {
  warehouseId: number | undefined;
  onChoose: (issue: GoodsIssue) => void;
}) => {
  const failureText = useLoadFailure();
  const issues = useCancellableIssues(warehouseId);
  const cutOffCount = useCancellableCutOffCount(warehouseId);
  const list = issues.data ?? [];

  return (
    <section className="picking-out__section">
      <h2 className="picking-out__title">
        {t.legend}
        {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
      </h2>
      {issues.isError ? (
        <FailureBanner variant="error" title={failureText(issues.error, t.loadFailed)} />
      ) : null}
      {issues.isSuccess && list.length === 0 ? <EmptyList text={t.none} /> : null}
      {list.length === 0 && !issues.isPending ? null : (
        <IssueTable issues={list} wholeLot loading={issues.isPending} onChoose={onChoose} />
      )}
      {cutOffCount === null ? null : <p className="list-cut-off">{t.cutOff(cutOffCount)}</p>}
    </section>
  );
};

const IssueCancelDetail = ({
  issue,
  warehouseId,
  wholeLot,
  onClose,
  onRepick,
  onReissue,
}: {
  issue: GoodsIssue;
  warehouseId: number;
  wholeLot: boolean;
  onClose: () => void;
  onRepick: (pickingOrderId: number, itemCodes: string[]) => void;
  onReissue: (pickingOrderId: number) => void;
}) => {
  const failureText = useLoadFailure();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const lines = useIssueLines(issue.goodsIssueId);
  const order = usePickingOrder(issue.sourceDocumentId);
  const items = issuedItemsOf(lines.data ?? []);
  const itemCode = useItemCodes(items.map((item) => item.itemId));
  const uoms = useUomCodes(items.length > 0);
  const cancel = useCancelIssue();
  const cancellable = useCancellableIssues(warehouseId);
  const cutOffCount = useCancellableCutOffCount(warehouseId);

  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cancelling, setCancelling] = useState(wholeLot);
  const [cancelledCart, setCancelledCart] = useState<LoadedCart | null>(null);
  const [failure, setFailure] = useState<CancelFailure | null>(null);

  const cancelReason = reason === null ? '' : reason === 'other' ? typed.trim() : t.reasons[reason];
  const idempotencyKey = useIdempotencyKey(cancelReason);
  const busy = cancel.isPending;
  const lock =
    busy || failure !== null
      ? null
      : cancelLockOf(issue, cutOffCount === null ? cancellable.data : undefined);
  const loadedCart = cartOfIssue(lines.data ?? [], order.data?.lines ?? []);
  const cart = cancel.data === undefined ? loadedCart : cancelledCart;
  const waitsForCart = issue.bundled === true && order.data === undefined;
  const settled = failure?.kind === 'refused' && failure.settled;

  useBackStep(true, () => {
    if (busy) return;
    if (cancelling && !wholeLot && cancel.data === undefined) setCancelling(false);
    else onClose();
  });

  const send = async () => {
    if (worker === null || busy) return;

    setConfirming(false);
    setFailure(null);
    setCancelledCart(loadedCart);

    try {
      await cancel.mutateAsync({
        goodsIssueId: issue.goodsIssueId,
        cancelReason,
        workerNo: worker.workerNo,
        idempotencyKey: idempotencyKey.current(),
      });
      signal('confirm');
    } catch (cause) {
      const next = cancelFailureOf(toApiError(cause));

      if (next.kind === 'refused') idempotencyKey.reset();
      setFailure(next);
      signal('reject');
    }
  };

  const repicksWholeLot = order.data?.order.wholeLot ?? wholeLot;
  const keepsPick = !repicksWholeLot && cancel.data?.repickable !== false;
  const onCart = cart !== null;
  const fixesPick = PICK_FAULTS.includes(reason);
  const hasSplitLabel = (lines.data ?? []).some((line) => line.splitFromLotId != null);
  const afterEffects = [
    ...(!keepsPick
      ? [t.effects.putBack]
      : fixesPick
        ? [t.effects.fixCart]
        : [onCart ? t.effects.keepCart : t.effects.keepPicked]),
    ...(onCart
      ? [
          !keepsPick
            ? t.effects.dropCartLabel
            : fixesPick
              ? t.effects.reprintCartLabel
              : t.effects.keepCartLabel,
        ]
      : issue.bundled === true
        ? [t.effects.bundleLabel]
        : []),
    ...(!hasSplitLabel || (onCart && keepsPick)
      ? []
      : !keepsPick
        ? [t.effects.splitLabel]
        : fixesPick
          ? []
          : [t.effects.keepSplitLabel]),
  ];

  if (cancel.data !== undefined) {
    const { repickable, pickingOrderId } = cancel.data;
    const repicksHere = repicksWholeLot === wholeLot;
    const itemCodesToFix = items.flatMap((item) => {
      const code = itemCode(item.itemId);
      return code.kind === 'named' ? [code.label] : [];
    });

    return (
      <>
        <AlertBanner variant="success" title={t.done}>
          {[
            ...afterEffects,
            ...(!repickable
              ? [t.notRepickable]
              : repicksHere || !repicksWholeLot
                ? []
                : [t.repickWhole]),
          ].map((text) => (
            <span key={text} className="issue-cancel__effect">
              {text}
            </span>
          ))}
          {repickable && repicksWholeLot && !repicksHere ? (
            <Link to="/production-issue">{messages.productionIssue.title}</Link>
          ) : null}
        </AlertBanner>
        {repickable && repicksHere ? (
          <Button
            variant="filled"
            size="2xl"
            className="picking-out__wide"
            onClick={() => {
              if (keepsPick && !fixesPick) onReissue(pickingOrderId);
              else onRepick(pickingOrderId, itemCodesToFix);
            }}
          >
            {!keepsPick ? t.repick : fixesPick ? t.fixPick : t.reissue}
          </Button>
        ) : null}
        <Button variant="outlined" size="xl" className="picking-out__wide" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const brief = cancelling && !wholeLot;
  const facts = [
    { label: t.facts.no, values: [issue.goodsIssueNo] },
    ...(brief
      ? []
      : [
          { label: t.facts.issuedAt, values: [plantShortDateTime(issue.issuedAt)] },
          ...(issue.destinationWarehouse === null && issue.workOrderNo !== null
            ? []
            : [{ label: t.facts.to, values: [destinationOf(issue)] }]),
          { label: t.facts.workOrder, values: workOrderNosOf(issue) },
          { label: t.facts.line, values: lineNamesOf(issue, order.data?.order) },
        ]),
    { label: t.facts.cart, values: cart === null ? [] : [cartName(cart.cartNo)] },
    ...(brief || issue.issuedByName == null
      ? []
      : [{ label: t.facts.worker, values: [issue.issuedByName] }]),
  ].filter(({ values }) => values.length > 0);

  return (
    <>
      <div className="picking-out__title-row issue-cancel__head">
        <h2 className="picking-out__title">{cancelling ? t.submit : t.detail}</h2>
        {cancelling || lock !== null || settled || cancellable.isPending ? null : (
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
        {cart === null && issue.bundled === true ? <strong>{t.bundled}</strong> : null}
      </dl>
      {lines.isError || (waitsForCart && order.isError) ? (
        <FailureBanner
          variant="error"
          title={failureText(lines.error ?? order.error, t.linesFailed)}
        />
      ) : null}
      {items.length === 0 && !lines.isPending ? null : (
        <div className="list-box">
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
                  {t.columns.lot}
                </th>
                <th scope="col" className="pick-table__num">
                  {t.columns.qty}
                </th>
              </tr>
            </thead>
            {lines.isPending ? <LoadingRows label={t.linesLoading} columns={4} /> : null}
            <tbody>
              {items.map((item, index) => (
                <tr key={item.key}>
                  <td className="pick-table__no">{index + 1}</td>
                  <td className="pick-table__item">
                    <span className="pick-table__code issue-cancel__code">
                      {referenceLabel(itemCode(item.itemId))}
                    </span>
                  </td>
                  <td className="pick-table__num">{t.lotCount(item.lotCount)}</td>
                  <td className="pick-table__num">
                    <span>{formatPackQty(item.qty)}</span>
                    <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lock !== null ? (
        <p className="picking-out__note">{t.locked[lock]}</p>
      ) : !cancelling ? null : (
        <>
          <section className="picking-out__section">
            <h2 className="picking-out__title">{t.reasonLegend}</h2>
            <div className="issue-cancel__reasons" role="group" aria-label={t.reasonLegend}>
              {(wholeLot ? WHOLE_LOT_REASONS : KEPT_PICK_REASONS).map((each) => (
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
          {failure === null ? null : failure.kind === 'unknown' ? (
            <AlertBanner variant="warning" title={t.unknown} />
          ) : (
            <AlertBanner
              variant="error"
              title={failure.settled ? (failure.message ?? t.failedTitle) : t.failedTitle}
            >
              {failure.settled ? null : (failure.message ?? t.failed)}
            </AlertBanner>
          )}
          <BottomActionBar
            primary={{
              label: t.submit,
              busy,
              disabled:
                busy ||
                settled ||
                !online ||
                worker === null ||
                !lines.isSuccess ||
                waitsForCart ||
                cancelReason === '',
              lockReason: settled
                ? undefined
                : !online
                  ? t.needConnection
                  : worker === null
                    ? messages.materialPicking.noWorker
                    : cancelReason === ''
                      ? reason === 'other'
                        ? t.reasonPlaceholder
                        : t.needReason
                      : undefined,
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
            {[
              ...(items.length > 1 ? [t.effects.whole] : []),
              t.effects.request,
              ...afterEffects,
            ].map((text) => (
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
