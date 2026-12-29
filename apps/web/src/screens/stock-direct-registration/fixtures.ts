import { jsonResponse, type StubFetch } from '../../test/api-harness';
import type { Registration } from './types';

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
  lotCount: 1,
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

export const linkRows: Registration[] = [
  {
    ...baseRow,
    stockDirectRegistrationId: 5,
    registrationNo: 'SDR-SYN-0005',
    lotTypeCode: 'PRODUCTION',
    itemId: 9201,
    itemCode: 'FG-SYN-01',
    itemName: '합성 완제품',
    quantity: 15,
    warehouseId: 501,
    warehouseName: '합성 자재창고',
    locationId: 602,
    locationCode: 'RM-A-01',
    statusCode: 'POSTED',
    approvalStatusCode: 'APPROVED',
    lotNo: 'LOT-SYN-0005',
    linkedAt: null,
  },
  {
    ...baseRow,
    stockDirectRegistrationId: 6,
    registrationNo: 'SDR-SYN-0006',
    lotTypeCode: 'MATERIAL',
    itemId: 9101,
    itemCode: 'RM-SYN-01',
    itemName: '합성 원자재',
    quantity: 60,
    warehouseId: 501,
    warehouseName: '합성 자재창고',
    locationId: 602,
    locationCode: 'RM-A-01',
    statusCode: 'POSTED',
    approvalStatusCode: 'APPROVED',
    lotNo: 'LOT-SYN-0006',
    purchaseOrderLineId: 9302,
    erpPurchaseOrderNo: 'EPO-SYN-0002',
    purchaseOrderLineNo: 2,
    linkedAt: '2026-12-01T03:30:00Z',
    erpMessageStatusCode: 'DONE',
  },
];

const poLine = (id: number, extra: Record<string, unknown>) => ({
  purchaseOrderLineId: id,
  purchaseOrderId: 9300,
  purchaseOrderNo: 'PO-SYN-0001',
  erpPurchaseOrderNo: 'EPO-SYN-0001',
  lineNo: 1,
  itemId: 9101,
  itemCode: 'RM-SYN-01',
  itemName: '합성 원자재',
  plantId: PLANT_ID,
  orderedQty: 500,
  receivedQty: 200,
  remainingQty: 300,
  uomId: 7101,
  uomCode: 'EA',
  uomName: '개',
  toleranceOverQty: 0,
  toleranceUnderQty: 0,
  cancelledAt: null,
  ...extra,
});
const purchaseOrderLines = [
  poLine(9301, {}),
  poLine(9303, { purchaseOrderNo: 'PO-SYN-MES', erpPurchaseOrderNo: null, lineNo: 3 }),
  poLine(9304, { lineNo: 4, uomId: 7102, uomCode: 'BAG' }),
  poLine(9305, { lineNo: 5, receivedQty: 450, remainingQty: 50 }),
  poLine(9306, { lineNo: 6, receivedQty: 450, remainingQty: 50, toleranceOverQty: 50 }),
];

const productionOrder = (id: number, extra: Record<string, unknown>) => ({
  productionOrderId: id,
  productionOrderNo: `PRO-SYN-${String(id)}`,
  erpOrderNo: `EWO-SYN-${String(id)}`,
  erpOperationNo: '010',
  plantId: PLANT_ID,
  itemId: 9201,
  orderQty: 120,
  uomId: 7101,
  statusCode: 'RECEIVED',
  plannedStartDate: '2026-12-03',
  ...extra,
});
const productionOrders = [
  productionOrder(9401, {}),
  productionOrder(9402, { statusCode: 'CANCELLED' }),
  productionOrder(9403, { erpOperationNo: undefined }),
  productionOrder(9404, { erpOrderNo: undefined, isMesInternal: true }),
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
    defaultLotStorageUomId: 7101,
    defaultProductionLotSize: 1000,
    defaultPackageUomId: 7102,
    defaultPackageCount: 10,
    erpSpec: null,
    erpItemGroupCode: null,
  },
  {
    itemId: 9102,
    itemCode: 'RM-RAW-09',
    itemName: '기준 없는 원자재',
    itemTypeCode: 'RAW_MATERIAL',
    baseUomId: 7101,
    lotControlled: true,
    serialControlTypeCode: 'NONE',
    inspectionRequired: false,
    fifoPolicyCode: 'FIFO',
    negativeStockAllowed: false,
    isActive: true,
    defaultLotStorageUomId: null as number | null,
    defaultProductionLotSize: null as number | null,
    defaultPackageUomId: null as number | null,
    defaultPackageCount: null as number | null,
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
  itemUpdateResponse?: () => Response;
  createResponse?: () => Response;
  approveResponse?: () => Response;
  linkResponse?: () => Response;
  noLinkCandidates?: boolean;
  batchCreateResponse?: () => Response;
}

