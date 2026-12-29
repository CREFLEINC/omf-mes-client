import { lifecycleBlockOf, type Lot } from '../../patterns/lots';

/** 실사 창고의 유형과 다루는 품목 유형(관리웹 창고 설정). */
export interface CountWarehouse {
  warehouseTypeCode?: string | null;
  handledItemTypeCodes?: readonly string[] | null;
}

const MATERIAL_TYPES = ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'] as const;
const TYPES_BY_WAREHOUSE: Readonly<Record<string, readonly string[]>> = {
  MATERIAL: MATERIAL_TYPES,
  PRODUCTION: MATERIAL_TYPES,
  PRODUCT: ['FINISHED', 'MERCHANDISE'],
};

/**
 * 이 창고에 둘 수 있는 품목 유형. 창고 설정의 「다루는 품목 유형」이 있으면 그것을, 없으면 창고 유형으로 정한다
 * (사용자 결정 2026-12-29). 일반 · 재공 · 재작업 등은 null — 품목 유형을 보지 않는다.
 */
export const allowedItemTypesOf = (
  warehouse: CountWarehouse | null | undefined,
): readonly string[] | null => {
  if (warehouse === null || warehouse === undefined) return null;
  const handled = warehouse.handledItemTypeCodes ?? [];
  if (handled.length > 0) return handled;

  return TYPES_BY_WAREHOUSE[warehouse.warehouseTypeCode ?? ''] ?? null;
};

export interface LotStock {
  warehouseId: number | null;
  onHandQty: number;
}

export type LotRefusal =
  | { kind: 'waiting' }
  | { kind: 'voided' }
  | { kind: 'itemType'; itemTypeCode: string }
  | { kind: 'otherWarehouse'; warehouseIds: number[] }
  | { kind: 'noStock' }
  | { kind: 'stockFailed' };

/**
 * 실사 목록에 없는 LOT 을 이 창고 실사에 더해도 되는가. 막을 이유가 있으면 그 이유를 돌려준다.
 * 순서: LOT 상태 → 품목 유형 → 다른 창고 재고 → 재고 없음(생산 투입 · 출고 완료). 같은 창고의 다른 위치에만
 * 있으면 받는다 — 위치가 바뀐 재고를 찾은 것이다. 재고는 단말 공장 안의 창고만 보인다(재고 조회 API 범위).
 */
export const lotRefusalOf = (input: {
  lot: Pick<Lot, 'lifecycleStatusCode'>;
  itemTypeCode: string | null | undefined;
  /** 실사 창고 — 창고 설정을 받지 못해도(warehouse null) 이 번호로 같은 창고 재고를 가른다. */
  warehouseId: number;
  warehouse: CountWarehouse | null;
  stocks: readonly LotStock[];
}): LotRefusal | null => {
  const block = lifecycleBlockOf(input.lot);
  if (block === 'WAITING') return { kind: 'waiting' };
  if (block === 'VOIDED') return { kind: 'voided' };

  const allowed = allowedItemTypesOf(input.warehouse);
  const type = input.itemTypeCode;
  if (allowed !== null && typeof type === 'string' && type !== '' && !allowed.includes(type)) {
    return { kind: 'itemType', itemTypeCode: type };
  }

  const held = input.stocks.filter((each) => each.onHandQty > 0);
  // 창고를 알 수 없는 재고 줄이 있으면 가를 수 없다 — 받지 않는다.
  if (held.some((each) => each.warehouseId === null)) return { kind: 'stockFailed' };
  const others = [
    ...new Set(
      held
        .map((each) => each.warehouseId)
        .filter((id): id is number => id !== null && id !== input.warehouseId),
    ),
  ];
  if (others.length > 0) return { kind: 'otherWarehouse', warehouseIds: others };
  if (held.length === 0) return { kind: 'noStock' };

  return null;
};
