import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Navigate, useSearchParams } from 'react-router';

import { STOCK_SCOPE_PATHS, StockScopeContext, type StockScope } from '../../patterns/stock-scope';
import { useInventoryCountDetail } from '../stocktaking/queries';
import { readCountId } from './filters';

const WAREHOUSE_KEY = 'wh';

const toStatusPath = (scope: StockScope, warehouse: string | null): string => {
  const next = new URLSearchParams();

  if (warehouse !== null && warehouse !== '') next.set(WAREHOUSE_KEY, warehouse);
  next.set('view', 'location');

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

  const warehouse =
    detail.data === undefined
      ? searchParams.get(WAREHOUSE_KEY)
      : String(detail.data.count.warehouseId);

  return <Navigate replace to={toStatusPath(scope, warehouse)} />;
};

export const StocktakingRedirect = ({ scope }: { scope: StockScope }) => {
  const [searchParams] = useSearchParams();
  const countId = readCountId(searchParams);

  if (countId === null) {
    return <Navigate replace to={toStatusPath(scope, searchParams.get(WAREHOUSE_KEY))} />;
  }

  return (
    <StockScopeContext.Provider value={scope}>
      <RedirectWithCount scope={scope} countId={countId} />
    </StockScopeContext.Provider>
  );
};
