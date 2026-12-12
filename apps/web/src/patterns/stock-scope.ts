import { createContext, useContext } from 'react';

export type StockScope = 'material' | 'product';

export const STOCK_SCOPE_ITEM_TYPES: Record<StockScope, readonly string[]> = {
  material: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL', 'SEMI_FINISHED'],
  product: ['FINISHED', 'MERCHANDISE'],
};

export const STOCK_SCOPE_PATHS: Record<
  StockScope,
  { status: string; stocktaking: string; disposal: string }
> = {
  material: {
    status: '/logistics/stock-status',
    stocktaking: '/logistics/stocktaking',
    disposal: '/logistics/material-disposal',
  },
  product: {
    status: '/shipment/product-stock-status',
    stocktaking: '/shipment/product-stocktaking',
    disposal: '/shipment/product-disposal-request',
  },
};

export const StockScopeContext = createContext<StockScope | null>(null);

export const useStockScopeItemTypes = (): string[] | undefined => {
  const scope = useContext(StockScopeContext);

  return scope === null ? undefined : [...STOCK_SCOPE_ITEM_TYPES[scope]];
};
