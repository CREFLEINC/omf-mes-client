import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { JudgmentConfirmDialog } from '../../patterns/judgment-confirm-dialog';
import { toJudgmentDirection } from './judgment-direction';
import type { TransitionPreview } from './transition-preview';

const t = messages.oqcInspection.confirm;

export interface ConfirmDialogProps {
  inspectionRequestNo: string;
  judgmentCode: string;
  judgmentLabel: string;
  preview: TransitionPreview | null;
  hasLot?: boolean;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmDialog = ({
  inspectionRequestNo,
  judgmentCode,
  judgmentLabel,
  preview,
  hasLot = true,
  banner,
  isSaving,
  onClose,
  onConfirm,
}: ConfirmDialogProps) => (
  <JudgmentConfirmDialog
    inspectionRequestNo={inspectionRequestNo}
    judgmentLabel={judgmentLabel}
    direction={preview?.direction ?? toJudgmentDirection(judgmentCode)}
    quantities={
      preview === null
        ? null
        : { accepted: preview.accepted, rejected: preview.rejected, held: preview.held }
    }
    picked={!hasLot}
    applyLines={[t.applyPicking, t.applyPickedNotReturned]}
    banner={banner}
    isSaving={isSaving}
    onClose={onClose}
    onConfirm={onConfirm}
  />
);
