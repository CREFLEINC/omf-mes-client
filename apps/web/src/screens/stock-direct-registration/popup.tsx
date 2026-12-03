import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { StockDirectRegistrationScreen } from './screen';

const t = messages.stockDirectRegistration;

/**
 * 현황 관리의 [재고 직접 등록] 팝업(omf-all-around#400) — 없앤 「재고 직접 등록」 탭의 화면을 그대로 담는다
 * (조회 · 처리 이력 · [등록] · [정보 조회] · [발주 연결] · [작업지시 연결]). 동작은 탭이던 때와 같다.
 */
export const StockDirectRegistrationPopup = ({ onClose }: { onClose: () => void }) => (
  <Dialog
    className="stock-direct-registration-dialog"
    open
    size="lg"
    onClose={onClose}
    closeOnBackdropClick={false}
    title={t.title}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
  >
    <StockDirectRegistrationScreen embedded />
  </Dialog>
);
