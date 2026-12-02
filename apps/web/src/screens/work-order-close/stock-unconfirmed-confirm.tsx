import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

const t = messages.workOrderClose.finalClose.adjust.stockConfirm;

export interface StockUnconfirmedConfirmProps {
  lotNo: string;
  qtyText: string;
  /** 고른(또는 하나뿐인) 잔액 행의 쓸 수 있는 양 — 모르면 `null`. */
  availableText: string | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * 채움 재고 없음 확인(FR-012 · 020 시안 ③ 「재고 없음 확인」 · 선례 `patterns/deselect-confirm`). [취소]면 기록하지
 * 않고 채움 대화로 돌아가고, [등록]이면 재고를 줄이지 않고(있는 만큼도 줄이지 않음) 「재고 미확인」으로 기록만 남긴다.
 */
export const StockUnconfirmedConfirm = ({
  lotNo,
  qtyText,
  availableText,
  isSubmitting,
  onCancel,
  onConfirm,
}: StockUnconfirmedConfirmProps): JSX.Element => (
  <Dialog
    className="dialog-icon-warning"
    open
    size="sm"
    role="alertdialog"
    title={t.title}
    closeOnBackdropClick={false}
    onClose={isSubmitting ? () => undefined : onCancel}
    footer={
      <>
        <Button variant="outlined" disabled={isSubmitting} onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button loading={isSubmitting} onClick={onConfirm}>
          {t.confirm}
        </Button>
      </>
    }
  >
    <p>{t.body}</p>
    <p className="field-note">
      {availableText === null
        ? t.detailUnknown(lotNo, qtyText)
        : t.detail(lotNo, availableText, qtyText)}
    </p>
  </Dialog>
);
