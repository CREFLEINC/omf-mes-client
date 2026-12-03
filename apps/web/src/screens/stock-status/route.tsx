import { useSession } from '../../patterns/session';
import { STOCK_SCOPE_PATHS, type StockScope } from '../../patterns/stock-scope';
import { toWebAccess } from '../../patterns/web-access';
import { StockStatusScreen } from './screen';

/** 없앤 「재고 직접 등록」 탭의 주소 — 그 화면 권한(W-01-17)으로 [재고 직접 등록] 단추를 세운다(omf-all-around#400). */
const DIRECT_REGISTRATION_PATH = '/logistics/stock-direct-registration';

/**
 * 메뉴의 현황 관리 탭(자재 · 제품) — 「폐기」 탭 · [일괄 폐기] 권한을 세션으로 정해 화면에 넘긴다(omf-all-around#395).
 * 권한은 없앤 「폐기 처리」 탭 주소의 화면 권한 그대로다 — 두 범위 모두 현황 관리 탭의 권한이다(제품 폐기 요청 권한 W-04-10 은 없앴다).
 * [재고 직접 등록] 팝업도 같은 방식으로, 없앤 탭의 화면 권한(W-01-17)을 두 범위가 함께 본다(omf-all-around#400).
 */
export const StockStatusRoute = ({ scope }: { scope: StockScope }) => {
  const { session } = useSession();

  return (
    <StockStatusScreen
      scope={scope}
      canDisposal={toWebAccess(session?.permissions).allows(STOCK_SCOPE_PATHS[scope].disposal)}
      canDirectRegistration={toWebAccess(session?.permissions).allows(DIRECT_REGISTRATION_PATH)}
    />
  );
};
