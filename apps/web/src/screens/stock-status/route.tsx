import { useSession } from '../../patterns/session';
import { STOCK_SCOPE_PATHS, type StockScope } from '../../patterns/stock-scope';
import { toWebAccess } from '../../patterns/web-access';
import { StockStatusScreen } from './screen';

/**
 * 메뉴의 현황 관리 탭(자재 · 제품) — 「폐기」 탭 · [일괄 폐기] 권한을 세션으로 정해 화면에 넘긴다(omf-all-around#395).
 * 권한은 없앤 「폐기 처리」 탭 주소의 화면 권한 그대로다 — 두 범위 모두 현황 관리 탭의 권한이다(제품 폐기 요청 권한 W-04-10 은 없앴다).
 */
export const StockStatusRoute = ({ scope }: { scope: StockScope }) => {
  const { session } = useSession();

  return (
    <StockStatusScreen
      scope={scope}
      canDisposal={toWebAccess(session?.permissions).allows(STOCK_SCOPE_PATHS[scope].disposal)}
    />
  );
};
