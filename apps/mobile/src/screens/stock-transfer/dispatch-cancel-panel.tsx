import { AlertBanner, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLocationLineages } from '../../patterns/locations';
import { listLotNos, lotLabelOf } from '../../patterns/lot-short-no';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox';
import { formatPackQty } from '../../patterns/package-qty';
import { plantShortDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useWorkerSession } from '../../patterns/worker-session';
import { Words } from '../../patterns/words';
import { cancelFailureOf, REASON_MAX, type CancelFailure } from '../material-picking/issue-cancel';
import { sentItemsOf } from './dispatch-cancel';
import {
  useCancelDispatch,
  useCancellableTransfers,
  type CancelDispatchVariables,
} from './dispatch-cancel-queries';
import { useLotsById, useWarehouses, type UnfinishedTransfer } from './queries';
import '../material-picking/screen.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.stockTransfer.dispatchCancel;
const moreItems = messages.materialPicking.orders.moreItems;

const REASONS = ['lot', 'qty', 'warehouse', 'other'] as const;
type Reason = (typeof REASONS)[number];

interface DispatchCancelPanelProps {
  onLeave: () => void;
}

export const DispatchCancelPanel = ({ onLeave }: DispatchCancelPanelProps) => {
  const scope = useTerminalWarehouseScope();

  return (
    <div className="stock-transfer with-bottom-action-bar">
      {scope === undefined ? (
        <p className="stock-transfer__note" role="status">
          {t.loading}
        </p>
      ) : scope === null ? (
        <AlertBanner variant="error" title={t.terminalFailed} />
      ) : scope === 'plant' ? (
        <AlertBanner variant="warning" title={t.noWarehouse}>
          <Words text={t.noWarehouseWhy} />
        </AlertBanner>
      ) : (
        <SentTransfers key={scope} warehouseId={scope} onLeave={onLeave} />
      )}
    </div>
  );
};

const SentTransfers = ({
  warehouseId,
  onLeave,
}: DispatchCancelPanelProps & { warehouseId: number }) => {
  const sent = useCancellableTransfers(warehouseId);
  const [chosen, setChosen] = useState<UnfinishedTransfer | null>(null);

  if (chosen === null) return <SentList sent={sent} onChoose={setChosen} />;

  const latest = sent.data?.find(
    (each) => each.transfer.stockTransferId === chosen.transfer.stockTransferId,
  );

  return (
    <DispatchCancelDetail
      found={latest ?? chosen}
      gone={sent.isSuccess && latest === undefined}
      onClose={() => {
        setChosen(null);
      }}
      onLeave={onLeave}
    />
  );
};

