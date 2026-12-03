import { describe, expect, it } from 'vitest';

import { PLANTS_AND_OA_CODES_KEY } from '../patterns/oa-access';
import { inboxKeys } from './approval-inbox/queries';
import { purchaseOrderKeys } from './erp-purchase-order/queries';
import { partnerKeys } from './erp-partner/queries';
import { ERP_PURCHASE_ORDER_KEYS, excessKeys } from './inbound-schedule/excess-queries';
import { progressKeys } from './inbound-schedule/progress-queries';
import { scheduleKeys } from './inbound-schedule/queries';
import { SIBLING_KEYS } from './inbound-work-record/queries';
import { REINSPECTION_REASONS_KEY } from './parts-iqc-inspection/reinspection-reason-field';
import { labelKeys } from './shipping-packing-label/queries';
import { MOLD_LOOKUP_KEY } from './shot-conversion/queries';
import { STOCK_CODE_NAMES_KEY } from './stock-status/code-names';
import { lookupKeys } from './warehouse-layout/lookups';
import { layoutKeys } from './warehouse-layout/queries';

/*
 * 화면끼리 키 모듈을 가져오지 않아, 저장 뒤 다른 화면 캐시를 무효화하는 곳은 키를 글자로 베껴 둔다(omf-all-around#388).
 * 베낀 쪽은 각 화면 시험이 「이 글자를 무효화한다」를 단언하고, 여기서는 소유 화면의 실제 키가 그 글자로
 * 시작하는지 단언한다 — 소유 쪽 키가 바뀌면 여기서 깨져 베낀 곳을 함께 고치게 된다.
 */
const startsWith = (key: readonly unknown[], prefix: readonly unknown[]) =>
  expect(key.slice(0, prefix.length)).toEqual(prefix);

describe('다른 화면에서 글자로 베낀 조회 키가 소유 화면의 키와 맞다', () => {
  it('결재함 — 결재 상신 화면들(재고조정 · 폐기 출고 · 문서 진행현황 · 제품 폐기 요청 · 출하 일정 · 실적 정정)', () => {
    startsWith(inboxKeys.pendingCount(), ['approval-requests']);
    expect(inboxKeys.all).toEqual(['approval-requests']);
  });

  it('공통코드 값 저장 → OA 공장 코드 · IQC 재검 사유 · 재고 코드 이름', () => {
    expect(PLANTS_AND_OA_CODES_KEY).toEqual(['oa-access', 'plants-and-codes']);
    expect(REINSPECTION_REASONS_KEY).toEqual(['iqc-inbound-lot', 'reinspection-reasons']);
    expect(STOCK_CODE_NAMES_KEY).toEqual(['stock-status', 'code-names']);
  });

  it('거래처 역할 저장 → ERP 거래처 역할', () => {
    startsWith(partnerKeys.roles(1), ['erp-partner', 'roles']);
  });

  it('툴 저장 → 타발수 환산 툴 목록', () => {
    expect(MOLD_LOOKUP_KEY).toEqual(['lookups', 'molds']);
  });

  it('출하 단위 마감 → 포장 라벨', () => {
    startsWith(labelKeys.shipment(1), ['shipping-packing-label']);
  });

  it('창고 위치 · 창고 저장 → 창고 배치도', () => {
    startsWith(layoutKeys.layout(1), ['warehouse-layout', 'layout']);
    startsWith(layoutKeys.locations(1, false), ['warehouse-layout', 'locations']);
    startsWith(lookupKeys.warehouses({} as Parameters<typeof lookupKeys.warehouses>[0]), [
      'warehouse-layout-lookups',
    ]);
  });

  it('입고 작업 실적 · 초과분 연결 → 입고 관리 탭 · ERP 발주 목록과 상세', () => {
    expect(SIBLING_KEYS).toEqual([
      scheduleKeys.all,
      progressKeys.all,
      excessKeys.all,
      ...ERP_PURCHASE_ORDER_KEYS,
    ]);
    const [list, detail] = ERP_PURCHASE_ORDER_KEYS;
    startsWith(purchaseOrderKeys.list({} as Parameters<typeof purchaseOrderKeys.list>[0]), list);
    startsWith(purchaseOrderKeys.detail(1), detail);
  });
});
