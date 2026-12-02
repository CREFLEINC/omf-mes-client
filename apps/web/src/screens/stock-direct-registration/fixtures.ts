import { jsonResponse, type StubFetch } from '../../test/api-harness';
import type { Registration } from './types';

/** 합성값 — 실제 운영 자료가 아니다. */
let sent: Request[] = [];
export const requestsSent = (): Request[] => sent;
export const bodiesSent = async (method: string, pathname: string): Promise<unknown[]> =>
  Promise.all(
    sent
      .filter((request) => request.method === method && new URL(request.url).pathname === pathname)
      .map(async (request) => (await request.clone().json()) as unknown),
  );

const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

export const PLANT_ID = 8401;

const plants = [
  {
    plantId: PLANT_ID,
    legalEntityId: 1,
    businessUnitId: 8301,
    plantCode: 'PL-SYN',
    plantName: '합성 공장',
    timezoneCode: 'Asia/Ho_Chi_Minh',
    isActive: true,
  },
];

const baseRow = {
  plantId: PLANT_ID,
  uomId: 7101,
  uomCode: 'EA',
  reasonCode: 'OPENING_STOCK',
  createdAt: '2026-12-01T02:00:00Z',
  createdByName: '합성 등록자',
  canDecide: false,
};

export const registrationRows: Registration[] = [
  {
    ...baseRow,
    stockDirectRegistrationId: 1,
    registrationNo: 'SDR-SYN-0001',
    lotTypeCode: 'MATERIAL',
    itemId: 9101,
    itemCode: 'RM-SYN-01',
    itemName: '합성 원자재',
    quantity: 100,
    warehouseId: 501,
    warehouseName: '합성 자재창고',
    locationId: 602,
    locationCode: 'RM-A-01',
    statusCode: 'POSTED',
    approvalStatusCode: 'APPROVED',
    lotNo: 'LOT-SYN-0001',
  },
  {
    ...baseRow,
    stockDirectRegistrationId: 2,
    registrationNo: 'SDR-SYN-0002',
    lotTypeCode: 'PRODUCTION',
    itemId: 9201,
    itemCode: 'FG-SYN-01',
    itemName: '합성 완제품',
    quantity: 20,
    warehouseId: 501,
    warehouseName: '합성 자재창고',
    locationId: 602,
    locationCode: 'RM-A-01',
    statusCode: 'REGISTERED',
    approvalRequestId: 802,
    approvalStatusCode: 'PENDING',
    /* 보는 사람이 지금 차례 결재자다 — [결재]가 선다. */
    canDecide: true,
  },
  {
    ...baseRow,
    stockDirectRegistrationId: 3,
    registrationNo: 'SDR-SYN-0003',
    lotTypeCode: 'WIP',
    itemId: 9201,
    itemCode: 'FG-SYN-01',
    itemName: '합성 완제품',
    quantity: 30,
    targetRoutingOperationId: 7702,
    targetOperationSeq: 20,
    targetProcessName: '합성 조립',
    statusCode: 'POSTED',
    approvalStatusCode: 'APPROVED',
    lotNo: 'LOT-SYN-0003',
  },
  {
    ...baseRow,
    stockDirectRegistrationId: 4,
    registrationNo: 'SDR-SYN-0004',
    lotTypeCode: 'MATERIAL',
    itemId: 9101,
    itemCode: 'RM-SYN-01',
    itemName: '합성 원자재',
    quantity: 40,
    warehouseId: 501,
    warehouseName: '합성 자재창고',
    locationId: 602,
    locationCode: 'RM-A-01',
    manufacturedOn: '2026-11-30',
    reasonCode: 'MISSING_ENTRY',
    remarks: '반려 사유 반영 전',
    statusCode: 'REGISTERED',
    approvalStatusCode: 'REJECTED',
  },
];

const items = [
  {
    itemId: 9101,
    itemCode: 'RM-SYN-01',
    itemName: '합성 원자재',
    itemTypeCode: 'RAW_MATERIAL',
    baseUomId: 7101,
    lotControlled: true,
    serialControlTypeCode: 'NONE',
    inspectionRequired: false,
    fifoPolicyCode: 'FIFO',
    negativeStockAllowed: false,
    isActive: true,
    /* 품목 LOT 기본값 — 1,000 EA · 봉지 10. */
    defaultLotStorageUomId: 7101,
    defaultProductionLotSize: 1000,
    defaultPackageUomId: 7102,
    defaultPackageCount: 10,
    erpSpec: null,
    erpItemGroupCode: null,
  },
  {
    itemId: 9201,
    itemCode: 'FG-SYN-01',
    itemName: '합성 완제품',
    itemTypeCode: 'FINISHED',
    baseUomId: 7101,
    lotControlled: true,
    serialControlTypeCode: 'NONE',
    inspectionRequired: false,
    fifoPolicyCode: 'FIFO',
    negativeStockAllowed: false,
    isActive: true,
    erpSpec: null,
    erpItemGroupCode: null,
  },
];

const location = (locationId: number, locationCode: string, extra: Record<string, unknown>) => ({
  locationId,
  warehouseId: 501,
  locationCode,
  locationName: locationCode,
  aliasName: null,
  isActive: true,
  locationLevelCode: 'ZONE',
  isLeaf: true,
  systemRoleCode: null,
  ...extra,
});

const pathOf = (request: Request): string => new URL(request.url).pathname;

