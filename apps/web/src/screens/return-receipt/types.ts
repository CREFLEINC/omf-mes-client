import type { components } from '@omf-mes/api-client';
import { formatQty as formatSharedQty } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';

/**
 * W-04-06 화면 슬라이스의 계약.
 *
 * ⭐ 한 화면이 두 계약을 쓴다 — 원 출하 조회는 04(출하), 입고 처리는 01(자재창고). 생성물은 한 벌로
 * 합쳐져 있어 여기서는 스키마 이름만 가른다.
 *
 * 이 파일은 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

export type PageMeta = components['schemas']['PageMeta'];
export type Shipment = components['schemas']['Shipment'];
export type ShipmentLotAllocation = components['schemas']['ShipmentLotAllocation'];
export type Lot = components['schemas']['Lot'];
export type GoodsReceiptCreate = components['schemas']['GoodsReceiptCreate'];
export type GoodsReceiptLineCreate = components['schemas']['GoodsReceiptLineCreate'];
export type GoodsReceiptDetailResponse = components['schemas']['GoodsReceiptDetailResponse'];
export type WarehouseResponse = components['schemas']['Warehouse'];
export type LocationResponse = components['schemas']['Location'];

/** 수량 글 — 천 단위 쉼표(공용 표기). 값이 없으면 빈 글이다. */
export const formatQty = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : formatSharedQty(value);

/**
 * 일시(`shippedAt`)의 날짜 부분 — **공장 시각의 날짜**다(`patterns/plant-time` · omf-all-around#20).
 * 서버가 UTC 로 보내므로 앞 10자를 자르면 공장 시각 00:00~06:59 의 건이 전날로 보인다.
 * 공장 시각으로 읽지 못하는 값은 기존처럼 앞 10자를 낸다.
 */
