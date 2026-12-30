import { AlertBanner, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useBackStep } from '../../../patterns/back-step';
import { BottomActionBar } from '../../../patterns/bottom-action-bar';
import { LOT_HOLD_REASON, useCodeValues } from '../../../patterns/code-values';
import { FailureBanner } from '../../../patterns/failure-banner';
import { ListLoading } from '../../../patterns/list-loading';
import { useLoadFailure } from '../../../patterns/load-failure';
import type { Lot } from '../../../patterns/lots';
import { useOnlineStatus } from '../../../patterns/online-status';
import { toApiError } from '../../../patterns/request';
import { signal } from '../../../patterns/scan-feedback';
import { useWorkerSession } from '../../../patterns/worker-session';
import {
  holdFailureOf,
  offeredReasonsOf,
  OTHER_REASON,
  REMARKS_MAX,
  type HoldFailure,
} from './hold';
import { useHoldLot } from './hold-queries';
import type { LotPlace } from './use-lot-place';
import { LotHead, qtyText, referenceLabel } from './view';

const t = messages.stockInquiry.hold;

const FailureNotice = ({ failure }: { failure: HoldFailure }) => {
  switch (failure.kind) {
    case 'unknown':
      return <AlertBanner variant="warning" title={t.unknown} />;
    case 'alreadyHeld':
      return <AlertBanner variant="error" title={t.alreadyHeld} />;
    case 'changed':
      return <AlertBanner variant="error" title={t.changed} />;
    case 'stateLocked':
      return (
        <AlertBanner variant="error" title={t.failedTitle}>
          {t.stateLocked}
        </AlertBanner>
      );
    case 'refused':
      return (
        <AlertBanner variant="error" title={t.failedTitle}>
          {failure.message ?? t.failed}
        </AlertBanner>
      );
  }
};

interface HoldPanelProps {
  lot: Lot;
  place: LotPlace;
  onClose: () => void;
}

export const HoldPanel = ({ lot, place, onClose }: HoldPanelProps) => {
  const failureText = useLoadFailure();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const codes = useCodeValues(LOT_HOLD_REASON);
  const hold = useHoldLot(lot);

  const [reason, setReason] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<HoldFailure | null>(null);

  const remarks = typed.trim();
  const needsRemarks = reason === OTHER_REASON;
  const busy = hold.isPending;
  const settled = failure?.kind === 'alreadyHeld' || failure?.kind === 'stateLocked';
  const total = (place.rows ?? []).reduce((sum, row) => sum + row.onHandQty, 0);

  useBackStep(true, () => {
    if (!busy) onClose();
  });

  const lockReason = settled
    ? undefined
    : !online
      ? t.needConnection
      : worker === null
        ? messages.materialPicking.noWorker
        : reason === null
          ? t.needReason
          : needsRemarks && remarks === ''
            ? t.needRemarks
            : undefined;

  const send = async () => {
    if (worker === null || reason === null || busy) return;

    setFailure(null);

    try {
      await hold.mutateAsync({ reasonCode: reason, remarks, workerNo: worker.workerNo });
      signal('confirm');
      onClose();
    } catch (cause) {
      setFailure(holdFailureOf(toApiError(cause)));
      signal('reject');
    }
  };

  return (
    <>
      <LotHead
        lot={lot}
        names={place.names}
        extra={[
          {
            label: t.quantity,
            value: t.wholeLot(
              `${qtyText(total)} ${referenceLabel(place.names.uom(lot.uomId))}`.trim(),
            ),
          },
        ]}
      />
      <section className="lot-hold__section">
        <h2 className="lot-hold__title">{t.reasonLegend}</h2>
        {codes.isPending ? <ListLoading label={t.reasonsLoading} rows={2} /> : null}
        {codes.isError ? (
          <FailureBanner variant="error" title={failureText(codes.error, t.reasonsFailed)} />
        ) : null}
        <div className="lot-hold__reasons" role="group" aria-label={t.reasonLegend}>
          {offeredReasonsOf(codes.data ?? []).map(({ code, name }) => (
            <button
              key={code}
              type="button"
              className="lot-hold__reason"
              aria-pressed={reason === code}
              disabled={busy || settled}
              onClick={() => {
                setReason(code);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </section>
      <TextField
        label={needsRemarks ? t.remarksRequiredLabel : t.remarksLabel}
        placeholder={t.remarksPlaceholder}
        value={typed}
        maxLength={REMARKS_MAX}
        disabled={busy || settled}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
      />
      {failure === null ? null : <FailureNotice failure={failure} />}
      <BottomActionBar
        primary={{
          label: t.submit,
          busy,
          disabled: busy || settled || lockReason !== undefined,
          lockReason,
          onClick: () => {
            void send();
          },
        }}
      />
    </>
  );
};
