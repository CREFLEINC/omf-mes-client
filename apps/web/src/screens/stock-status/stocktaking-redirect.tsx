import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Navigate, useSearchParams } from 'react-router';

import { STOCK_SCOPE_PATHS, StockScopeContext, type StockScope } from '../../patterns/stock-scope';
import { useInventoryCountDetail } from '../stocktaking/queries';
import { COUNT_KEYS, COUNT_TAB, readCountId } from './filters';

/** 옛 재고실사 주소의 창고 키 — 현황 관리와 같은 이름(`wh`)이다. */
const WAREHOUSE_KEY = 'wh';

const toStatusPath = (scope: StockScope, warehouse: string | null, countId: string | null): string => {
  const next = new URLSearchParams();

  if (warehouse !== null && warehouse !== '') next.set(WAREHOUSE_KEY, warehouse);
  next.set('view', 'location');
  next.set(COUNT_KEYS.tab, COUNT_TAB);
  if (countId !== null) next.set(COUNT_KEYS.count, countId);

  return `${STOCK_SCOPE_PATHS[scope].status}?${next.toString()}`;
};

const RedirectWithCount = ({ scope, countId }: { scope: StockScope; countId: number }) => {
  const [searchParams] = useSearchParams();
  const detail = useInventoryCountDetail(countId);

  if (detail.isPending) {
    return (
      <div role="status" aria-label={messages.stocktaking.loading.detail}>
        <SkeletonText lines={2} />
      </div>
    );
  }

  /* 찾지 못하면 옛 주소의 창고와 번호를 그대로 넘긴다 — 현황 관리가 「찾을 수 없습니다」를 낸다. */
  const warehouse =
    detail.data === undefined
      ? searchParams.get(WAREHOUSE_KEY)
      : String(detail.data.count.warehouseId);

  return <Navigate replace to={toStatusPath(scope, warehouse, String(countId))} />;
};

/**
 * 옛 재고실사 주소(`/logistics/stocktaking` · `/shipment/product-stocktaking`)를 현황 관리로 넘긴다(omf-all-around#393).
 * 위치별 보기 · 「실사 이력」 탭으로 열고, 주소에 실사 번호(`ct`)가 있으면 그 실사의 창고를 찾아 함께 고른다.
 */
export const StocktakingRedirect = ({ scope }: { scope: StockScope }) => {
  const [searchParams] = useSearchParams();
  const countId = readCountId(searchParams);

  if (countId === null) {
    return <Navigate replace to={toStatusPath(scope, searchParams.get(WAREHOUSE_KEY), null)} />;
  }

  /* 실사 상세 조회가 범위(자재 · 제품)를 싣는다 — 그 메뉴의 범위로 묻는다. */
  return (
    <StockScopeContext.Provider value={scope}>
      <RedirectWithCount scope={scope} countId={countId} />
    </StockScopeContext.Provider>
  );
};
