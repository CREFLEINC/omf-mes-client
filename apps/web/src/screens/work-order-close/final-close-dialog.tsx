import { AlertBanner, Button, Dialog, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { finalCloseLeadOf, toFinalCloseSummary } from './final-close-model';
import { useWorkOrderFinalClosePreview } from './queries';

const t = messages.workOrderClose.finalClose;

export interface WorkOrderFinalCloseDialogProps {
  workOrderId: number;
  workOrderNo: string;
  /** 마감 전 W/O 를 바로 최종 마감한다(「마감하고 최종 마감」) — 첫 줄 「마감도 함께 합니다.」 */
  alsoClose: boolean;
  /** 거절 문구 자리(대화 안). */
  banner?: ReactNode;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * 최종 마감 확인 대화(screens/W-02-05 노트 「확인 대화」 · 선례 `inbound-work-record/finalize-dialog`).
 * 무엇을 잇는지는 미리보기(같은 조회 키)에서 읽는다 — 미리보기를 못 읽어도 최종 마감은 막지 않는다(안내는 막지 않는다).
 */
export const WorkOrderFinalCloseDialog = ({
  workOrderId,
  workOrderNo,
  alsoClose,
  banner,
  isSubmitting,
  onClose,
  onConfirm,
}: WorkOrderFinalCloseDialogProps) => {
  const preview = useWorkOrderFinalClosePreview(workOrderId);
  const summary = preview.data === undefined ? null : toFinalCloseSummary(preview.data);

  return (
    <Dialog
      open
      size="md"
      className="work-order-final-close-dialog dialog-icon-lock"
      title={t.dialog.title(workOrderNo)}
      onClose={isSubmitting ? () => undefined : onClose}
      footer={
        <div className="work-order-close-actions">
          <Button variant="outlined" disabled={isSubmitting} onClick={onClose}>
            {t.dialog.cancel}
          </Button>
          <Button loading={isSubmitting} onClick={onConfirm}>
            {t.dialog.confirm}
          </Button>
        </div>
      }
    >
      <div className="work-order-final-close-dialog-body">
        <AlertBanner variant="warning">
          {alsoClose && <p>{t.dialog.alsoClose}</p>}
          <p>{finalCloseLeadOf(preview.data?.materials ?? null)}</p>
        </AlertBanner>
        {summary !== null ? (
          <ul className="work-order-final-close-summary">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : preview.isError ? (
          <p className="field-note">{t.dialog.previewUnavailable}</p>
        ) : (
          <div role="status" aria-label={t.loading}>
            <SkeletonText lines={2} />
          </div>
        )}
        {banner}
      </div>
    </Dialog>
  );
};
