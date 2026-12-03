import { createContext, useContext } from 'react';

/**
 * 재고 관리 메뉴의 범위 — 구매/자재 › 자재 재고 관리(자재)와 영업/출하 › 제품 재고 관리(제품)(omf-all-around#375).
 *
 * 범위는 **품목 마스터의 품목유형**으로 가른다 — LOT 유무와 관계없다(사용자 결정 2026-12-02).
 * 반제품은 어느 쪽에도 들지 않는다. 범위는 메뉴가 정하고 화면에서 바꿀 수 없다.
 * 같은 현황 관리 · 재고실사 · 재고조정 · 폐기 처리 화면을 두 메뉴가 범위만 달리해 다시 쓴다.
 */
export type StockScope = 'material' | 'product';

/** 범위마다 서버에 보내는 품목유형(`itemTypeCode`). */
export const STOCK_SCOPE_ITEM_TYPES: Record<StockScope, readonly string[]> = {
  material: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'],
  product: ['FINISHED', 'MERCHANDISE'],
};

/** 범위마다 네 탭의 주소 — 화면이 다른 탭으로 보내는 링크가 메뉴를 벗어나지 않게 한다. */
export const STOCK_SCOPE_PATHS: Record<
  StockScope,
  { status: string; stocktaking: string; adjust: string; disposal: string }
> = {
  material: {
    status: '/logistics/stock-status',
    stocktaking: '/logistics/stocktaking',
    adjust: '/logistics/stock-adjust',
    disposal: '/logistics/material-disposal',
  },
  product: {
    status: '/shipment/product-stock-status',
    stocktaking: '/shipment/product-stocktaking',
    adjust: '/shipment/product-stock-adjust',
    disposal: '/shipment/product-disposal-request',
  },
};

/**
 * 화면이 연 메뉴의 범위 — 재고실사 · 재고조정처럼 조회 · 쓰기 훅이 여러 겹인 화면이 범위를 인자로 줄줄이 넘기지 않게
 * 화면 맨 위에서 한 번 준다. 없으면(`null`) 범위로 거르지 않는다 — 조건 없이 부르면 종전과 같은 결과다.
 */
export const StockScopeContext = createContext<StockScope | null>(null);

/** 지금 화면의 범위가 서버에 보낼 품목유형. 범위 밖(제공자 없음)이면 `undefined` — 싣지 않는다. */
export const useStockScopeItemTypes = (): string[] | undefined => {
  const scope = useContext(StockScopeContext);

  return scope === null ? undefined : [...STOCK_SCOPE_ITEM_TYPES[scope]];
};
