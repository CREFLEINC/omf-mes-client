import { useSession } from '../../patterns/session';
import { type StockScope } from '../../patterns/stock-scope';
import { toWebAccess } from '../../patterns/web-access';
import { StockStatusScreen } from './screen';

/** 없앤 「재고 직접 등록」 탭의 주소 — 그 화면 권한(W-01-17)으로 [재고 직접 등록] 단추를 세운다. */
const DIRECT_REGISTRATION_PATH = '/logistics/stock-direct-registration';

/**
 * 메뉴의 현황 관리 탭(자재 · 제품) — [재고 직접 등록] 팝업 권한을 세션으로 정해 화면에 넘긴다(omf-all-around#400).
 * 권한은 없앤 탭의 화면 권한 그대로이고 두 범위 모두 같은 권한을 본다.
 */
export const StockStatusRoute = ({ scope }: { scope: StockScope }) => {
  const { session } = useSession();

  return (
    <StockStatusScreen
      scope={scope}
      canDirectRegistration={toWebAccess(session?.permissions).allows(DIRECT_REGISTRATION_PATH)}
    />
  );
};
