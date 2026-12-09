import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts } from '../../patterns/info-facts';

const t = messages.returnReceipt;

export interface ConfirmSummary {
  /** 원 출하번호 — 원 출하 없이 등록이면 `null` */
  shipmentNo: string | null;
  /** 반품 줄 수 「2줄」 */
  lines: string;
  /** 반품 수량의 합 「1,391 EA」 — 단위가 섞이면 `null` */
  total: string | null;
  /** 「S550 › S550-RCV」 */
  destination: string;
  /** 반품 사유 이름 — 고르지 않았으면 `null` */
  reason: string | null;
}

export interface ConfirmDialogProps {
  summary: ConfirmSummary;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * 반품 입고 등록 확인 — 등록은 되돌릴 수 없어 누르기 전에 무엇이 어디로 들어가는지 한 번 보인다
 * (사용자 결정 2026-12-09 안 A). 화면 아래에 늘 있던 「이 등록이 하는 일」 상자를 대신한다.
 */
export const ConfirmDialog = ({ summary, onConfirm, onClose }: ConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-send"
    open
    onClose={onClose}
    size="md"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.confirm.title}
    footer={
      <div className="confirm-foot">
        <span className="return-receipt-confirm-note">{t.confirm.irreversible}</span>
        <span className="confirm-foot-actions">
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onConfirm}>{t.confirm.submit}</Button>
        </span>
      </div>
    }
  >
    <InfoFacts
      rows={[
        [{ label: t.confirm.shipment, value: summary.shipmentNo ?? t.confirm.noShipment }],
        [
          { label: t.panes.lines, value: summary.lines },
          ...(summary.total === null ? [] : [{ label: t.fields.returnQty, value: summary.total }]),
          { label: t.confirm.destination, value: summary.destination },
          ...(summary.reason === null ? [] : [{ label: t.fields.reason, value: summary.reason }]),
          { label: t.fields.lotStatus, value: t.confirm.holdNote },
        ],
      ]}
    />
  </Dialog>
);