export const batchOf = (id: number) => ({
  stockDirectRegistrationBatchId: id,
  batchNo: `SDB-SYN-${String(id)}`,
  plantId: PLANT_ID,
  itemTypeCodes: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL', 'SEMI_FINISHED'],
  statusCode: 'PENDING',
  lineCount: 2,
  reasonCode: 'OPENING_STOCK',
  remarks: '셋업 기초 재고',
  createdByName: '합성 등록자',
  createdAt: '2026-12-14T01:00:00Z',
  approvalRequestId: 902,
  approvalStatusCode: 'PENDING',
  canDecide: true,
  postedAt: null,
});

export const directRegistrationStub = (options: StubOptions = {}): StubFetch => {
  sent = [];
  const rows = options.rows ?? registrationRows;
  const itemRows = items.map((item) => ({ ...item }));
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
        const batchId = query.get('stockDirectRegistrationBatchId');
        if (batchId !== null) {
          return jsonResponse({
            ...page(rows.filter((row) => String(row.stockDirectRegistrationBatchId) === batchId)),
            statusCounts: { PENDING: 0, REJECTED: 0, POSTED: 0 },
          });
        }
        return jsonResponse({
          ...page(rows),
          statusCounts: { PENDING: 1, REJECTED: 1, POSTED: 2 },
        });
      }
      const detail = /^\/inventory\/stock-direct-registrations\/(\d+)$/.exec(path);
      if (detail !== null) {
        const row = rows.find((each) => each.stockDirectRegistrationId === Number(detail[1]));
        const lots =
          row === undefined || row.statusCode !== 'POSTED' || row.lotNo == null
            ? []
            : Array.from({ length: row.lotCount }, (_, index) => ({
                lotId: 9000 + index,
                lotNo: index === 0 ? (row.lotNo ?? '') : `${row.lotNo ?? ''}-${String(index + 1)}`,
              }));
        return jsonResponse(row === undefined ? row : { ...row, lots }, {
          headers: { ETag: '"7"' },
        });
      }
      if (/^\/app\/approval-requests\/\d+$/.test(path)) {
        return jsonResponse(
          {
            approvalRequestId: 802,
            steps: [
              {
                stepNo: 1,
                approverId: 1,
                approverName: '합성 결재자',
                decisionCode: null,
                decisionAt: null,
                decisionComment: null,
                isMine: true,
                isCurrent: true,
              },
            ],
          },
          { headers: { ETag: '"3"' } },
        );
      }
      const batchDetail = /^\/inventory\/stock-direct-registration-batches\/(\d+)$/.exec(path);
      if (batchDetail !== null) {
        return jsonResponse(batchOf(Number(batchDetail[1])));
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
            location(603, 'RM-ZONE', { isLeaf: false }),
            location(604, 'RM-B-01', { locationLevelCode: 'CELL', aliasName: 'K-1-1-01' }),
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
          page(itemRows.filter((item) => types.length === 0 || types.includes(item.itemTypeCode))),
        );
      }
      const itemDetail = /^\/mdm\/items\/(\d+)$/.exec(path);
      if (itemDetail !== null) {
        return jsonResponse(
          {
            item: itemRows.find((item) => item.itemId === Number(itemDetail[1])),
            editability: { codeEditable: false, reason: 'EDITABLE' },
          },
          { headers: { ETag: '"5"' } },
        );
      }
      if (path === '/logistics/purchase-order-lines') {
        return jsonResponse(page(options.noLinkCandidates === true ? [] : purchaseOrderLines));
      }
      if (path === '/planning/production-orders') {
        return jsonResponse(page(options.noLinkCandidates === true ? [] : productionOrders));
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
              routingOperationId: 7700,
              routingId: 7700,
              operationSeq: 5,
              processId: 3,
              operationName: '합성 세척',
              mesManaged: false,
            },
            {
              routingOperationId: 7701,
              routingId: 7700,
              operationSeq: 10,
              processId: 1,
              operationName: '합성 가공',
              mesManaged: true,
            },
            {
              routingOperationId: 7703,
              routingId: 7700,
              operationSeq: 15,
              processId: 3,
              operationName: '합성 마킹',
              mesManaged: false,
            },
            {
              routingOperationId: 7702,
              routingId: 7700,
              operationSeq: 20,
              processId: 2,
              operationName: '합성 조립',
              mesManaged: true,
            },
          ],
        });
      }
    }
    if (
      request.method === 'POST' &&
      path === '/inventory/stock-direct-registration-batches:validate'
    ) {
      const body = (await request.json()) as {
        lines: {
          itemCode: string;
          locationCode?: string;
          packageUomCode?: string;
          packageCount?: number;
        }[];
      };
      return jsonResponse({
        lines: body.lines.map((line, index) => {
          const item = itemRows.find((candidate) => candidate.itemCode === line.itemCode);
          const failed = item === undefined || line.locationCode === undefined;
          return {
            lotCount: failed ? null : (line.packageCount ?? 1),
            index,
            itemId: item?.itemId ?? null,
            itemName: item?.itemName ?? null,
            uomCode: item === undefined ? null : 'EA',
            warehouseName: '합성 자재창고',
            locationId: 602,
            lotTypeCode: item === undefined ? null : 'MATERIAL',
            errors: [
              ...(item === undefined
                ? [
                    {
                      field: 'itemCode',
                      code: 'ITEM_NOT_FOUND',
                      message: `품목 코드 ${line.itemCode}를 찾지 못했습니다`,
                    },
                  ]
                : []),
              ...(line.locationCode === undefined
                ? [{ field: 'locationCode', code: 'REQUIRED', message: '위치를 넣으세요.' }]
                : []),
            ],
          };
        }),
      });
    }
    const itemUpdate = /^\/mdm\/items\/(\d+)$/.exec(path);
    if (request.method === 'PUT' && itemUpdate !== null) {
      if (options.itemUpdateResponse !== undefined) return options.itemUpdateResponse();
      const item = itemRows.find((each) => each.itemId === Number(itemUpdate[1]));
      if (item === undefined) return jsonResponse({}, { status: 404 });
      Object.assign(item, (await request.clone().json()) as Record<string, unknown>);
      return jsonResponse({ item, editability: { codeEditable: false, reason: 'EDITABLE' } });
    }
    if (request.method === 'POST' && path === '/inventory/stock-direct-registration-batches') {
      return options.batchCreateResponse?.() ?? jsonResponse(batchOf(4401), { status: 201 });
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
    const link =
      /^\/inventory\/stock-direct-registrations\/(\d+):link-(purchase|production)-order$/.exec(
        path,
      );
    if (request.method === 'POST' && link !== null) {
      const row = rows.find((each) => each.stockDirectRegistrationId === Number(link[1]));
      return (
        options.linkResponse?.() ??
        jsonResponse(
          { ...row, linkedAt: '2026-12-02T09:00:00Z', erpMessageStatusCode: 'PENDING' },
          { headers: { ETag: '"8"' } },
        )
      );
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