export const formatDate = (value: string | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? ''
    : (toPlantDateTimeParts(value)?.date ?? value.slice(0, 10));

/**
 * 원 출하 목록의 한 줄 — **한 칸에 값 하나**다(사용자 결정 2026-12-09 안 A). 품목은 첫 코드와 나머지 수, LOT 은 개수만 든다.
 * 무엇이 나갔는지는 줄을 고르면 오른쪽 반품 LOT 표가 보인다.
 *
 * ⚠ 목록 응답의 `lines`·`allocations` 는 선택 필드다 — 없으면 「없다」가 아니라 **모른다**다.
 * `null` 로 들고 있다가 표시 지점에서 「—」를 적는다. 0 으로 접으면 배분이 없는 출하처럼 보인다.
 */
export interface ShipmentRow {
  shipmentId: number;
  shipmentNo: string;
  shippedAtText: string;
  statusCode: string;
  /** 고객 이름 — 응답에 고객이 안 오면 `null` */
  customerName: string | null;
  /** 첫 라인의 품목코드 — 라인이 안 오면 `null` */
  firstItemCode: string | null;
  /** 첫 품목 말고 남은 품목 수(같은 품목의 라인은 한 번만 센다) */
  otherItemCount: number;
  /** 배분된 LOT 수 — 배분이 안 온 라인이 있으면 `null` */
  lotCount: number | null;
  /** 출하 수량의 합 — 라인이 안 오거나 단위가 섞이면 `null` */
  shippedQty: number | null;
}

const itemCodeOf = (line: NonNullable<Shipment['lines']>[number]): string =>
  line.allocations?.[0]?.itemCode ?? String(line.itemId);

export const toShipmentRow = (data: Shipment): ShipmentRow => {
  const base = {
    shipmentId: data.shipmentId,
    shipmentNo: data.shipmentNo,
    shippedAtText: formatDate(data.shippedAt),
    statusCode: data.statusCode,
    customerName: data.customer?.partnerName ?? null,
  };
  const lines = data.lines;
  if (lines === undefined || lines.length === 0) {
    return {
      ...base,
      firstItemCode: null,
      otherItemCount: 0,
      lotCount: lines === undefined ? null : 0,
      shippedQty: null,
    };
  }

  const itemCodes = [...new Set(lines.map(itemCodeOf))];
  const firstUom = lines[0]?.uomId;

  return {
    ...base,
    firstItemCode: itemCodes[0] ?? null,
    otherItemCount: Math.max(0, itemCodes.length - 1),
    lotCount: lines.some((line) => line.allocations === undefined)
      ? null
      : lines.reduce((sum, line) => sum + (line.allocations?.length ?? 0), 0),
    shippedQty: lines.some((line) => line.uomId !== firstUom)
      ? null
      : lines.reduce((sum, line) => sum + line.shippedQty, 0),
  };
};

/**
 * 고른 원 출하의 머리 — 상세 머리 표가 보인다. 값이 안 오면 `null` 로 두고 표시 지점에서 「—」를 적는다.
 */
export interface ShipmentHead {
  shipmentNo: string;
  shippedAtText: string;
  statusCode: string;
  customer: { partnerCode: string; partnerName: string } | null;
  salesOrderNo: string | null;
  shipmentRequestNo: string | null;
  /** 출고 창고 — 응답에 없으면 빈 목록이다(창고 목록에서 찾아 적는다) */
  sourceWarehouses: { warehouseCode: string; warehouseName: string }[];
  /** 출고 창고 번호 — 입고 창고를 같은 공장으로 좁히는 데 쓴다 */
  sourceWarehouseId: number | null;
  lotCount: number;
  /** 출하 수량의 합과 단위 — 단위가 섞이면 `null` */
  shipped: { qty: number; uomId: number } | null;
}

export const toShipmentHead = (detail: Shipment): ShipmentHead => {
  const lines = detail.lines ?? [];
  const allocations = lines.flatMap((line) => line.allocations ?? []);
  const firstUom = lines[0]?.uomId;
  const warehouses = detail.warehouses ?? [];

  return {
    shipmentNo: detail.shipmentNo,
    shippedAtText: formatDate(detail.shippedAt),
    statusCode: detail.statusCode,
    customer: detail.customer ?? null,
    salesOrderNo: detail.salesOrderNo ?? null,
    shipmentRequestNo: detail.shipmentRequestNo ?? null,
    sourceWarehouses: warehouses.map(({ warehouseCode, warehouseName }) => ({
      warehouseCode,
      warehouseName,
    })),
    sourceWarehouseId:
      detail.warehouseId ?? warehouses[0]?.warehouseId ?? allocations[0]?.warehouseId ?? null,
    lotCount: allocations.length,
    shipped:
      firstUom === undefined || lines.some((line) => line.uomId !== firstUom)
        ? null
        : { qty: lines.reduce((sum, line) => sum + line.shippedQty, 0), uomId: firstUom },
  };
};

/**
 * 반품 라인의 근원 — **원 출하의 배분 한 줄**이거나 **직접 찾은 LOT 하나**다.
 *
 * ⭐ 배분(`shipmentLotAllocationId`)이 있어야 「어느 출하의 어느 LOT 이 돌아왔는지」가 이어진다
 * (`originalShipmentLotAllocationId`). 한 LOT 이 여러 출하에 나뉘어 나가므로 서버는 `lotId` 만으로
 * 못 잇는다 — 이 값은 등록 시점에만 알 수 있다(스펙 §5-3).
 */
export interface ReturnLineSource {
  /** 줄 식별 — `alloc:<배분>` 또는 `lot:<LOT>` */
  key: string;
  allocationId: number | null;
  itemId: number;
  itemCode: string | null;
  /** 배분은 품목명을 실어 온다. 직접 찾은 LOT 은 품목 번호만 들어 이름을 따로 푼다 */
  itemName: string | null;
  lotId: number;
  lotNo: string;
  uomId: number;
  /** 원 출하가 있을 때만 — 반품 수량의 상한이다. 직접 입력은 상한이 없다 */
  shippedQty: number | null;
  /** 직접 찾은 LOT 의 공장 — 입고 창고를 같은 공장으로 좁힌다. 배분은 원 출하의 출고 창고가 정한다 */
  plantId: number | null;
}

export const toReturnLineSources = (detail: Shipment): ReturnLineSource[] =>
  (detail.lines ?? []).flatMap((line) =>
    (line.allocations ?? []).map((allocation) => ({
      key: `alloc:${String(allocation.shipmentLotAllocationId)}`,
      allocationId: allocation.shipmentLotAllocationId,
      itemId: allocation.itemId,
      itemCode: allocation.itemCode,
      itemName: allocation.itemName,
      lotId: allocation.lotId,
      lotNo: allocation.lotNo ?? String(allocation.lotId),
      uomId: allocation.uomId,
      shippedQty: allocation.allocatedQty,
      plantId: null,
    })),
  );

/** 직접 찾은 LOT — 품목·단위는 LOT 이 정한다. 원 출하 수량은 모른다. */
export const toLotLineSource = (lot: Lot): ReturnLineSource => ({
  key: `lot:${String(lot.lotId)}`,
  allocationId: null,
  itemId: lot.itemId,
  itemCode: null,
  itemName: null,
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  uomId: lot.uomId,
  shippedQty: null,
  plantId: lot.plantId,
});

export interface WarehouseView {
  warehouseId: number;
  plantId: number;
  warehouseCode: string;
  warehouseName: string;
  isDefect: boolean;
  isActive: boolean;
}

export const toWarehouseView = (data: WarehouseResponse): WarehouseView => ({
  warehouseId: data.warehouseId,
  plantId: data.plantId,
  warehouseCode: data.warehouseCode,
  warehouseName: data.warehouseName,
  isDefect: data.isDefect,
  isActive: data.isActive,
});

export interface LocationView {
  locationId: number;
  locationCode: string;
  locationName: string;
  /** MES 별칭 — 보일 때는 `locationOptionLabel` 이 「코드 · 별칭」으로 짓는다. */
  aliasName?: string | null;
  parentLocationId: number | null;
  isActive: boolean;
}

export const toLocationView = (data: LocationResponse): LocationView => ({
  locationId: data.locationId,
  locationCode: data.locationCode,
  locationName: data.locationName,
  aliasName: data.aliasName,
  parentLocationId: data.parentLocationId ?? null,
  isActive: data.isActive,
});
