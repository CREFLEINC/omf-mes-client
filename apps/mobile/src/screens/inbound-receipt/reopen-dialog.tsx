import type { ApiError, InboundLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DialogNote } from '../../patterns/dialog-note';
import { plantDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { Words } from '../../patterns/words';
import { qtyText } from './lot-format';
import { reopenReceipt } from './queries';
import {
  openBlockerAfterConflict,
  openBlockerOf,
  reopenBlockersOf,
  reopenReasonOf,
  type OpenBlocker,
} from './reopen';
import '../../patterns/item-sheet.css';

const t = messages.inboundReceipt;

interface Blocked {
  codes: readonly string[];
  openLot: OpenBlocker | null;
}

export interface ReopenDialogProps {
  target: InboundLot;
  receiving: readonly InboundLot[];
  workerNo: string;
  onReopened: () => void;
  onBlocked: () => void;
  onFailed: (error: ApiError) => void;
  onOpenReceiving: (inboundLotId: number) => void;
  onDismiss: () => void;
}

const LotFacts = ({ lot }: { lot: InboundLot }) => (
  <dl className="sheet-facts">
    <dt>{t.lots.fields.itemCode}</dt>
    <dd className="sheet-facts__code">{lot.itemCode}</dd>
    <dt>{t.lots.fields.itemName}</dt>
    <dd>
      <Words text={lot.itemName} />
    </dd>
    <dt>{t.lots.fields.supplier}</dt>
    <dd>{lot.supplierName}</dd>
    <dt>{t.lots.fields.received}</dt>
    <dd>{t.lots.summary(lot.lotCount, qtyText(lot.receivedQty, lot.uomCode))}</dd>
    <dt>{t.reopen.closedAt}</dt>
    <dd>{lot.receivedClosedAt === null ? '' : plantDateTime(lot.receivedClosedAt)}</dd>
  </dl>
);

const blockedLinesOf = (codes: readonly string[]): string[] => {
  const lines = codes.flatMap((code) => {
    if (code === 'OPEN_RECEIPT_EXISTS') return [t.blockedDialog.openReceipt];

    const text = t.blockedDialog.codes[code];

    return text === undefined ? [] : [text];
  });

  return lines.length === 0 ? [t.blockedDialog.other] : lines;
};

export const ReopenDialog = ({
  target,
  receiving,
  workerNo,
  onReopened,
  onBlocked,
  onFailed,
  onOpenReceiving,
  onDismiss,
}: ReopenDialogProps) => {
  const { client } = useApiClient();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState<Blocked | null>(() => {
    const openLot = openBlockerOf(target, receiving);

    return openLot === null ? null : { codes: ['OPEN_RECEIPT_EXISTS'], openLot };
  });

  const reopen = async (): Promise<void> => {
    if (busy.current) return;

    busy.current = true;
    setSaving(true);
    try {
      await reopenReceipt(client, target.inboundLotId, target.versionNo, workerNo);
      onReopened();
    } catch (cause) {
      const error = toApiError(cause);
      const codes = reopenBlockersOf(error);

      if (codes.length === 0) {
        onFailed(error);
      } else {
        setBlocked({ codes, openLot: openBlockerAfterConflict(target, receiving) });
        onBlocked();
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (blocked !== null) {
    const openId = blocked.openLot?.inboundLotId ?? null;

    return (
      <ConfirmDialog
        open
        title={t.blockedDialog.title}
        cancelLabel={openId === null ? undefined : t.blockedDialog.close}
        proceedLabel={openId === null ? t.blockedDialog.close : t.blockedDialog.openReceiving}
        onCancel={onDismiss}
        onProceed={() => {
          if (openId === null) onDismiss();
          else onOpenReceiving(openId);
        }}
      >
        <LotFacts lot={target} />
        {blockedLinesOf(blocked.codes).map((line) => (
          <DialogNote key={line} tone="warning" title={line} />
        ))}
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      open
      title={t.reopenDialog.title}
      cancelLabel={t.reopenDialog.cancel}
      proceedLabel={t.reopenDialog.proceed}
      proceedDisabled={saving}
      onCancel={onDismiss}
      onProceed={() => {
        void reopen();
      }}
    >
      <LotFacts lot={target} />
      <DialogNote tone="warning" title={t.reopenDialog.effect[reopenReasonOf(target)]}>
        <p>{t.reopenDialog.back}</p>
      </DialogNote>
    </ConfirmDialog>
  );
};
