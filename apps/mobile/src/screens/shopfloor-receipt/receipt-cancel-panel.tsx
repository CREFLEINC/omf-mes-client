import { AlertBanner, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { Fragment, useRef, useState } from 'react';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useIdempotencyKey } from '../../patterns/idempotency';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { PUTAWAY_STAGING, useLocation } from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { formatPackQty } from '../../patterns/package-qty';
import { plantShortDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { useWorkerSession } from '../../patterns/worker-session';
import { cancelFailureOf, REASON_MAX, type CancelFailure } from '../material-picking/issue-cancel';
import { receiptLeadOf, receivedItemsOf, type ShopfloorReceipt } from './receipt-cancel';
import { useCancellableReceipts, useCancelReceipt } from './receipt-cancel-queries';
import '../material-picking/screen.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.receiptCancel;
const { lotCount, moreItems } = messages.shopfloorReceipt.waiting;

const REASONS = ['qty', 'issue', 'absent', 'other'] as const;
type Reason = (typeof REASONS)[number];

interface ReceiptCancelPanelProps {
  warehouseId: number | 'plant';
  takesTransfers: boolean;
  onReceiveAgain: (goodsIssueNo: string) => void;
}

export const ReceiptCancelPanel = ({
  warehouseId,
  takesTransfers,
  onReceiveAgain,
}: ReceiptCancelPanelProps) => (
  <div className="shopfloor-receipt with-bottom-action-bar">
    {warehouseId === 'plant' ? (
      <AlertBanner variant="warning" title={t.noWarehouse}>
        {t.noWarehouseWhy}
      </AlertBanner>
    ) : (
      <WarehouseReceipts
        warehouseId={warehouseId}
        takesTransfers={takesTransfers}
        onReceiveAgain={onReceiveAgain}
      />
    )}
  </div>
);

const WarehouseReceipts = ({
  warehouseId,
  takesTransfers,
  onReceiveAgain,
}: ReceiptCancelPanelProps & { warehouseId: number }) => {
  const receipts = useCancellableReceipts(warehouseId);
  const [chosen, setChosen] = useState<ShopfloorReceipt | null>(null);

  if (chosen === null) {
    return <ReceiptList receipts={receipts} takesTransfers={takesTransfers} onChoose={setChosen} />;
  }

  const latest = receipts.data?.find(
    (each) => each.shopfloorReceiptId === chosen.shopfloorReceiptId,
  );

  return (
    <ReceiptCancelDetail
      warehouseId={warehouseId}
      receipt={latest ?? chosen}
      gone={receipts.isSuccess && latest === undefined}
      onClose={() => {
        setChosen(null);
      }}
      onReceiveAgain={onReceiveAgain}
    />
  );
};

const ReceiptList = ({
  receipts,
  takesTransfers,
  onChoose,
}: {
  receipts: UseQueryResult<ShopfloorReceipt[]>;
  takesTransfers: boolean;
  onChoose: (receipt: ShopfloorReceipt) => void;
}) => {
  const failureText = useLoadFailure();
  const list = receipts.data ?? [];
  const limits = (
    <div className="shopfloor-receipt__limits">
      <p>{t.elsewhere}</p>
      {takesTransfers ? <p>{t.transfers}</p> : null}
    </div>
  );

  return (
    <section className="shopfloor-receipt__waiting" aria-label={t.legend}>
      <h2 className="shopfloor-receipt__waiting-title">
        {t.legend}
        {list.length === 0 ? null : <span>{list.length}</span>}
      </h2>
      {receipts.isError ? (
        <FailureBanner variant="error" title={failureText(receipts.error, t.loadFailed)} />
      ) : null}
      {receipts.isSuccess && list.length === 0 ? <EmptyList text={t.none} /> : null}
      {list.length === 0 && !receipts.isPending ? null : (
        <>
          <div className="list-box">
            <table className="shopfloor-receipt__table" style={rowNumberStyle(list.length)}>
              <colgroup>
                <col className="shopfloor-receipt__col-no" />
                <col />
                <col className="shopfloor-receipt__col-lots" />
                <col className="shopfloor-receipt__col-at" />
                <col className="shopfloor-receipt__col-go" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="shopfloor-receipt__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col" className="shopfloor-receipt__num">
                    {t.columns.lots}
                  </th>
                  <th scope="col">{t.columns.receivedAt}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              {receipts.isPending ? <LoadingRows label={t.loading} columns={5} /> : null}
              <tbody>
                {list.map((receipt, index) => {
                  const lead = receiptLeadOf(receipt);

                  return (
                    <tr
                      key={receipt.shopfloorReceiptId}
                      className="shopfloor-receipt__row-open"
                      onClick={() => {
                        onChoose(receipt);
                      }}
                    >
                      <td className="shopfloor-receipt__no">{index + 1}</td>
                      <td className="shopfloor-receipt__item">
                        <button
                          type="button"
                          className="shopfloor-receipt__open"
                          aria-label={t.choose(receipt.goodsIssueNo)}
                        >
                          <span className="shopfloor-receipt__code">
                            {lead.itemCode ?? receipt.goodsIssueNo}
                          </span>
                          {lead.moreItems > 0 ? (
                            <span className="shopfloor-receipt__name">
                              {moreItems(lead.moreItems)}
                            </span>
                          ) : null}
                        </button>
                      </td>
                      <td className="shopfloor-receipt__num">{lotCount(lead.lotCount)}</td>
                      <td className="shopfloor-receipt__at">
                        {plantShortDateTime(receipt.receivedAt)}
                      </td>
                      <td className="shopfloor-receipt__go">
                        <Icon name="chevron_right" size={20} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {limits}
        </>
      )}
    </section>
  );
};

const ReceiptCancelDetail = ({
  warehouseId,
  receipt,
  gone,
  onClose,
  onReceiveAgain,
}: {
  warehouseId: number;
  receipt: ShopfloorReceipt;
  gone: boolean;
  onClose: () => void;
  onReceiveAgain: (goodsIssueNo: string) => void;
}) => {
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const items = receivedItemsOf(receipt.lines ?? []);
  const uoms = useUomCodes(items.length > 0);
  const destination = useLocation(receipt.destinationLocationId);
  const { cancel, busy, isKnownGone } = useCancelReceipt(warehouseId);

  const [reason, setReason] = useState<Reason | null>(null);
  const [typed, setTyped] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<CancelFailure | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const cancelReason = reason === null ? '' : reason === 'other' ? typed.trim() : t.reasons[reason];
  const idempotencyKey = useIdempotencyKey(cancelReason);
  const settled = gone && !busy;
  const failureRef = useRef<HTMLDivElement | null>(null);

  useAdvanceTo(failure !== null, failureRef, 'end');

  useBackStep(true, () => {
    if (!busy) onClose();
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

      if (next.kind === 'refused' || !isKnownGone(receipt.shopfloorReceiptId)) {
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
          onClick={() => {
            onReceiveAgain(receipt.goodsIssueNo);
          }}
        >
          {t.receiveAgain}
        </Button>
        <Button variant="outlined" size="xl" onClick={onClose}>
          {t.toList}
        </Button>
      </>
    );
  }

  const lockReason = settled
    ? failure === null
      ? t.gone
      : undefined
    : !online
      ? t.needConnection
      : worker === null
        ? messages.shopfloorReceipt.noWorker
        : cancelReason === ''
          ? reason === 'other'
            ? t.reasonPlaceholder
            : t.needReason
          : undefined;

  return (
    <>
      <dl className="issue-cancel__facts">
        <div>
          <dt>{t.facts.no}</dt>
          <dd>{receipt.goodsIssueNo}</dd>
        </div>
        <div>
          <dt>{t.facts.receivedAt}</dt>
          <dd>{plantShortDateTime(receipt.receivedAt)}</dd>
        </div>
      </dl>
      <div className="list-box">
        <table className="shopfloor-receipt__table" style={rowNumberStyle(items.length)}>
          <colgroup>
            <col className="shopfloor-receipt__col-no" />
            <col />
            <col className="shopfloor-receipt__col-lots" />
            <col className="shopfloor-receipt__col-qty" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="shopfloor-receipt__no">
                {t.columns.no}
              </th>
              <th scope="col">{t.columns.item}</th>
              <th scope="col" className="shopfloor-receipt__num">
                {t.columns.lots}
              </th>
              <th scope="col" className="shopfloor-receipt__num">
                {t.columns.qty}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <Fragment key={item.key}>
                <tr className="shopfloor-receipt__received-item">
                  <td rowSpan={2} className="shopfloor-receipt__no">
                    {index + 1}
                  </td>
                  <td className="shopfloor-receipt__item">
                    <span className="shopfloor-receipt__code">{item.itemCode}</span>
                  </td>
                  <td className="shopfloor-receipt__num">{lotCount(item.lotCount)}</td>
                  <td className="shopfloor-receipt__num">
                    {formatPackQty(item.qty)}
                    <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                  </td>
                </tr>
                <tr className="shopfloor-receipt__received-name">
                  <td colSpan={3} className="shopfloor-receipt__item">
                    <FitName
                      className="shopfloor-receipt__name"
                      text={item.itemName ?? ''}
                      min={9}
                      lines={1}
                    />
                    {item.shortQty > 0 ? (
                      <span className="shopfloor-receipt__remainder">
                        {messages.shopfloorReceipt.lines.short(
                          `${formatPackQty(item.shortQty)} ${uomLabelOf(uoms.data, item.uomId)}`.trim(),
                        )}
                      </span>
                    ) : null}
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <section className="shopfloor-receipt__waiting">
        <h2 className="shopfloor-receipt__waiting-title">{t.reasonLegend}</h2>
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
          <p key={text} className="shopfloor-receipt__note">
            {text}
          </p>
        ))}
      </ConfirmDialog>
    </>
  );
};
