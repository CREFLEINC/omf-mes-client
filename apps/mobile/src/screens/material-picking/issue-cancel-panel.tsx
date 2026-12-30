import { AlertBanner, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { Link } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useIdempotencyKey } from '../../patterns/idempotency';
import { ListLoading } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { formatPackQty } from '../../patterns/package-qty';
import { plantShortDateTime } from '../../patterns/plant-time';
import { referenceLabel } from '../../patterns/reference';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  cancelFailureOf,
  issuedItemsOf,
  REASON_MAX,
  type CancelFailure,
  type GoodsIssue,
} from './issue-cancel';
import {
  useCancelIssue,
  useCancellableCutOffCount,
  useCancellableIssues,
  useIssueLines,
} from './issue-cancel-queries';
import { usePickingOrder } from './queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.materialPicking.issueCancel;
const moreItems = messages.materialPicking.orders.moreItems;

const REASONS = ['qty', 'item', 'request', 'other'] as const;
type Reason = (typeof REASONS)[number];
const WHOLE_LOT_REASONS: readonly Reason[] = REASONS.filter((reason) => reason !== 'qty');

const destinationOf = (issue: GoodsIssue): string =>
  issue.destinationWarehouse?.warehouseCode ??
  (issue.workOrderNo ? messages.materialPicking.orders.toWorkOrder : '—');

interface IssueCancelPanelProps {
  wholeLot?: boolean;
  onRepick: (pickingOrderId: number) => void;
}

export const IssueCancelPanel = ({ wholeLot = false, onRepick }: IssueCancelPanelProps) => {
  const scope = useTerminalWarehouseScope();
  const [chosen, setChosen] = useState<GoodsIssue | null>(null);

  if (scope === undefined) return <ListLoading label={t.loading} />;
  if (scope === null) return <AlertBanner variant="error" title={t.terminalFailed} />;
  if (scope === 'plant') {
    return (
      <AlertBanner variant="warning" title={t.noWarehouse}>
        {t.noWarehouseWhy}
      </AlertBanner>
    );
  }
  if (chosen === null) {
    return <IssueList warehouseId={scope} wholeLot={wholeLot} onChoose={setChosen} />;
  }

  return (
    <IssueCancelDetail
      issue={chosen}
      wholeLot={wholeLot}
      onClose={() => {
        setChosen(null);
      }}
      onRepick={onRepick}
    />
  );
};

const IssueList = ({
  warehouseId,
  wholeLot,
  onChoose,
}: {
  warehouseId: number;
  wholeLot: boolean;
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
      {issues.isPending ? <ListLoading label={t.loading} /> : null}
      {issues.isError ? (
        <FailureBanner variant="error" title={failureText(issues.error, t.loadFailed)} />
      ) : null}
      {issues.isSuccess && list.length === 0 ? <EmptyList text={t.none} /> : null}
      {list.length === 0 ? null : (
        <div className="list-box">
          <table className="pick-table" style={rowNumberStyle(list.length)}>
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
                <th scope="col">
                  {wholeLot ? messages.productionIssue.list.columns.workOrder : t.columns.item}
                </th>
                {wholeLot ? (
                  <th scope="col" className="pick-table__num">
                    {t.columns.item}
                  </th>
                ) : (
                  <th scope="col">{t.columns.to}</th>
                )}
                <th scope="col">{t.columns.issuedAt}</th>
                <th scope="col" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {list.map((issue, index) => (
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
                          {(wholeLot ? issue.workOrderNo : issue.leadItem?.itemCode) ??
                            issue.goodsIssueNo}
                        </span>
                        {!wholeLot && issue.itemCount > 1 ? (
                          <small>{moreItems(issue.itemCount - 1)}</small>
                        ) : null}
                      </span>
                    </button>
                  </td>
                  {wholeLot ? (
                    <td className="pick-table__num">{t.itemKinds(issue.itemCount)}</td>
                  ) : (
                    <td className="pick-table__to">{destinationOf(issue)}</td>
                  )}
                  <td className="pick-table__at">{plantShortDateTime(issue.issuedAt)}</td>
                  <td className="pick-table__go">
                    <Icon name="chevron_right" size={20} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cutOffCount === null ? null : <p className="list-cut-off">{t.cutOff(cutOffCount)}</p>}
    </section>
  );
};

const IssueCancelDetail = ({
  issue,
  wholeLot,
  onClose,
  onRepick,
}: {
  issue: GoodsIssue;
  wholeLot: boolean;
  onClose: () => void;
  onRepick: (pickingOrderId: number) => void;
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

  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<CancelFailure | null>(null);

  const cancelReason = reason === null ? '' : reason === 'other' ? typed.trim() : t.reasons[reason];
  const idempotencyKey = useIdempotencyKey(cancelReason);
  const busy = cancel.isPending;
  const settled = failure?.kind === 'refused' && failure.settled;

  useBackStep(true, () => {
    if (!busy) onClose();
  });

  const send = async () => {
    if (worker === null || busy) return;

    setConfirming(false);
    setFailure(null);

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

  const afterEffects = [
    t.effects.putBack,
    ...(issue.bundled === true ? [t.effects.bundleLabel] : []),
    ...((lines.data ?? []).some((line) => line.splitFromLotId != null)
      ? [t.effects.splitLabel]
      : []),
  ];

  if (cancel.data !== undefined) {
    const { repickable, pickingOrderId } = cancel.data;
    const repicksWholeLot = order.data?.order.wholeLot ?? wholeLot;
    const repicksHere = repicksWholeLot === wholeLot;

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
              onRepick(pickingOrderId);
            }}
          >
            {t.repick}
          </Button>
        ) : null}
        <Button variant="outlined" size="xl" className="picking-out__wide" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const facts = [
    { label: t.facts.no, value: issue.goodsIssueNo },
    { label: t.facts.issuedAt, value: plantShortDateTime(issue.issuedAt) },
    issue.destinationWarehouse === null && issue.workOrderNo !== null
      ? { label: t.facts.workOrder, value: issue.workOrderNo }
      : { label: t.facts.to, value: destinationOf(issue) },
  ];

  return (
    <>
      <dl className="issue-cancel__facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
        {issue.bundled === true ? <strong>{t.bundled}</strong> : null}
      </dl>
      {lines.isPending ? <ListLoading label={t.linesLoading} /> : null}
      {lines.isError ? (
        <FailureBanner variant="error" title={failureText(lines.error, t.linesFailed)} />
      ) : null}
      {items.length === 0 ? null : (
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
      <section className="picking-out__section">
        <h2 className="picking-out__title">{t.reasonLegend}</h2>
        <div className="issue-cancel__reasons" role="group" aria-label={t.reasonLegend}>
          {(wholeLot ? WHOLE_LOT_REASONS : REASONS).map((each) => (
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
        {[...(items.length > 1 ? [t.effects.whole] : []), t.effects.request, ...afterEffects].map(
          (text) => (
            <p key={text} className="picking-out__note">
              {text}
            </p>
          ),
        )}
      </ConfirmDialog>
    </>
  );
};
