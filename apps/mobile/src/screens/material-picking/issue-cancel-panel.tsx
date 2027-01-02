import { demandLines } from '@omf-mes/api-client';
import { AlertBanner, Dialog, Icon, IconButton, SearchInput, TextField } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { ActionMenu } from '../../patterns/action-menu';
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
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { formatPackQty } from '../../patterns/package-qty';
import { PeriodBar } from '../../patterns/period-bar';
import {
  plantClock,
  plantShortDateTime,
  plantToday,
  toPlantParts,
} from '../../patterns/plant-time';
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
  lineChoicesOf,
  REASON_MAX,
  rowsOfLine,
  type CancelFailure,
  type GoodsIssue,
  type IssuedItemRow,
  type LineFilter,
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
  const [filter, setFilter] = useState<IssueFilter>({
    period: { from: 0, to: 0 },
    line: null,
    term: '',
  });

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

const WholeLotIssueTable = ({
  issues,
  loading,
  onChoose,
}: {
  issues: readonly GoodsIssue[];
  loading: boolean;
  onChoose: (issue: GoodsIssue) => void;
}) => (
  <div className="list-box">
    <table className="pick-table" style={rowNumberStyle(issues.length)}>
      <colgroup>
        <col className="pick-table__col-no" />
        <col />
        <col className="pick-table__col-to" />
        <col className="pick-table__col-at" />
        <col className="pick-table__col-go" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pick-table__no">
            {t.columns.no}
          </th>
          <th scope="col">{workOrderColumn}</th>
          <th scope="col" className="pick-table__num">
            {t.columns.item}
          </th>
          <th scope="col">{t.columns.issuedAt}</th>
          <th scope="col" aria-hidden="true" />
        </tr>
      </thead>
      {loading ? <LoadingRows label={t.loading} columns={5} /> : null}
      <tbody>
        {issues.map((issue, index) => (
          <tr
            key={issue.goodsIssueId}
            className="pick-table__row-open"
            onClick={() => {
              onChoose(issue);
            }}
          >
            <td className="pick-table__no">{index + 1}</td>
            <td className="pick-table__item">
              <button
                type="button"
                className="pick-table__open"
                aria-label={t.choose(issue.goodsIssueNo)}
              >
                <span className="pick-table__lead">
                  <span className="pick-table__code">
                    {issue.workOrderNo ?? issue.goodsIssueNo}
                  </span>
                </span>
              </button>
            </td>
            <td className="pick-table__num">{t.itemKinds(issue.itemCount)}</td>
            <td className="pick-table__at">{plantShortDateTime(issue.issuedAt)}</td>
            <td className="pick-table__go">
              <Icon name="chevron_right" size={20} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const dateOf = (issue: GoodsIssue): string => toPlantParts(issue.issuedAt)?.date.slice(5) ?? '';

const shippedByOf = (issue: GoodsIssue): string =>
  [issue.pickingCart == null ? null : cartName(issue.pickingCart.cartNo), issue.issuedByName]
    .filter((each) => each != null)
    .join(' · ');

const IssuedItemTable = ({
  rows,
  loading,
  withDates,
  onChoose,
}: {
  rows: readonly IssuedItemRow[];
  loading: boolean;
  withDates: boolean;
  onChoose: (issue: GoodsIssue) => void;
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
            <th scope="col">{t.columns.to}</th>
            <th scope="col">{t.columns.qty}</th>
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={5} /> : null}
        <tbody>
          {rows.flatMap(({ key, issue, item, itemCode }, index) => {
            const before = rows[index - 1];
            const startsDate =
              withDates && (before === undefined || dateOf(before.issue) !== dateOf(issue));
            const cancelled = issue.statusCode === ISSUE_STATUS.cancelled;
            const shippedBy = shippedByOf(issue);

            return [
              startsDate ? (
                <tr key={`date-${dateOf(issue)}`} className="pick-table__group">
                  <th scope="rowgroup" colSpan={5}>
                    {dateOf(issue)}
                  </th>
                </tr>
              ) : null,
              <tr
                key={key}
                className="pick-table__row-open"
                data-cancelled={cancelled || undefined}
                onClick={() => {
                  onChoose(issue);
                }}
              >
                <td className="pick-table__no">{index + 1}</td>
                <td className="pick-table__at">{plantClock(issue.issuedAt)}</td>
                <td className="pick-table__item">
                  <button
                    type="button"
                    className="pick-table__open"
                    aria-label={t.view(issue.goodsIssueNo, itemCode)}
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
                    {shippedBy === '' ? null : (
                      <small className="pick-table__worker">{shippedBy}</small>
                    )}
                  </button>
                </td>
                <td className="pick-table__to">
                  <FitName
                    className="pick-table__destination"
                    text={destinationOf(issue)}
                    min={10}
                    lines={1}
                    plain
                  />
                </td>
                <td className="pick-table__num">
                  <span>{formatPackQty(item.qty)}</span>
                  <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                </td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
};

const ALL_LINES = 'all';

const LineDialog = ({
  line,
  rows,
  onClose,
  onChange,
}: {
  line: LineFilter | null;
  rows: readonly IssuedItemRow[];
  onClose: () => void;
  onChange: (line: LineFilter | null) => void;
}) => {
  const [term, setTerm] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const needle = term.trim().toLowerCase();
  const choices = lineChoicesOf(rows).filter((each) => each.name.toLowerCase().includes(needle));

  // 창이 열리며 검색칸에 포커스가 가면 PDA 키보드가 목록을 가린다
  useEffect(() => {
    body.current?.focus();
  }, []);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t.filters.lineTitle}
      size="sm"
      className="confirm-dialog"
      showCloseButton={false}
      footer={
        <Button variant="outlined" size="lg" className="confirm-dialog__action" onClick={onClose}>
          {t.filters.close}
        </Button>
      }
    >
      <div ref={body} tabIndex={-1} className="issue-filter__lines">
        <SearchInput
          aria-label={t.filters.lineSearch}
          placeholder={t.filters.lineSearch}
          clearLabel={messages.common.itemFilter.clear}
          size="lg"
          fullWidth
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
          }}
        />
        {choices.length === 0 && needle !== '' ? (
          <p className="picking-out__note">{t.filters.noLineMatch}</p>
        ) : (
          <ChoiceRow
            stacked
            label={t.filters.lineTitle}
            options={[
              ...(needle === ''
                ? [
                    {
                      value: ALL_LINES,
                      label: t.filters.allLines,
                      note: t.filters.lineCount(rows.length),
                    },
                  ]
                : []),
              ...choices.map(({ key, name, count }) => ({
                value: key,
                label: name,
                note: t.filters.lineCount(count),
              })),
            ]}
            value={line?.key ?? ALL_LINES}
            onChange={(key) => {
              onChange(choices.find((each) => each.key === key) ?? null);
            }}
          />
        )}
      </div>
    </Dialog>
  );
};

const LineFilterField = ({
  line,
  rows,
  onChange,
}: {
  line: LineFilter | null;
  rows: readonly IssuedItemRow[];
  onChange: (line: LineFilter | null) => void;
}) => {
  const [choosing, setChoosing] = useState(false);
  const name = line?.name ?? t.filters.allLines;

  return (
    <>
      <Button
        variant="outlined"
        size="md"
        className="issue-filter__line"
        aria-label={t.filters.openLine(name)}
        data-chosen={line !== null || undefined}
        trailingIcon={<Icon name="expand_more" size={20} />}
        onClick={() => {
          setChoosing(true);
        }}
      >
        <FitName className="issue-filter__line-name" text={name} min={11} lines={1} plain />
      </Button>
      {choosing ? (
        <LineDialog
          line={line}
          rows={rows}
          onClose={() => {
            setChoosing(false);
          }}
          onChange={(next) => {
            setChoosing(false);
            onChange(next);
          }}
        />
      ) : null}
    </>
  );
};

interface IssueFilter {
  period: DayPeriod;
  line: LineFilter | null;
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
  const { period, line, term } = filter;
  const found = useIssuesOfPeriod(
    warehouseId,
    dayBefore(today, period.from),
    dayBefore(today, period.to),
  );
  const issues = found.data?.issues ?? [];
  const itemRows = found.data === undefined ? [] : issuedItemRowsOf(issues, found.data.items, term);
  const rows = line === null ? itemRows : rowsOfLine(itemRows, line.key);
  const singleDay = period.from === period.to;
  const search = (next: string) => {
    onFilter({ ...filter, term: next });
  };

  return (
    <section className="picking-out__section">
      <div className="issue-filter">
        <span>{t.filters.period}</span>
        <div>
          <PeriodBar
            today={today}
            period={period}
            withIcon
            onChange={(next) => {
              onFilter({ ...filter, period: next });
            }}
          />
        </div>
        <span>{t.filters.line}</span>
        <div>
          <LineFilterField
            line={line}
            rows={itemRows}
            onChange={(next) => {
              onFilter({ ...filter, line: next });
            }}
          />
        </div>
        <span>{t.filters.item}</span>
        <ItemSearch term={term} onTerm={search} onScan={search} autoFocus={false} />
      </div>
      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.loadFailed)} />
      ) : null}
      {found.isSuccess && rows.length === 0 ? (
        <EmptyList
          text={
            issues.length === 0
              ? singleDay
                ? t.dayNone
                : t.periodNone
              : itemRows.length === 0
                ? messages.common.itemFilter.noMatch
                : t.noMatch
          }
        />
      ) : null}
      {rows.length === 0 && !found.isPending ? null : (
        <>
          <h2 className="picking-out__title">
            {found.isPending ? t.open : t.dayCount(rows.length)}
          </h2>
          <IssuedItemTable
            rows={rows}
            loading={found.isPending}
            withDates={!singleDay}
            onChoose={onChoose}
          />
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
        <WholeLotIssueTable issues={list} loading={issues.isPending} onChoose={onChoose} />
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
