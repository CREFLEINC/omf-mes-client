import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { BottomActionBar } from '../../../patterns/bottom-action-bar';
import { ConfirmDialog } from '../../../patterns/confirm-dialog';
import type { Lot } from '../../../patterns/lots';
import { useOnlineStatus } from '../../../patterns/online-status';
import { toApiError } from '../../../patterns/request';
import { signal } from '../../../patterns/scan-feedback';
import { useWorkerSession } from '../../../patterns/worker-session';
import { cancelFailureOf, type CancelFailure } from '../../material-picking/issue-cancel';
import { canHold, ownHoldOf } from './hold';
import { useCancelHold } from './hold-queries';
import type { LotPlace } from './use-lot-place';

const t = messages.stockInquiry.holdCancel;

type Outcome = { kind: 'done' } | CancelFailure;

const OutcomeNotice = ({ outcome }: { outcome: Outcome }) => {
  switch (outcome.kind) {
    case 'done':
      return <AlertBanner variant="success" title={t.done} />;
    case 'unknown':
      return <AlertBanner variant="warning" title={t.unknown} />;
    case 'refused':
      return (
        <AlertBanner variant="error" title={t.failedTitle}>
          {outcome.message ?? t.failed}
        </AlertBanner>
      );
  }
};

interface HoldBarProps {
  lot: Lot;
  place: LotPlace;
  warehouseId: number | null;
  onHold: () => void;
}

export const HoldBar = ({ lot, place, warehouseId, onHold }: HoldBarProps) => {
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const cancel = useCancelHold(lot);
  const [confirming, setConfirming] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const own =
    warehouseId !== null && place.hold.kind === 'known'
      ? ownHoldOf(place.hold.holds, worker?.workerNo)
      : undefined;
  const holdable = canHold(place, warehouseId);

  const send = async () => {
    if (own === undefined || worker === null || cancel.isPending) return;

    setConfirming(false);
    setOutcome(null);

    try {
      await cancel.mutateAsync({ lotHoldId: own.lotHoldId, workerNo: worker.workerNo });
      setOutcome({ kind: 'done' });
      signal('confirm');
    } catch (cause) {
      setOutcome(cancelFailureOf(toApiError(cause)));
      signal('reject');
    }
  };

  if (own === undefined && !holdable && outcome === null) return null;

  return (
    <>
      <BottomActionBar
        prompt={
          outcome !== null ? (
            <OutcomeNotice outcome={outcome} />
          ) : own !== undefined && !online ? (
            <p className="bottom-action-bar__reason">{t.needConnection}</p>
          ) : undefined
        }
        secondary={
          own !== undefined
            ? {
                label: t.open,
                icon: 'undo',
                busy: cancel.isPending,
                disabled: !online || cancel.isPending,
                onClick: () => {
                  setConfirming(true);
                },
              }
            : holdable
              ? { label: messages.stockInquiry.hold.open, icon: 'block', onClick: onHold }
              : undefined
        }
      />
      <ConfirmDialog
        open={confirming}
        title={t.confirmTitle}
        cancelLabel={t.back}
        proceedLabel={t.open}
        onCancel={() => {
          setConfirming(false);
        }}
        onProceed={() => {
          void send();
        }}
      >
        <p>{t.effect}</p>
      </ConfirmDialog>
    </>
  );
};