const SentList = ({
  sent,
  onChoose,
}: {
  sent: ReturnType<typeof useCancellableTransfers>;
  onChoose: (found: UnfinishedTransfer) => void;
}) => {
  const failureText = useLoadFailure();
  const warehouses = useWarehouses();
  const list = sent.data ?? [];
  const items = useItemLabels(list.flatMap((each) => each.lines.map((line) => line.itemId)));
  const limits = [t.limits.received, t.limits.defect].map((text) => (
    <p key={text} className="stock-transfer__limit">
      <Words text={text} />
    </p>
  ));

  return (
    <section className="picking-out__section" aria-label={t.legend}>
      <h2 className="picking-out__title">
        {t.legend}
        {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
      </h2>
      {sent.isPending ? (
        <p className="stock-transfer__note" role="status">
          {t.loading}
        </p>
      ) : null}
      {sent.isError ? (
        <FailureBanner variant="error" title={failureText(sent.error, t.loadFailed)} />
      ) : null}
      {sent.isSuccess && list.length === 0 ? (
        <AlertBanner variant="info" title={t.none}>
          {limits}
        </AlertBanner>
      ) : null}
      {list.length === 0 ? null : (
        <>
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
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col">{t.columns.to}</th>
                  <th scope="col">{t.columns.shippedAt}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {list.map((found, index) => {
                  const { transfer, lines } = found;
                  const itemIds = [...new Set(lines.map((line) => line.itemId))];
                  const to = warehouses.data?.find(
                    (each) => each.warehouseId === transfer.toWarehouseId,
                  );

                  return (
                    <tr
                      key={transfer.stockTransferId}
                      className="pick-table__row-open"
                      onClick={() => {
                        onChoose(found);
                      }}
                    >
                      <td className="pick-table__no">{index + 1}</td>
                      <td className="pick-table__item scan-post__goods">
                        <button
                          type="button"
                          className="pick-table__open"
                          aria-label={t.choose(transfer.stockTransferNo)}
                        >
                          <span className="pick-table__lead">
                            <span className="pick-table__code">
                              {items.get(itemIds[0] ?? 0)?.itemCode ?? transfer.stockTransferNo}
                            </span>
                            {itemIds.length > 1 ? (
                              <small>{moreItems(itemIds.length - 1)}</small>
                            ) : null}
                          </span>
                        </button>
                      </td>
                      <td className="pick-table__to">{to?.warehouseCode}</td>
                      <td className="pick-table__at">
                        {plantShortDateTime(transfer.shippedAt ?? transfer.requestedAt)}
                      </td>
                      <td className="pick-table__go">
                        <Icon name="chevron_right" size={20} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div>{limits}</div>
        </>
      )}
    </section>
  );
};

const DispatchCancelDetail = ({
  found: { transfer, lines },
  gone,
  onClose,
  onLeave,
}: {
  found: UnfinishedTransfer;
  gone: boolean;
  onClose: () => void;
  onLeave: () => void;
}) => {
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const warehouses = useWarehouses();
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  const uoms = useUomCodes(true);
  const lots = useLotsById(lines.map((line) => line.lotId));
  const lineageOf = useLocationLineages(lines.map((line) => line.fromLocationId));
  const cancel = useCancelDispatch();

  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<CancelFailure | null>(null);
  const attempt = useRef<CancelDispatchVariables | null>(null);
  const failureRef = useRef<HTMLDivElement | null>(null);

  const cancelReason = reason === null ? '' : reason === 'other' ? typed.trim() : t.reasons[reason];
  const busy = cancel.isPending;
  const done = cancel.data !== undefined;
  const unanswered = failure?.kind === 'unknown';
  const settled = gone && !busy && !done && !unanswered;

  useAdvanceTo(failure !== null, failureRef, 'end');
  useBackStep(true, onClose);
  useBackStep(confirming, () => {
    setConfirming(false);
  });
  useBackStep(busy, () => undefined);

  const send = async () => {
    if (worker === null || busy) return;

    setConfirming(false);
    setFailure(null);
    attempt.current ??= {
      stockTransferId: transfer.stockTransferId,
      versionNo: transfer.versionNo,
      cancelReason,
      workerNo: worker.workerNo,
      idempotencyKey: createIdempotencyKey(),
    };

    try {
      await cancel.mutateAsync(attempt.current);
      signal('confirm');
    } catch (cause) {
      const next = cancelFailureOf(toApiError(cause));

      if (next.kind === 'refused') attempt.current = null;
      setFailure(next);
      signal('reject');
    }
  };

  if (done) {
    return (
      <>
        <AlertBanner variant="success" title={t.done}>
          {[t.effects.putBack, t.effects.notice].map((text) => (
            <span key={text} className="issue-cancel__effect">
              <Words text={text} />
            </span>
          ))}
        </AlertBanner>
        <Button variant="filled" size="2xl" onClick={onLeave}>
          {t.sendAgain}
        </Button>
        <Button variant="outlined" size="xl" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const lockReasonOf = (): string | undefined => {
    if (settled) return failure === null ? t.gone : undefined;
    if (!online) return t.needConnection;
    if (worker === null) return messages.stockTransfer.noWorker;
    if (cancelReason === '') return reason === 'other' ? t.reasonPlaceholder : t.needReason;
    return undefined;
  };

  const to = warehouses.data?.find((each) => each.warehouseId === transfer.toWarehouseId);
  const sentItems = sentItemsOf(
    lines,
    (lotId) => lots.data?.get(lotId)?.lotNo ?? '',
    (locationId) => lineageOf(locationId)?.at(-1) ?? '',
  );
  const shorts = listLotNos(sentItems.flatMap((item) => item.lots.map((lot) => lot.lotNo)));
  const numberOf = new Map(
    sentItems
      .flatMap((item) => item.lots)
      .map((lot, index) => [lot.stockTransferLineId, index + 1] as const),
  );
  const reasonFixed = busy || settled || unanswered;

  return (
    <>
      <dl className="issue-cancel__facts">
        <div>
          <dt>{t.facts.no}</dt>
          <dd>{transfer.stockTransferNo}</dd>
        </div>
        <div>
          <dt>{t.facts.to}</dt>
          <dd className="scan-post__to">
            <FitName
              text={to === undefined ? '' : `${to.warehouseCode} ${to.warehouseName}`}
              min={10}
            />
          </dd>
        </div>
        <div>
          <dt>{t.facts.shippedAt}</dt>
          <dd>{plantShortDateTime(transfer.shippedAt ?? transfer.requestedAt)}</dd>
        </div>
      </dl>
      <div className="list-box">
        <table className="pick-table" style={rowNumberStyle(lines.length)}>
          <colgroup>
            <col className="pick-table__col-no" />
            <col />
            <col className="scan-post__col-place" />
            <col className="scan-post__col-qty" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pick-table__no">
                {t.columns.no}
              </th>
              <th scope="col">{t.columns.lot}</th>
              <th scope="col">{t.columns.place}</th>
              <th scope="col" className="pick-table__num">
                {t.columns.qty}
              </th>
            </tr>
          </thead>
          {sentItems.map((item) => (
            <tbody key={item.itemId}>
              <tr className="pick-table__group">
                <th scope="rowgroup" colSpan={4}>
                  <span className="scan-post__item">
                    <span className="pick-table__code">
                      {itemLabels.get(item.itemId)?.itemCode ?? ''}
                    </span>
                    <FitName
                      className="scan-post__name"
                      text={itemLabels.get(item.itemId)?.itemName ?? ''}
                      min={9}
                      lines={1}
                    />
                  </span>
                </th>
              </tr>
              {item.lots.map((lot) => (
                <tr key={lot.stockTransferLineId}>
                  <td className="pick-table__no">{numberOf.get(lot.stockTransferLineId)}</td>
                  <td className="scan-post__lot">
                    <FitName
                      text={lotLabelOf(lot.lotNo, shorts)}
                      lotNo={lot.lotNo}
                      min={9}
                      lines={1}
                      plain
                    />
                  </td>
                  <td className="scan-post__place">
                    <FitName text={lot.place} min={9} />
                  </td>
                  <td className="pick-table__num">
                    <span>{formatPackQty(lot.qty)}</span>
                    <small>{uomLabelOf(uoms.data, lot.uomId)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <section className="picking-out__section">
        <h2 className="picking-out__title">{t.reasonLegend}</h2>
        <div className="issue-cancel__reasons" role="group" aria-label={t.reasonLegend}>
          {REASONS.map((each) => (
            <button
              key={each}
              type="button"
              className="issue-cancel__reason"
              aria-pressed={reason === each}
              disabled={reasonFixed}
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
            disabled={reasonFixed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        ) : null}
      </section>
      {failure === null ? null : (
        <div ref={failureRef} className="scan-post__failure">
          {failure.kind === 'unknown' ? (
            <AlertBanner variant="warning" title={<Words text={t.unknown} />} />
          ) : (
            <AlertBanner variant="error" title={t.failedTitle}>
              <span className="scan-post__reason">
                <Words text={failure.message ?? t.failed} />
              </span>
            </AlertBanner>
          )}
        </div>
      )}
      <BottomActionBar
        primary={{
          label: t.submit,
          busy,
          disabled: busy || settled || !online || worker === null || cancelReason === '',
          lockReason: lockReasonOf(),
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
        {[...(lines.length > 1 ? [t.effects.whole] : []), t.effects.stock, t.effects.putBack].map(
          (text) => (
            <p key={text} className="stock-transfer__note">
              <Words text={text} />
            </p>
          ),
        )}
      </ConfirmDialog>
    </>
  );
};
