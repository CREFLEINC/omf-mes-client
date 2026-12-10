import type { components } from '@omf-mes/api-client';

/**
 * W-04-01 화면 슬라이스의 계약.
 *
 * `api-client`는 `import type`으로만 참조한다 — 런타임 코드를 끌어오지 않아야 화면의 순수성이
 * 유지된다.
 *
 * 이 파일은 이 화면이 소유한다. **다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다** —
 * `shipment-schedule`·`product-stock-status`도 `ShipmentRequest`·`SalesOrder`를 다루지만
 * 형태가 같아도 타입을 공유하면 한 화면의 계약 변화가 다른 화면을 끌고 간다.
 */

/**
 * 계약 사본에 아직 없는 칸 — 서버가 응답에 싣는다(출하 진행 · 장부 P-132, 라인 취소 · ERP 원본 칸 P-67).
 * `erp-sales-order` 화면과 같은 사정이다. 계약 사본에 실려 오면 이 교차 타입을 걷는다.
 */
type SalesOrderResponse = components['schemas']['SalesOrder'] & {
  /** 출하 진행 — `NOT_STARTED` · `PARTIAL` · `COMPLETED` · `CANCELLED` */
  shipStatusCode?: string | null;
};
type SalesOrderLineResponse = components['schemas']['SalesOrderLine'] & {
  /** ERP 가 라인 취소를 보낸 시각. 없으면 살아 있는 라인 */
  cancelledAt?: string | null;
};
type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];
export type ShipmentRequestCreate = components['schemas']['ShipmentRequestCreate'];
export type ShipmentRequestLineCreate = components['schemas']['ShipmentRequestLineCreate'];

export type PageMeta = components['schemas']['PageMeta'];

/** 좌측 목록 한 줄. `lines`는 목록 응답에 실리지 않는다 — 상세(`GET .../{id}`)에서만 온다. */
export interface SalesOrderView {
  salesOrderId: number;
  salesOrderNo: string;
  customerId: number;
  shipToPartnerId: number;
  orderDate: string;
  /** ERP 수주 상태 원본 코드 — 출하 진행이 없을 때만 그대로 보인다 */
  statusCode: string;
  /** 출하 진행 — 목록 상태 칸이 이 값을 한국어 칩으로 그린다. 서버가 싣기 전이면 `null` */
  shipStatusCode: string | null;
}

export const toSalesOrderView = (data: SalesOrderResponse): SalesOrderView => ({
  salesOrderId: data.salesOrderId,
  salesOrderNo: data.salesOrderNo,
  customerId: data.customerId,
  shipToPartnerId: data.shipToPartnerId,
  orderDate: data.orderDate,
  statusCode: data.statusCode,
  shipStatusCode: data.shipStatusCode ?? null,
});

export interface SalesOrderListResult {
  items: SalesOrderView[];
  page: PageMeta;
}

/** 지시서 라인 — 잔여 라인을 뽑는 데 필요한 값만 옮긴다(`line-draft.ts`가 소비한다). */
export interface SalesOrderLineView {
  salesOrderLineId: number;
  /** S/O 줄 번호 — 나눈 줄 묶음을 「SO · 줄」로 가리킨다(피처 012). */
  lineNo: number;
  itemId: number;
  orderedQty: number;
  uomId: number;
  /** 누적 출하 수량. 서버가 유지한다 — 화면이 다시 세지 않는다(공유계약 L-2) */
  shippedQty: number;
  /**
   * 이미 편성한 수량 — 이 줄을 가리키는 출하작업지시 줄의 배정 합(서버 #1376). 남은 수량 = 주문 − 이것.
   * 출하 수량은 이 안에 들어 있다. 서버 편성 잔여 검사와 같은 식이다.
   */
  assignedQty: number;
  /**
   * ERP 창고 코드 — 같은 코드의 MES 창고가 고른 사업부에 있으면 출고 창고를 그것으로 미리 채운다
   * (사용자 결정 2026-12-08). 없으면 빈칸이다.
   */
  erpStorageLocationCode: string | null;
  /** ERP 가 취소한 라인이면 그 시각 — 편성 초안에서 뺀다. */
  cancelledAt: string | null;
}

const toSalesOrderLineView = (data: SalesOrderLineResponse): SalesOrderLineView => ({
  salesOrderLineId: data.salesOrderLineId,
  lineNo: data.lineNo,
  itemId: data.itemId,
  orderedQty: data.orderedQty,
  uomId: data.uomId,
  shippedQty: data.shippedQty,
  assignedQty: data.assignedQty,
  erpStorageLocationCode: data.erpStorageLocationCode ?? null,
  cancelledAt: data.cancelledAt ?? null,
});

