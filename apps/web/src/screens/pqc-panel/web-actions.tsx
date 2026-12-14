import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import {
  JudgmentConfirmDialog,
  type JudgmentConfirmDirection,
} from '../../patterns/judgment-confirm-dialog';

const t = messages.pqcInspectionRegister.web.actions;

const DIRECTION_OF: Record<string, JudgmentConfirmDirection> = {
  ACCEPTED: 'release',
  REJECTED: 'hold',
  HELD: 'pending',
};

export interface WebActionsProps {
  isConfirmed: boolean;
  confirmInfo: {
    inspectionRequestNo: string;
    judgmentCode: string;
    judgmentLabel: string;
    quantities: { accepted: string; rejected: string; held: string };
  };
  lockedReason: string | null;
  showLockedNote: boolean;
  confirmBlockedReason: string | null;
  isSending: boolean;
  /** 결과 창 [판정 확정] — 값이 바뀌면 확인 창을 띄운다(#493). */
  askSignal?: number;
  onConfirm: () => void;
}

export const WebActions = ({
  isConfirmed,
  confirmInfo,
  lockedReason,
  showLockedNote,
  confirmBlockedReason,
  isSending,
  askSignal = 0,
  onConfirm,
}: WebActionsProps) => {
  const [asking, setAsking] = useState(false);
  const canAsk = lockedReason === null && confirmBlockedReason === null && !isSending;
  useEffect(() => {
    if (askSignal > 0 && canAsk) setAsking(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 신호가 올 때만 연다.
  }, [askSignal]);

  const blocked =
    lockedReason !== null ? (showLockedNote ? lockedReason : null) : confirmBlockedReason;

  return (
    <div className="pqc-web-actions">
      <div className="pqc-web-action-notes">
        {isConfirmed ? (
          <p className="pqc-web-action-note" data-tone="info">
            <Icon name="info" size={18} aria-hidden />
            {t.confirmed}
          </p>
        ) : (
          <>
            {lockedReason !== null && !showLockedNote ? null : blocked !== null ? (
              <p className="pqc-web-action-note" data-tone="info">
                <Icon name="info" size={18} aria-hidden />
                {blocked}
              </p>
            ) : (
              <p className="pqc-web-action-note" data-tone="warning">
                <Icon name="warning" size={18} aria-hidden />
                {t.confirmNote}
              </p>
            )}
          </>
        )}
      </div>

      <div className="pqc-web-action-buttons">
        <Button
          type="button"
          variant="filled"
          size="md"
          disabled={lockedReason !== null || confirmBlockedReason !== null || isSending}
          onClick={() => setAsking(true)}
        >
          {t.confirm}
        </Button>
      </div>

      {asking && (
        <JudgmentConfirmDialog
          inspectionRequestNo={confirmInfo.inspectionRequestNo}
          judgmentLabel={confirmInfo.judgmentLabel}
          direction={DIRECTION_OF[confirmInfo.judgmentCode] ?? 'unknown'}
          quantities={confirmInfo.quantities}
          lotStates={messages.judgmentConfirm.pqcLotState}
          isSaving={false}
          onClose={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            onConfirm();
          }}
        />
      )}
    </div>
  );
};
