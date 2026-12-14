import { AlertBanner, Button, Checkbox, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { CustomsCandidatePicker } from '../erp-purchase-order/customs-candidate-picker';
import type { FinalizeBlocker, WorkRecordDetail, WorkRecordLot } from './forward-contract';
import { classifyFailure, finalizeInboundLot, type CustomsBlock } from './mutations';
import { blockersText, formatQty } from './types';

const t = messages.inboundWorkRecord;
const tf = t.finalizeDialog;

type Failure = { text: string; reload: boolean } | null;

export const FinalizeDialog = ({
  detail,
  onClose,
  onFinalized,
  onReload,
}: {
  detail: WorkRecordDetail;
  onClose: () => void;
  onFinalized: (finalized: WorkRecordLot) => void;
  onReload: () => Promise<FinalizeBlocker[] | undefined>;
}) => {
  const { client } = useApiClient();
  const [acknowledged, setAcknowledged] = useState(false);
  const [unallocatedQty, setUnallocatedQty] = useState(detail.unallocatedQty);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [customs, setCustoms] = useState<readonly CustomsBlock[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());

  const needsAck = unallocatedQty > 0;
  const isChoice = (line: CustomsBlock): boolean =>
    line.missing.result === 'MULTIPLE' && line.missing.candidates.length > 0;
  const notes = customs.filter((line) => !isChoice(line));
  const choices = customs.filter(isChoice);
  const locked = needsAck && !acknowledged;

  const submit = async (): Promise<void> => {
    if (locked) return;
    setBusy(true);
    setFailure(null);
    setCustoms([]);
    setPicked(new Set());
    try {
      const finalized = await finalizeInboundLot(
        client,
        detail.inboundLotId,
        detail.versionNo,
        needsAck && acknowledged,
      );
      onFinalized(finalized);
    } catch (cause) {
      const result = classifyFailure(cause);
      if (result.kind === 'unallocated') {
        setUnallocatedQty(result.details?.unallocatedQty ?? Math.max(unallocatedQty, 1));
        setAcknowledged(false);
      } else if (result.kind === 'customs') {
        setCustoms(result.lines);
      } else if (result.kind === 'blocked') {
        const fresh = await onReload();
        const withLots = result.blockers.some((blocker) => blocker.lotNos.length > 0);
        const reason =
          blockersText(withLots ? result.blockers : fresh) ??
          blockersText(result.blockers) ??
          t.list.blockedUnknown;
        setFailure({ text: tf.blocked(reason), reload: false });
      } else if (result.kind === 'conflict') setFailure({ text: t.errors.conflict, reload: true });
      else if (result.kind === 'stateLocked')
        setFailure({ text: t.errors.stateLocked, reload: true });
      else setFailure({ text: tf.failed, reload: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="md"
      className="iwr-finalize-dialog dialog-icon-lock"
      title={tf.title}
      onClose={onClose}
      footer={
        <div className="iwr-dialog-actions">
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            {tf.cancel}
          </Button>
          <Button disabled={locked} loading={busy} onClick={() => void submit()}>
            {tf.confirm}
          </Button>
        </div>
      }
    >
      <div className="iwr-finalize-body">
        <InfoFacts
          rows={[
            [
              { label: t.list.columns.inboundLot, value: detail.inboundLotNo, isKey: true },
              { label: t.list.columns.supplier, value: detail.supplierName },
              {
                label: tf.item,
                value: <InfoCodeName code={detail.itemCode} name={detail.itemName} />,
                isKey: true,
              },
            ],
            [
              {
                label: tf.receivedQty,
                value: tf.qty(formatQty(detail.receivedQty), detail.uomCode),
              },
              {
                label: tf.goodsReceivedQty,
                value: tf.qty(formatQty(detail.goodsReceivedQty), detail.uomCode),
              },
            ],
          ]}
        />
        <AlertBanner variant="warning">
          {needsAck && (
            <>
              <span>{tf.unallocatedWarning(formatQty(unallocatedQty), detail.uomCode)}</span>
              <br />
            </>
          )}
          <span>{tf.warning}</span>
        </AlertBanner>
        {needsAck && (
          <Checkbox
            checked={acknowledged}
            disabled={busy}
            onChange={(event) => setAcknowledged(event.target.checked)}
          >
            {tf.acknowledge}
          </Checkbox>
        )}
        {notes.length > 0 && (
          <AlertBanner variant="error" title={tf.customsTitle}>
            <ul className="iwr-customs-notes">
              {notes.map((line) => (
                <li key={line.missing.purchaseOrderLineId}>{line.message}</li>
              ))}
            </ul>
          </AlertBanner>
        )}
        {choices.length > 0 && (
          <CustomsCandidatePicker
            lines={choices.map((line) => ({
              purchaseOrderLineId: line.missing.purchaseOrderLineId,
              label: tf.customsLine(line.missing.erpPurchaseOrderNo, line.missing.lineNo),
              candidates: line.missing.candidates,
            }))}
            onSelected={(purchaseOrderLineId) => {
              setPicked((prev) => new Set(prev).add(purchaseOrderLineId));
            }}
          />
        )}
        {customs.length > 0 &&
          notes.length === 0 &&
          choices.every((line) => picked.has(line.missing.purchaseOrderLineId)) && (
            <AlertBanner variant="info">{tf.customsReady}</AlertBanner>
          )}
        {failure !== null && (
          <AlertBanner
            variant="error"
            action={
              failure.reload ? (
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => {
                    void onReload();
                    onClose();
                  }}
                >
                  {t.errors.reload}
                </Button>
              ) : undefined
            }
          >
            {failure.text}
          </AlertBanner>
        )}
      </div>
    </Dialog>
  );
};
