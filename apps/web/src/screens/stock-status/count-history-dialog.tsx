import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CountPane } from './count-pane';

const ts = messages.stocktaking.inStatus;

export interface CountHistoryDialogProps {
  warehouseId: number;
  warehouseLabel: string;
  onClose: () => void;
}

/**
 * [실사 이력] 창(omf-all-around#393 · 사용자 지시 2026-12-03) — 조회 조건의 창고 실사 목록과 고른 실사의 실사 정보 · 실사 상세.
 * 조회만 한다 — 단추는 [닫기] 하나. 장부 수량은 내지 않는다(블라인드 규칙과 상관없이 이 창에 수량 칸이 없다).
 */
export const CountHistoryDialog = ({
  warehouseId,
  warehouseLabel,
  onClose,
}: CountHistoryDialogProps) => (
  <Dialog
    /* 제목 앞 그림은 여는 단추와 같다 — 실사 개시 · 재고조정 창과 같은 규칙. */
    className="dialog-icon-count-history stock-status-count-history-dialog"
    open
    size="lg"
    title={ts.historyTitle(warehouseLabel)}
    onClose={onClose}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
  >
    <CountPane warehouseId={warehouseId} warehouseLabel={warehouseLabel} />
  </Dialog>
);
