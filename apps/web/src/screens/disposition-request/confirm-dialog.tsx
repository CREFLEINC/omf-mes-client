import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts, InfoLong } from '../../patterns/info-facts';

const t = messages.dispositionRequest;

export interface ConfirmSummary {
  lotNo: string;
  /** 「코드 · 이름」 */
  item: string;
  /** 「1,200 EA」 */
  qty: string;
  /** 이미 등록된 부적합의 번호 — 아직 없으면 `null`(등록과 의뢰를 이어서 한다) */
  nonconformanceNo: string | null;
  /** 새로 등록할 부적합의 심각도 이름 · 내용 — 이미 등록된 대상이면 `null` */
  severity: string | null;
  description: string | null;
}

export interface ConfirmDialogProps {
  summary: ConfirmSummary;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * 판정 의뢰 확인 — 부적합 등록과 의뢰는 되돌릴 수 없어 누르기 전에 무엇을 넘기는지 한 번 보인다
 * (사용자 결정 2026-12-09 안 A). 부적합이 아직 없는 대상은 여기서 등록과 의뢰가 이어서 일어난다.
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
        <span className="disposition-request-confirm-note">{t.confirm.irreversible}</span>
        <span className="confirm-foot-actions">
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onConfirm}>{t.confirm.submit}</Button>
        </span>
      </div>
    }
  >
    <div className="disposition-request-confirm">
      <InfoFacts
        rows={[
          [{ label: t.fields.lotNo, value: summary.lotNo }],
          [
            { label: t.confirm.item, value: summary.item },
            { label: t.fields.requestedQty, value: summary.qty },
            ...(summary.nonconformanceNo === null
              ? []
              : [{ label: t.fields.nonconformanceNo, value: summary.nonconformanceNo }]),
            ...(summary.severity === null
              ? []
              : [{ label: t.fields.severity, value: summary.severity }]),
          ],
        ]}
      />
      {summary.description !== null && (
        <InfoLong label={t.fields.description} value={summary.description} />
      )}
      <p>
        {summary.nonconformanceNo === null ? t.confirm.registerAndRequest : t.confirm.requestOnly}
      </p>
    </div>
  </Dialog>
);
