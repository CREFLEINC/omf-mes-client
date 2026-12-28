import { Button, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import {
  JudgmentConfirmDialog,
  type JudgmentConfirmDirection,
} from '../../patterns/judgment-confirm-dialog';
import { JudgmentChange } from '../oqc-inspection/judgment-change';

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
  /** 결과 창 [판정 확정] — 값이 바뀌면 바로 확정한다(#493). */
  askSignal?: number;
  needsChangeReason?: boolean;
  onConfirm: (changeReason: string) => void;
}

export const WebActions = ({
  isConfirmed,
  confirmInfo,
  lockedReason,
  showLockedNote,
  confirmBlockedReason,
  isSending,
  askSignal = 0,
  needsChangeReason = false,
  onConfirm,
}: WebActionsProps) => {
  const [asking, setAsking] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  // 재검사가 앞 차수의 사유를 이어 쓰지 않게 확정·의뢰가 바뀌면 비운다.
  useEffect(() => setChangeReason(''), [isConfirmed, confirmInfo.inspectionRequestNo]);
  const reasonMissing = needsChangeReason && changeReason.trim() === '';
  const canAsk = lockedReason === null && confirmBlockedReason === null && !isSending;
  // 결과 창 [판정 확정]은 확인 창 없이 바로 확정한다 — IQC 와 같다(#493).
  const toast = useToast();
  useEffect(() => {
    if (askSignal === 0) return;
    if (canAsk && needsChangeReason) {
      setAsking(true);
      return;
    }
    if (canAsk) {
      onConfirm('');
      return;
    }
    // 저장은 됐지만 확정이 막혔으면 그 사유를 알린다 — 확정된 줄 알지 않게(#493 리뷰).
    const reason = lockedReason ?? confirmBlockedReason;
    if (reason !== null) toast.show({ variant: 'warning', description: reason });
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
          confirmDisabled={reasonMissing}
          banner={
            needsChangeReason ? (
              <JudgmentChange
                needsReason
                reason={changeReason}
                onReasonChange={setChangeReason}
                disabled={false}
              />
            ) : undefined
          }
          onClose={() => setAsking(false)}
          onConfirm={() => {
            if (reasonMissing) return;
            setAsking(false);
            onConfirm(needsChangeReason ? changeReason.trim() : '');
          }}
        />
      )}
    </div>
  );
};