export interface StubOptions {
  rows?: Registration[];
  /** 등록 POST 응답 — 기본 201. */
  createResponse?: () => Response;
  /** 결재 승인 응답 — 기본 200. 반영 못 한 승인(400)을 시험한다. */
  approveResponse?: () => Response;
}

/** 이 화면이 부르는 모든 조회 · 쓰기를 받는 스텁. 보낸 요청은 `requestsSent()` 로 본다. */
export const directRegistrationStub = (options: StubOptions = {}): StubFetch => {
  sent = [];
  const rows = options.rows ?? registrationRows;
  return async (request) => {
    sent.push(request.clone());
    const path = pathOf(request);
    const query = new URL(request.url).searchParams;
    if (request.method === 'GET') {
      if (path === '/mdm/plants') return jsonResponse(page(plants));
      if (path === '/mdm/code-values') {
        return query.get('codeGroupCode') === 'STOCK_DIRECT_REGISTRATION_REASON'
          ? jsonResponse(
              page([
                { code: 'OPENING_STOCK', codeName: '기초재고 이관', isActive: true },
                { code: 'MISSING_ENTRY', codeName: '전산 누락 보정', isActive: true },
                { code: 'OTHER', codeName: '기타', isActive: true },
              ]),
            )
          : jsonResponse(page([]));
      }
      if (path === '/inventory/stock-direct-registrations') {
        return jsonResponse({
          ...page(rows),
          statusCounts: { PENDING: 1, REJECTED: 1, POSTED: 2 },
        });
      }
      const detail = /^\/inventory\/stock-direct-registrations\/(\d+)$/.exec(path);
      if (detail !== null) {
        const row = rows.find((each) => each.stockDirectRegistrationId === Number(detail[1]));
        return jsonResponse(row, { headers: { ETag: '"7"' } });
      }
      if (/^\/app\/approval-requests\/\d+$/.test(path)) {
        return jsonResponse({ approvalRequestId: 802 }, { headers: { ETag: '"3"' } });
      }
      if (path === '/mdm/warehouses') {
        return jsonResponse(
          page([
            {
              warehouseId: 501,
              plantId: PLANT_ID,
              businessUnitId: 8301,
              warehouseCode: 'WH-RM',
              warehouseName: '합성 자재창고',
              warehouseTypeCode: 'MATERIAL',
              isExternal: false,
              isDefect: false,
              isActive: true,
            },
          ]),
        );
      }
      if (path === '/mdm/locations' && query.has('itemId')) {
        /* 품목 지정 위치 — 합성 완제품만 RM-A-01 하나에 지정돼 있다. */
        return jsonResponse(
          page(
            query.get('itemId') === '9201'
              ? [location(602, 'RM-A-01', { locationLevelCode: 'CELL' })]
              : [],
          ),
        );
      }
      if (path === '/mdm/locations') {
        return jsonResponse(
          page([
            location(601, 'SYS-STAGING', { systemRoleCode: 'PUTAWAY_STAGING' }),
            location(602, 'RM-A-01', { locationLevelCode: 'CELL' }),
          ]),
        );
      }
      if (path === '/mdm/uoms') {
        return jsonResponse(
          page([
            { uomId: 7101, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true },
            { uomId: 7102, uomCode: 'BAG', uomName: '봉지', decimalScale: 0, isActive: true },
          ]),
        );
      }
      if (path === '/mdm/items') {
        const types = query.getAll('itemTypeCode').flatMap((value) => value.split(','));
        return jsonResponse(
          page(items.filter((item) => types.length === 0 || types.includes(item.itemTypeCode))),
        );
      }
      const itemDetail = /^\/mdm\/items\/(\d+)$/.exec(path);
      if (itemDetail !== null) {
        return jsonResponse({
          item: items.find((item) => item.itemId === Number(itemDetail[1])),
          editability: { codeEditable: false, reason: 'EDITABLE' },
        });
      }
      if (path === '/planning/routings') {
        return jsonResponse({
          items: [
            {
              routingId: 7700,
              itemId: 9201,
              routingCode: 'RT-SYN',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              isDefault: true,
            },
          ],
        });
      }
      if (path === '/planning/routings/7700/operations') {
        return jsonResponse({
          items: [
            {
              routingOperationId: 7701,
              routingId: 7700,
              operationSeq: 10,
              processId: 1,
              operationName: '합성 가공',
            },
            {
              routingOperationId: 7702,
              routingId: 7700,
              operationSeq: 20,
              processId: 2,
              operationName: '합성 조립',
            },
          ],
        });
      }
    }
    if (request.method === 'POST' && path === '/inventory/stock-direct-registrations') {
      return (
        options.createResponse?.() ??
        jsonResponse({ ...rows[1], approvalStatusCode: 'PENDING' }, { status: 201 })
      );
    }
    if (request.method === 'PUT' && /^\/inventory\/stock-direct-registrations\/\d+$/.test(path)) {
      return jsonResponse({ ...rows[3], approvalStatusCode: 'PENDING' });
    }
    if (request.method === 'POST' && /^\/app\/approval-requests\/\d+:approve$/.test(path)) {
      return options.approveResponse?.() ?? jsonResponse({ request: { approvalRequestId: 802 } });
    }
    if (request.method === 'POST' && /^\/app\/approval-requests\/\d+:reject$/.test(path)) {
      return jsonResponse({ request: { approvalRequestId: 802 } });
    }
    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };
};