/** 지시서 상세 — 편성 폼이 승계 원천으로 쓴다. */
export interface SalesOrderDetailView {
  salesOrderId: number;
  salesOrderNo: string;
  customerId: number;
  shipToPartnerId: number;
  orderDate: string;
  statusCode: string;
  shipStatusCode: string | null;
  /** ERP 수주유형 코드(SO_TYPE) — 머리 표에 코드 그대로 */
  erpOrderTypeCode: string | null;
  lines: SalesOrderLineView[];
}

export const toSalesOrderDetailView = (data: SalesOrderResponse): SalesOrderDetailView => ({
  salesOrderId: data.salesOrderId,
  salesOrderNo: data.salesOrderNo,
  customerId: data.customerId,
  shipToPartnerId: data.shipToPartnerId,
  orderDate: data.orderDate,
  statusCode: data.statusCode,
  shipStatusCode: data.shipStatusCode ?? null,
  erpOrderTypeCode: data.erpOrderTypeCode ?? null,
  lines: (data.lines ?? []).map(toSalesOrderLineView),
});

/** ERP 에서 취소된 S/O 인가 — 수주 상태가 취소이거나 출하 진행이 취소(살아 있는 라인 없음)다. 편성할 수 없다. */
export const isCancelledSalesOrder = (
  order: Pick<SalesOrderDetailView, 'statusCode' | 'shipStatusCode'>,
): boolean => order.statusCode === 'CANCELLED' || order.shipStatusCode === 'CANCELLED';

/**
 * 편성 모드 — **지시서 경유**(고객·납품처 잠김, 라인 고정) 또는 **단독 생성**(전부 직접 입력).
 * `salesOrderId`를 비우면 단독 생성이다(계약 설명 · 계획서 「확정된 것」).
 */
export type AssignmentMode = 'fromOrder' | 'standalone';

/**
 * 출하작업지시 라인 초안 — 아직 보내지 않은 입력이다.
 *
 * **친 글자를 그대로 들고 있는다.** 숫자로 강제해 들고 있으면 지우는 도중에 값이 튄다
 * (전례 `stock-adjust`·`po-register`의 라인 초안과 같은 규율).
 *
 * **`requestedQty`는 지시서 경유 라인에서만 자동 채워지고 읽기 전용이다** — 미결 항목 표의
 * 구현 판단(요청 수량 편집 가능 여부). 단독 생성 줄은 사용자가 입력한다.
 */
export interface ShipmentRequestLineDraft {
  /** 안정 키. 서버로 나가지 않는다 — 표의 `getRowId`가 쓴다 */
  key: string;
  /** 지시서 경유 라인의 원본 라인. 단독 생성 줄은 `null` */
  salesOrderLineId: number | null;
  itemId: string;
  requestedQty: string;
  allocatedQty: string;
  uomId: string;
  shippingInspectionRequired: boolean;
  /**
   * 출고 창고(피처 012 FR-003) — 줄마다 하나, 필수. 고르지 않았으면 빈 글자.
   */
  warehouseId: string;
  /** 첫 줄 창고나 ERP 창고로 채운 값인가(FR-004). 사람이 고르면 거짓. 화면에 따로 적지는 않는다. */
  warehouseFilled: boolean;
  /** 사업부를 바꿔 비운 줄인가 — 노란 테로 짚고 다시 고를 때까지 남는다(FR-004 · US1-7). */
  warehouseCleared: boolean;
  /**
   * 나눈 줄이면 원 줄의 키(피처 012 FR-005). 원 줄·단독 생성 줄은 `null`.
   * 나눈 줄은 원 줄과 같은 `salesOrderLineId` 를 가리키고, 요청 수량은 보내기 직전에 정한다.
   */
  splitOf: string | null;
  /** S/O 줄 번호 — 나눈 줄 묶음을 「SO · 줄」로 가리킨다. 단독 생성 줄은 `null`. */
  salesOrderLineNo: number | null;
  /** ERP 창고 코드 — S/O 원 줄만. 출고 창고를 미리 채우는 데 쓴다. */
  erpStorageLocationCode: string | null;
}

/** 방금 만든 편성 — 결과 안내 구획이 그리는 것 전부다. */
export interface CreatedShipmentRequestView {
  shipmentRequestNo: string;
  /** 서버가 준 글자 그대로(공유계약 G-2) — 「완료」로 옮겨 적지 않는다 */
  statusCode: string;
  lineCount: number;
}

export const toCreatedShipmentRequestView = (
  data: ShipmentRequestResponse,
): CreatedShipmentRequestView => ({
  shipmentRequestNo: data.shipmentRequestNo,
  statusCode: data.statusCode,
  lineCount: data.lines?.length ?? 0,
});

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
