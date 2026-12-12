import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { popTouchClass } from '../../patterns/pop-touch';

const t = messages.pqcInspection.result;

export interface PanelActionsProps {
  isConfirmed: boolean;
  isJustConfirmed: boolean;
  isSaved: boolean;
  lockedReason: string | null;
  showLockedNote: boolean;
  confirmBlockedReason: string | null;
  saveBlockedReason: string | null;
  workerMissing: boolean;
  isSending: boolean;
  onSave: () => void;
  onConfirm: () => void;
}

export const PanelActions = ({
  isConfirmed,
  isJustConfirmed,
  isSaved,
  lockedReason,
  showLockedNote,
  confirmBlockedReason,
  saveBlockedReason,
  workerMissing,
  isSending,
  onSave,
  onConfirm,
}: PanelActionsProps) => {
  const confirmNote =
    confirmBlockedReason !== null &&
    confirmBlockedReason !== t.confirmBlockedByTotals &&
    confirmBlockedReason !== t.confirmed
      ? confirmBlockedReason
      : null;
  const note =
    lockedReason !== null
      ? showLockedNote
        ? lockedReason
        : null
      : (saveBlockedReason ?? confirmNote);

  return (
    <div className="pop-action-bar">
      <div className="pop-action-note">
        {isSaved && <AlertBanner variant="success" title={t.saved} />}
        {isJustConfirmed && (
          <AlertBanner variant="success" title={t.confirmSucceeded}>
            {t.confirmed}
          </AlertBanner>
        )}
        {isConfirmed && !isJustConfirmed && <AlertBanner variant="info" title={t.confirmed} />}
        {!isConfirmed && note !== null && <p className="field-note">{note}</p>}
      </div>

      <Button
        type="button"
        variant="outlined"
        size="xl"
        className={popTouchClass('primary')}
        disabled={isConfirmed || lockedReason !== null || isSending}
        onClick={onSave}
      >
        {t.save}
      </Button>
      <Button
        type="button"
        variant="filled"
        size="xl"
        className={popTouchClass('destructive')}
        disabled={
          lockedReason !== null || confirmBlockedReason !== null || workerMissing || isSending
        }
        onClick={onConfirm}
      >
        {t.confirm}
      </Button>
    </div>
  );
};
