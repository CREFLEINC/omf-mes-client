
import { spawn } from 'node:child_process';

const PORT = Number(process.env.MOCK_PORT ?? 4055);
const BASE = `http://127.0.0.1:${String(PORT)}`;

const today = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const ENTRIES = [
  ['M-CO-01 사번 확인', '/mdm/workers?q=100027', 1],
  ['M-01-01 발주 목록', '/logistics/purchase-orders?statusCode=OPEN', 1],
  ['M-01-01 대체 LOT 사유', '/mdm/code-values?codeGroupCode=SUBSTITUTE_LOT_REASON', 1],
  ['M-01-01 예외입하 유형', '/mdm/code-values?codeGroupCode=INBOUND_RECEIPT_EXCEPTION_TYPE', 1],
  [
    'M-01-04 LOT 정확 일치',
    `/trace/lots?lotNo=${encodeURIComponent('ABC-123|500|260731|SUP-001|0007')}`,
    1,
  ],
  ['M-01-04 잔액', '/inventory/balances?lotId=8001', 1],
  ['M-01-04 보류', '/trace/lots/8003/holds', 1],
  ['M-01-05 내 적치 지시', '/logistics/putaway-tasks?assignedWorkerId=1001', 1],
  ['M-01-05 창고 위치', '/mdm/locations?warehouseId=1001', 2],
  ['M-01-06 입하 목록', '/logistics/inbound-receipts', 1],
  [
    'M-01-08 내 피킹 지시',
    '/logistics/picking-orders?assignedWorkerId=1001&statusCode=REGISTERED',
    1,
  ],
  ['M-01-08 출고 유형', '/mdm/code-values?codeGroupCode=ISSUE_TYPE', 1],
  ['M-01-06 입하 라인', '/logistics/inbound-receipts/9001/lines', 1],
  ['M-01-06 오류 유형', '/mdm/code-values?codeGroupCode=INBOUND_VARIANCE_TYPE', 1],
  ['M-01-06 오류 사유', '/mdm/code-values?codeGroupCode=INBOUND_VARIANCE_REASON', 1],
  ['M-01-07 임시 사유', '/mdm/code-values?codeGroupCode=PUTAWAY_TASK_TEMPORARY_REASON', 1],
  ['M-01-09 차이 사유', '/mdm/code-values?codeGroupCode=VARIANCE_REASON', 1],
  ['M-02-01 생산LOT', '/trace/lots?lotNo=PLOT-2026-0031', 1],
  ['P-02-04 현재 생산LOT', '/trace/lots?workOrderId=11002&currentOnly=true&withProgress=true', 1],
  [
    'P-02-04 마감 생산LOT',
    '/trace/lots?workOrderId=11001&lotTypeCode=PRODUCTION&completed=true',
    2,
  ],
  [
    'P-02-04 생산 LOT 라벨 발행 현황',
    '/app/document-issues/summary?targetTypeCode=LOT&targetIds=8101,8102&documentTypeCode=PRODUCTION_LOT_LABEL',
    2,
  ],
  ['M-02-01 다음 공정', '/production/work-orders?successorOfWorkOrderId=11001', 2],
  ['M-02-02 불량 기록', '/quality/defect-records?lotId=8102', 2],
  ['M-02-02 불량 코드', '/quality/defect-codes', 2],
  ['M-04-04 위치 보관 품목', '/mdm/locations/3004/items', 1],
  [
    'M-04-01 오늘 출하',
    `/logistics/shipment-requests?shipDateFrom=${today()}&shipDateTo=${today()}`,
    1,
  ],
  ['M-04-01 제품 재고', '/inventory/balances?itemId=2003&includeZero=true', 2],
  ['W-02-05 마감 상태', '/mdm/code-values?codeGroupCode=WORK_ORDER_STATUS', 4],
  ['W-03-02 해제 사유', '/mdm/code-values?codeGroupCode=LOT_HOLD_RELEASE_REASON', 4],
  ['W-04-06 원 출하', '/logistics/shipments?customerId=4002', 2],
  ['W-04-06 불량창고 위치', '/mdm/locations?warehouseId=1003', 2],
  ['W-04-06 반품 사유', '/mdm/code-values?codeGroupCode=GOODS_RECEIPT_REASON', 1],
  ['W-04-07 판정 대기 대상', '/quality/disposition-candidates?warehouseId=1003', 2],
  ['W-04-07 불량창고', '/mdm/warehouses?isDefect=true', 1],
  ['W-04-07 심각도', '/mdm/code-values?codeGroupCode=NONCONFORMANCE_SEVERITY', 1],
  ['W-03-10 상태', '/mdm/code-values?codeGroupCode=NONCONFORMANCE_STATUS', 3],
  ['M-05-01 설비', '/mdm/equipments?statusCode=IN_SERVICE', 2],
  ['W-06-07 창고', '/mdm/warehouses?includeInactive=true', 3],
  ['W-06-07 공장', '/mdm/plants?includeInactive=true', 1],
  ['W-06-07 사업부', '/mdm/business-units?includeInactive=true', 1],
  ['W-06-07 창고 유형', '/mdm/code-values?codeGroupCode=WAREHOUSE_TYPE', 3],
  ['W-06-07 위치 단계', '/mdm/code-values?codeGroupCode=LOCATION_LEVEL', 4],
  ['W-06-07 보관 조건', '/mdm/code-values?codeGroupCode=STORAGE_CONDITION', 3],
  ['W-06-07 재발행 사유', '/mdm/code-values?codeGroupCode=REISSUE_REASON', 5],
  ['W-CO-02 권한 후보', '/app/permissions', 116],
  ['W-CO-02 역할 목록', '/app/roles', 4],
  ['W-CO-02 역할 부여분', '/app/roles/4/permissions', 15],
];

const DETAILS = [
  [
    'M-01-01 발주 상세 라인',
    '/logistics/purchase-orders/9101',
    (body) =>
      body.purchaseOrder.purchaseOrderId === 9101 &&
      body.lines.length >= 1 &&
      body.lines.every(
        (line) =>
          typeof line.orderedQty === 'number' &&
          typeof line.receivedQty === 'number' &&
          typeof line.toleranceOverQty === 'number' &&
          typeof line.toleranceUnderQty === 'number',
      ),
  ],
  [
    'M-05-01 점검 항목',
    '/mdm/equipments/5001/inspection-items',
    (body) =>
      body.resolvedFromLevelCode === 'EQUIPMENT' &&
      body.assigned.length >= 3 &&
      body.effective.length >= 3,
  ],
  [
    'P-02-04 현재 생산LOT 형태',
    '/trace/lots?workOrderId=11002&currentOnly=true&withProgress=true',
    (body) =>
      body.items.length === 1 &&
      body.items[0].workOrderSequenceNo === 1 &&
      body.items[0].workOrderLotCount === 1 &&
      typeof body.items[0].progress === 'object',
  ],
  [
    'M-01-04 품목 계약 필드',
    '/mdm/items/2002',
    (body) =>
      typeof body.item.itemName === 'string' &&
      typeof body.item.lotControlled === 'boolean' &&
      typeof body.item.serialControlTypeCode === 'string' &&
      typeof body.item.inspectionRequired === 'boolean' &&
      typeof body.item.negativeStockAllowed === 'boolean',
  ],
  [
    'M-01-02 사전부착 빈 LOT 라인',
    '/logistics/inbound-receipts/9002/lines?supplierLotMissing=false',
    (body) => body.items.filter((row) => row.lotId === null).length >= 2,
  ],
  [
    'M-01-02 다른 입하 건에도',
    '/logistics/inbound-receipts/9001/lines?supplierLotMissing=false',
    (body) => body.items.filter((row) => row.lotId === null).length >= 2,
  ],
  [
    'M-01-05 남는 적치 지시',
    '/logistics/putaway-tasks?assignedWorkerId=1001',
    (body) => body.items.length >= 3,
  ],
  [
    'M-01-08 남는 피킹 지시',
    '/logistics/picking-orders?assignedWorkerId=1001&statusCode=REGISTERED',
    (body) => body.items.length >= 2,
  ],
  [
    'M-01-09 남는 출고 전표',
    '/logistics/goods-issues?statusCode=POSTED',
    (body) => body.items.length >= 2,
  ],
  [
    'M-01-11 남는 실사',
    '/inventory/counts?statusCode=IN_PROGRESS',
    (body) => body.items.length >= 2,
  ],
  [
    'M-04-01 남는 출하 줄',
    `/logistics/shipment-requests?shipDateFrom=${today()}&shipDateTo=${today()}`,
    (body) => body.items.some((row) => (row.lines ?? []).length >= 2),
  ],
  [
    'M-01-12 재생재 품목',
    '/mdm/items?q=RM-1001&size=50',
    (body) => body.items.some((row) => row.mesCategoryCode === 'RECYCLED'),
  ],
  [
    'M-01-04 잔액 표시값',
    '/inventory/balances?groupBy=LOCATION&lotId=8001',
    (body) =>
      body.items.length >= 2 &&
      body.items.every(
        (row) =>
          typeof row.warehouseName === 'string' &&
          typeof row.locationCode === 'string' &&
          typeof row.locationName === 'string' &&
          typeof row.itemCode === 'string',
      ),
  ],
  [
    'M-01-08 라인 표시값',
    '/logistics/picking-orders/16001',
    (body) =>
      body.lines.length >= 3 &&
      body.lines.every(
        (line) => typeof line.itemCode === 'string' && typeof line.lotNo === 'string',
      ) &&
      body.lines.some((line) => line.held === true),
  ],
  [
    'W-06-07 창고 상세 필수 칸',
    '/mdm/warehouses/1001',
    (body) =>
      typeof body.warehouse.businessUnitId === 'number' &&
      typeof body.warehouse.warehouseTypeCode === 'string' &&
      typeof body.warehouse.isExternal === 'boolean' &&
      typeof body.warehouse.isDefect === 'boolean',
  ],
  [
    'W-06-07 Location 상세 필수 칸',
    '/mdm/locations/3001',
    (body) =>
      body.location.locationLevelCode === 'ZONE' &&
      body.location.isLeaf === true &&
      body.location.systemRoleCode === null &&
      body.location.aliasName === null &&
      body.location.hasItemRestriction === true &&
      !('capacityQty' in body.location) &&
      !('locationTypeCode' in body.location),
  ],
  [
    'W-06-07 창고 전체 위치',
    '/mdm/locations?warehouseId=1004',
    (body) =>
      body.items.length === 1 &&
      body.items[0].systemRoleCode === 'WAREHOUSE_WHOLE' &&
      body.items[0].locationLevelCode === 'ZONE',
  ],
  [
    'M-01-05 둬도 되는 위치',
    '/logistics/putaway-tasks?assignedWorkerId=1001',
    (body) =>
      body.items.every(
        (row) =>
          Array.isArray(row.allowedLocations) &&
          !('recommendedLocationId' in row) &&
          !('appliedPutawayRuleId' in row) &&
          !('warehouseManagementLevelCode' in row),
      ) &&
      body.items.some((row) => row.allowedLocations.length === 0) &&
      body.items.some(
        (row) => row.allowedLocations.length === 1 && row.allowedLocations[0].locationId === 3001,
      ) &&
      body.items.some(
        (row) => row.allowedLocations.length === 1 && row.allowedLocations[0].locationId === 3007,
      ),
  ],
  [
    'W-CO-08 배치도 조회(도면·점 있음)',
    '/mdm/warehouses/1001/layout',
    (body) =>
      body.warehouseId === 1001 &&
      body.drawingAttachmentId === 9701 &&
      body.markers.length === 2 &&
      body.markers.every(
        (marker) => marker.x >= 0 && marker.x <= 1 && marker.y >= 0 && marker.y <= 1,
      ),
  ],
  [
    'W-CO-08 빈 배치도 조회',
    '/mdm/warehouses/1002/layout',
    (body) =>
      body.warehouseId === 1002 &&
      body.drawingAttachmentId === undefined &&
      Array.isArray(body.markers) &&
      body.markers.length === 0,
  ],
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const reachable = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const probe = await fetch(`${BASE}/mdm/uoms`);

      if (probe.ok) {
        return true;
      }
    } catch {
    }

    await wait(500);
  }

  return false;
};

const server = spawn(process.execPath, ['tools/mock/seeded.mjs'], {
  env: { ...process.env, MOCK_PORT: String(PORT) },
  stdio: ['ignore', 'ignore', 'inherit'],
});

let failed = 0;

const finish = () => {
  server.kill();
  process.exit(failed === 0 ? 0 : 1);
};

if (!(await reachable())) {
  console.error('목 서버가 뜨지 않았습니다.');
  finish();
}

for (const [name, path, least] of ENTRIES) {
  const response = await fetch(`${BASE}${path}`);
  const body = await response.json();
  const count = Array.isArray(body.items) ? body.items.length : -1;
  const ok = response.ok && count >= least;

  if (!ok) {
    failed += 1;
  }

  console.log(`${ok ? '✔' : '✘'} ${name.padEnd(24)} ${String(count)}건 (최소 ${String(least)})`);
}

for (const [name, path, check] of DETAILS) {
  const response = await fetch(`${BASE}${path}`);
  const ok = response.ok && check(await response.json());

  if (!ok) {
    failed += 1;
  }

  console.log(`${ok ? '✔' : '✘'} ${name}`);
}

{
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-w-06-07-create',
  };
  const warehouseCreateBody = {
    plantId: 101,
    businessUnitId: 201,
    warehouseCode: 'SMOKE-WH',
    warehouseName: '목업 검증 창고',
    warehouseTypeCode: 'GENERAL',
    isExternal: false,
    isDefect: false,
  };
  const warehouseCreate = await fetch(`${BASE}/mdm/warehouses`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(warehouseCreateBody),
  });
  const warehouse = await warehouseCreate.json();
  const warehouseCreateRetry = await fetch(`${BASE}/mdm/warehouses`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(warehouseCreateBody),
  });
  const warehouseRetry = await warehouseCreateRetry.json();
  const warehouseDetail = await fetch(`${BASE}/mdm/warehouses/${String(warehouse.warehouseId)}`);
  const warehouseEtag = warehouseDetail.headers.get('etag');
  const warehouseUpdate = await fetch(`${BASE}/mdm/warehouses/${String(warehouse.warehouseId)}`, {
    method: 'PUT',
    headers: { ...jsonHeaders, 'If-Match': warehouseEtag ?? '' },
    body: JSON.stringify({
      businessUnitId: 201,
      warehouseCode: 'SMOKE-WH',
      warehouseName: '검색 가능한 목업 창고',
      warehouseTypeCode: 'GENERAL',
      isExternal: false,
      isDefect: false,
    }),
  });
  const warehouseSearch = await fetch(
    `${BASE}/mdm/warehouses?q=${encodeURIComponent('검색 가능한')}&warehouseTypeCode=GENERAL`,
  );
  const warehouseSearchBody = await warehouseSearch.json();

  const locationCreateHeaders = {
    ...jsonHeaders,
    'Idempotency-Key': 'seed-smoke-w-06-07-location-create',
  };
  const locationCreateBody = {
    warehouseId: warehouse.warehouseId,
    parentLocationId: null,
    locationName: '목업 검증 위치',
  };
  const locationCreate = await fetch(`${BASE}/mdm/locations`, {
    method: 'POST',
    headers: locationCreateHeaders,
    body: JSON.stringify(locationCreateBody),
  });
  const location = await locationCreate.json();
  const locationCreateRetry = await fetch(`${BASE}/mdm/locations`, {
    method: 'POST',
    headers: locationCreateHeaders,
    body: JSON.stringify(locationCreateBody),
  });
  const locationRetry = await locationCreateRetry.json();
  const locationDetail = await fetch(`${BASE}/mdm/locations/${String(location.locationId)}`);
  const locationEtag = locationDetail.headers.get('etag');
  const locationUpdateHeaders = {
    ...jsonHeaders,
    'Idempotency-Key': 'seed-smoke-w-06-07-location-update',
    'If-Match': locationEtag ?? '',
  };
  const locationUpdateBody = {
    locationName: '명칭 검색 목업 위치',
    aliasName: '목업 별칭',
  };
  const locationUpdate = await fetch(`${BASE}/mdm/locations/${String(location.locationId)}`, {
    method: 'PUT',
    headers: locationUpdateHeaders,
    body: JSON.stringify(locationUpdateBody),
  });
  const locationUpdateRetry = await fetch(`${BASE}/mdm/locations/${String(location.locationId)}`, {
    method: 'PUT',
    headers: locationUpdateHeaders,
    body: JSON.stringify(locationUpdateBody),
  });
  const staleLocationUpdate = await fetch(`${BASE}/mdm/locations/${String(location.locationId)}`, {
    method: 'PUT',
    headers: {
      ...locationUpdateHeaders,
      'Idempotency-Key': 'seed-smoke-w-06-07-location-stale',
    },
    body: JSON.stringify(locationUpdateBody),
  });
  const locationSearch = await fetch(
    `${BASE}/mdm/locations?warehouseId=${String(warehouse.warehouseId)}&q=${encodeURIComponent('명칭 검색')}`,
  );
  const locationSearchBody = await locationSearch.json();

  const issueHeaders = {
    ...jsonHeaders,
    'Idempotency-Key': 'seed-smoke-w-06-07-label',
  };
  const issueCreateBody = {
    documentTypeCode: 'LOCATION_LABEL',
    targets: [{ targetTypeCode: 'LOCATION', targetId: location.locationId }],
  };
  const issueResponse = await fetch(`${BASE}/app/document-issues`, {
    method: 'POST',
    headers: issueHeaders,
    body: JSON.stringify(issueCreateBody),
  });
  const issueBody = await issueResponse.json();
  const issue = issueBody.items?.[0];
  const issueRetryResponse = await fetch(`${BASE}/app/document-issues`, {
    method: 'POST',
    headers: issueHeaders,
    body: JSON.stringify(issueCreateBody),
  });
  const issueRetryBody = await issueRetryResponse.json();
  const issueRetry = issueRetryBody.items?.[0];
  const rendition = await fetch(
    `${BASE}/app/document-issues/${String(issue?.documentIssueLogId)}/rendition?format=tspl`,
  );
  const renditionText = await rendition.text();

  const locationDeactivate = await fetch(
    `${BASE}/mdm/locations/${String(location.locationId)}:deactivate`,
    {
      method: 'POST',
      headers: {
        'Idempotency-Key': 'seed-smoke-w-06-07-location-deactivate',
        'If-Match': locationUpdate.headers.get('etag') ?? '',
      },
    },
  );
  const activeLocations = await fetch(
    `${BASE}/mdm/locations?warehouseId=${String(warehouse.warehouseId)}`,
  );
  const allLocations = await fetch(
    `${BASE}/mdm/locations?warehouseId=${String(warehouse.warehouseId)}&includeInactive=true`,
  );
  const activeLocationBody = await activeLocations.json();
  const allLocationBody = await allLocations.json();

  const ok =
    warehouseCreate.status === 201 &&
    warehouseCreateRetry.status === 201 &&
    warehouseRetry.warehouseId === warehouse.warehouseId &&
    warehouseEtag !== null &&
    warehouseUpdate.ok &&
    warehouseSearchBody.items.some((row) => row.warehouseId === warehouse.warehouseId) &&
    locationCreate.status === 201 &&
    location.locationCode === 'Z01' &&
    location.locationLevelCode === 'ZONE' &&
    location.systemRoleCode === null &&
    locationCreateRetry.status === 201 &&
    locationRetry.locationId === location.locationId &&
    locationEtag !== null &&
    locationUpdate.ok &&
    locationUpdateRetry.ok &&
    locationUpdateRetry.headers.get('etag') === locationUpdate.headers.get('etag') &&
    staleLocationUpdate.status === 409 &&
    locationSearchBody.items.some((row) => row.locationId === location.locationId) &&
    issue?.target?.targetTypeCode === 'LOCATION' &&
    issue?.target?.targetId === location.locationId &&
    typeof issue?.issuedBy === 'number' &&
    typeof issue?.issuedByName === 'string' &&
    issueRetry?.documentIssueLogId === issue?.documentIssueLogId &&
    issueRetry?.issueSeq === issue?.issueSeq &&
    rendition.ok &&
    renditionText.includes(location.locationCode) &&
    !renditionText.includes('LOT NO.') &&
    locationDeactivate.ok &&
    !activeLocationBody.items.some((row) => row.locationId === location.locationId) &&
    allLocationBody.items.some(
      (row) => row.locationId === location.locationId && row.isActive === false,
    );

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} W-06-07 상태·검색·ETag·라벨 흐름`);
}

{
  const put = (locationId, itemIds, key) =>
    fetch(`${BASE}/mdm/locations/${String(locationId)}/items`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ itemIds }),
    });
  const set = await put(3009, [2003, 2003], 'seed-smoke-location-items-set');
  const setBody = await set.json();
  const read = await (await fetch(`${BASE}/mdm/locations/3009/items`)).json();
  const restricted = await (await fetch(`${BASE}/mdm/locations/3009`)).json();
  const cleared = await put(3009, [], 'seed-smoke-location-items-clear');
  const clearedBody = await cleared.json();
  const unknown = await put(3009, [999999], 'seed-smoke-location-items-unknown');
  const system = await put(3007, [2002], 'seed-smoke-location-items-system');
  const ok =
    set.ok &&
    setBody.items.length === 1 &&
    setBody.items[0].itemCode === 'FG-1001' &&
    read.items.length === 1 &&
    restricted.location.hasItemRestriction === true &&
    cleared.ok &&
    clearedBody.items.length === 0 &&
    unknown.status === 400 &&
    system.status === 400;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} W-06-07 위치 보관 품목 바꾸기·풀기`);
}

{
  const response = await fetch(`${BASE}/logistics/putaway-tasks/9401:complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actualLocationId: 3002,
      businessDate: today(),
      occurredAt: new Date().toISOString(),
    }),
  });
  const body = await response.json();
  const ok = response.status === 400 && body.errors?.[0]?.field === 'actualLocationId';

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-01-05 둬도 되는 위치 밖 적치는 막힌다`);
}

{
  const response = await fetch(`${BASE}/trace/lots?currentOnly=true`);
  const body = await response.json();
  const ok = response.status === 400 && body.code === 'WORK_ORDER_REQUIRED';

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} P-02-04 현재 LOT 작업지시 필수`);
}

{
  const occurredAt = new Date().toISOString();
  const line = (receivedQty, purchaseOrderLineId) => ({
    purchaseOrderLineId,
    itemId: 2001,
    receivedQty,
    uomId: 1001,
    supplierLotMissing: false,
  });
  const part = (lines) => ({
    supplierId: 4001,
    plantId: 101,
    receiptDatetime: occurredAt,
    lines,
  });
  const response = await fetch(`${BASE}/logistics/inbound-receipts:split`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'seed-smoke-m-01-01-split',
      'X-Worker-No': '100027',
    },
    body: JSON.stringify({
      mode: 'BOTH',
      normal: part([line(1, 9203)]),
      excess: {
        ...part([line(1, null)]),
        exceptionTypeCode: 'OVER_DELIVERY',
        exceptionReason: '목 서버 분리 등록 검증',
      },
      businessDate: today(),
      occurredAt,
    }),
  });
  const body = await response.json();
  const ok = response.status === 201 && body.created.length === 2;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-01-01 초과 입하 단일 분리 등록`);
}

{
  const beforeResponse = await fetch(`${BASE}/logistics/inbound-receipts`);
  const before = await beforeResponse.json();
  const occurredAt = new Date().toISOString();
  const response = await fetch(`${BASE}/logistics/inbound-receipts:split`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'BOTH',
      normal: {
        supplierId: 4001,
        plantId: 101,
        receiptDatetime: occurredAt,
        lines: [{ itemId: 2001, receivedQty: 1, uomId: 1001, supplierLotMissing: false }],
      },
      excess: {
        supplierId: 4001,
        plantId: 101,
        receiptDatetime: occurredAt,
        lines: [{ itemId: 2001, receivedQty: 1, uomId: 1001, supplierLotMissing: false }],
      },
      businessDate: today(),
      occurredAt,
    }),
  });
  const afterResponse = await fetch(`${BASE}/logistics/inbound-receipts`);
  const after = await afterResponse.json();
  const ok = response.status === 400 && before.page.totalElements === after.page.totalElements;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-01-01 분리 실패 전건 롤백`);
}

{
  const occurredAt = new Date().toISOString();
  const response = await fetch(`${BASE}/logistics/putaway-tasks/9405:complete-temporary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actualLocationId: 3003,
      reasonCode: 'NO_SPACE',
      businessDate: today(),
      occurredAt,
    }),
  });
  const saved = await response.json();
  const listed = await fetch(`${BASE}/logistics/putaway-tasks?temporaryOnly=true`);
  const body = await listed.json();
  const found = body.items.find((row) => row.putawayTaskId === 9405);
  const ok =
    saved.statusCode === 'COMPLETED_TEMPORARY' &&
    saved.reasonCode === 'NO_SPACE' &&
    found !== undefined;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-01-07 임시 적치를 정위치 이동 쪽이 되찾는다`);
}

{
  const response = await fetch(`${BASE}/logistics/putaway-tasks/9401`);
  const task = await response.json();
  const ok = task.putawayTaskId === 9401 && task.actualLocationId === null;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-01-07 지시 상세가 시드를 내린다`);
}

{
  const startedAt = new Date().toISOString();
  const response = await fetch(`${BASE}/production/repair-executions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'seed-smoke-repair',
      'X-Worker-No': '100027',
    },
    body: JSON.stringify({ defectRecordId: 14001, startedAt, repairQty: 5, uomId: 1001 }),
  });
  const created = await response.json();
  const listed = await fetch(`${BASE}/production/repair-executions?open=true&lotId=8102`);
  const body = await listed.json();
  const found = body.items.find((row) => row.repairExecutionId === created.repairExecutionId);

  const closing = await fetch(
    `${BASE}/production/repair-executions/${String(created.repairExecutionId)}:return`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'seed-smoke-repair-return',
        'X-Worker-No': '100027',
      },
      body: JSON.stringify({ returnedAt: startedAt, repairResultCode: 'SUCCEEDED' }),
    },
  );
  const closed = await closing.json();
  const reListed = await fetch(`${BASE}/production/repair-executions?open=true&lotId=8102`);
  const remaining = await reListed.json();
  const ok =
    found !== undefined &&
    closed.returnedAt === startedAt &&
    !remaining.items.some((row) => row.repairExecutionId === created.repairExecutionId);

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-02-02 투입한 건을 LOT 으로 되찾고 반출이 닫는다`);
}

{
  const response = await fetch(`${BASE}/quality/defect-records?lotId=8102`);
  const body = await response.json();
  const codes = await (await fetch(`${BASE}/quality/defect-codes`)).json();
  const named = body.items.every((row) =>
    codes.items.some((code) => code.defectCodeId === row.defectCodeId),
  );
  const ok =
    body.items.length > 0 &&
    body.items.every((row) => !Number.isNaN(Date.parse(String(row.detectedAt)))) &&
    named;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-02-02 불량 기록이 코드와 검출 시각을 들고 온다`);
}

{
  const response = await fetch(`${BASE}/mdm/equipments/5001/inspection-items`);
  const body = await response.json();
  const measured = body.effective.find((row) => row.judgmentMethodCode === 'MEASUREMENT');
  const uoms = await (await fetch(`${BASE}/mdm/uoms?includeInactive=true`)).json();
  const named = uoms.items.some((row) => row.uomId === measured?.uomId);
  const ok =
    body.effective.length > 0 &&
    body.effective.every(
      (row) => typeof row.itemName === 'string' && typeof row.sequenceNo === 'number',
    ) &&
    named;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-05-01 점검 항목이 이름과 순번과 단위를 들고 온다`);
}

{
  const daily = await (
    await fetch(`${BASE}/maintenance/inspections?equipmentId=5001&inspectionTypeCode=DAILY`)
  ).json();
  const monthly = await (
    await fetch(`${BASE}/maintenance/inspections?equipmentId=5001&inspectionTypeCode=MONTHLY`)
  ).json();
  const ok = daily.items.length > 0 && monthly.items.length === 0;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} M-05-01 점검 이력이 유형 축을 거른다`);
}

{
  const queue = await (
    await fetch(`${BASE}/quality/inspection-requests?inspectionTypeCode=IQC&pendingOnly=true`)
  ).json();
  const list = await (await fetch(`${BASE}/app/approval-requests?pendingOnly=true`)).json();
  const target = list.items[0];
  const detailResponse = await fetch(
    `${BASE}/app/approval-requests/${String(target?.approvalRequestId ?? 0)}`,
  );
  const etag = detailResponse.headers.get('etag');
  const detail = await detailResponse.json();
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-w-co-09-approve',
    'If-Match': etag ?? '',
  };
  const emptyReject = await fetch(
    `${BASE}/app/approval-requests/${String(target?.approvalRequestId ?? 0)}:reject`,
    {
      method: 'POST',
      headers: { ...headers, 'Idempotency-Key': 'seed-smoke-w-co-09-reject-empty' },
      body: JSON.stringify({ comment: '' }),
    },
  );
  const approve = await fetch(
    `${BASE}/app/approval-requests/${String(target?.approvalRequestId ?? 0)}:approve`,
    { method: 'POST', headers, body: JSON.stringify({ comment: '수량 확인함' }) },
  );
  const approved = await approve.json();
  const ok =
    queue.items.length >= 1 &&
    queue.items.every((row) => row.inspectionTypeCode === 'IQC') &&
    detail.request?.approvalRequestNo === target?.approvalRequestNo &&
    typeof etag === 'string' &&
    detail.steps?.length >= 1 &&
    emptyReject.status === 400 &&
    approve.ok &&
    approved.steps?.[0]?.decisionCode === 'APPROVED';

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} W-04-05 IQC 큐와 W-CO-09 결재가 선다`);
}

{
  const target = 8102;
  const scope = 'documentTypeCode=PRODUCTION_LOT_LABEL&targetTypeCode=LOT';
  const ask = async (query) => (await fetch(`${BASE}/app/document-issues?${query}`)).json();

  const before = await ask(`${scope}&targetId=${String(target)}`);
  const missing = await ask(`${scope}&targetId=999999`);

  await fetch(`${BASE}/app/document-issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'seed-smoke-p-02-04-label' },
    body: JSON.stringify({
      documentTypeCode: 'PRODUCTION_LOT_LABEL',
      targets: [{ targetTypeCode: 'LOT', targetId: target, lotId: target }],
    }),
  });

  const after = await ask(`${scope}&targetId=${String(target)}`);
  const other = await ask(`${scope}&targetId=8103`);
  const byLot = await ask(`${scope}&lotId=${String(target)}`);
  const byOtherLot = await ask(`${scope}&lotId=8103`);

  const ok =
    before.items.length === 0 &&
    missing.items.length === 0 &&
    after.items.length === 1 &&
    after.items[0].targetId === target &&
    after.items[0].issueSeq === 1 &&
    other.items.length === 0 &&
    byLot.items.length === 1 &&
    byOtherLot.items.length === 0;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} P-02-04 라벨 발행 이력이 대상·LOT 축을 거른다`);
}

{
  const detail = await fetch(`${BASE}/trace/lots/8103`);
  const etag = detail.headers.get('etag');
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-p-02-04-complete',
    'X-Worker-No': '100027',
  };
  const body = JSON.stringify({
    businessDate: '2026-09-11',
    occurredAt: '2026-09-11T11:30:00+09:00',
  });
  const complete = await fetch(`${BASE}/trace/lots/8103:complete`, {
    method: 'POST',
    headers: { ...headers, 'If-Match': etag ?? '' },
    body,
  });
  const completed = await complete.json();
  const again = await fetch(`${BASE}/trace/lots/8103:complete`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': 'seed-smoke-p-02-04-complete-again' },
    body,
  });
  const packing = await (await fetch(`${BASE}/trace/lots?workOrderId=11002&completed=true`)).json();
  const ok =
    typeof etag === 'string' &&
    complete.ok &&
    typeof completed.completedAt === 'string' &&
    again.status === 409 &&
    packing.items.some((row) => row.lotId === 8103);

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} P-02-04 생산 LOT 마감이 포장 대상으로 이어진다`);
}

{
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-p-02-13-confirm',
  };
  const saved = await fetch(`${BASE}/quality/inspection-results`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      inspectionRequestId: 16001,
      inspectedQty: 120,
      acceptedQty: 120,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 1001,
      overallJudgmentCode: 'ACCEPTED',
      inspectedAt: '2026-09-11T13:00:00+09:00',
      statusCode: 'CONFIRMED',
      measurements: [
        {
          inspectionItemSpecId: 7102,
          sampleNo: 1,
          numericValue: 12,
          judgmentCode: 'ACCEPTED',
          measuredAt: '2026-09-11T13:00:00+09:00',
        },
      ],
    }),
  });
  const created = await saved.json();
  const resultId = Number(created.inspectionResultId);

  const rounds = await (
    await fetch(`${BASE}/quality/inspection-results?inspectionRequestId=16001`)
  ).json();
  const single = await fetch(`${BASE}/quality/inspection-results/${String(resultId)}`);
  const measurements = await (
    await fetch(`${BASE}/quality/inspection-results/${String(resultId)}/measurements`)
  ).json();
  const unbounded = await fetch(`${BASE}/quality/inspection-results`);
  const request = await (await fetch(`${BASE}/quality/inspection-requests/16001`)).json();

  const ok =
    saved.status === 201 &&
    created.statusCode === 'CONFIRMED' &&
    created.inspectionRound === 1 &&
    rounds.items.some((row) => row.inspectionResultId === resultId) &&
    typeof single.headers.get('etag') === 'string' &&
    measurements.items.some((row) => row.numericValue === 12) &&
    unbounded.status === 400 &&
    request.statusCode === 'REQUESTED';

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} P-02-13 확정한 검사 결과가 목록 · 단건 · 측정치로 되읽힌다`);
}

{
  const save = await fetch(`${BASE}/quality/inspection-results`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'seed-smoke-p-02-13-draft',
    },
    body: JSON.stringify({
      inspectionRequestId: 16001,
      inspectedQty: 1,
      acceptedQty: 0.7,
      rejectedQty: 0.2,
      heldQty: 0.1,
      uomId: 1001,
      inspectedAt: '2026-09-11T14:00:00+09:00',
      statusCode: 'DRAFT',
    }),
  });
  const draft = await save.json();
  const resultId = Number(draft.inspectionResultId);
  const path = `${BASE}/quality/inspection-results/${String(resultId)}`;

  const etag = (await fetch(path)).headers.get('etag') ?? '';
  const confirmHeaders = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-p-02-13-confirm-action',
    'If-Match': etag,
  };
  const body = JSON.stringify({ overallJudgmentCode: 'ACCEPTED' });

  const noToken = await fetch(`${path}:confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': confirmHeaders['Idempotency-Key'],
    },
    body,
  });
  const confirmed = await fetch(`${path}:confirm`, {
    method: 'POST',
    headers: confirmHeaders,
    body,
  });
  const settled = await confirmed.json();
  const replay = await fetch(`${path}:confirm`, { method: 'POST', headers: confirmHeaders, body });

  const swallowed = async (path) => {
    const answer = await fetch(`${BASE}${path}`);

    if (answer.status !== 404) return false;

    const problem = await answer.json().catch(() => ({}));

    return problem.code === 'NOT_FOUND';
  };

  const summarySwallowed = await swallowed('/quality/inspection-results/summary');
  const trendSwallowed = await swallowed('/quality/inspection-results/defect-rate-trend');

  const bad = await fetch(`${BASE}/quality/inspection-results`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'seed-smoke-p-02-13-bad' },
    body: JSON.stringify({
      inspectionRequestId: 16001,
      inspectedQty: 10,
      acceptedQty: 4,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 1001,
      overallJudgmentCode: 'REJECTED',
      remarks: 'orig',
      inspectedAt: '2026-09-11T15:00:00+09:00',
      statusCode: 'DRAFT',
    }),
  });
  const badRound = await bad.json();
  const badPath = `${BASE}/quality/inspection-results/${String(badRound.inspectionResultId)}`;
  const badEtag = (await fetch(badPath)).headers.get('etag') ?? '';
  const badHeaders = {
    'Content-Type': 'application/json',
    'Idempotency-Key': 'seed-smoke-p-02-13-retry',
    'If-Match': badEtag,
  };
  const rejected = await fetch(`${badPath}:confirm`, {
    method: 'POST',
    headers: badHeaders,
    body: JSON.stringify({ overallJudgmentCode: 'ACCEPTED', remarks: 'changed' }),
  });
  const untouched = await (await fetch(badPath)).json();

  const crossed = [];
  for (const round of [0, 1]) {
    const made = await fetch(`${BASE}/quality/inspection-results`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': `seed-smoke-p-02-13-cross-${String(round)}`,
      },
      body: JSON.stringify({
        inspectionRequestId: 16001,
        inspectedQty: 2,
        acceptedQty: 2,
        rejectedQty: 0,
        heldQty: 0,
        uomId: 1001,
        inspectedAt: '2026-09-11T16:00:00+09:00',
        statusCode: 'DRAFT',
      }),
    });
    const one = await made.json();
    const onePath = `${BASE}/quality/inspection-results/${String(one.inspectionResultId)}`;
    const oneEtag = (await fetch(onePath)).headers.get('etag') ?? '';
    const settledOne = await (
      await fetch(`${onePath}:confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'seed-smoke-p-02-13-shared',
          'If-Match': oneEtag,
        },
        body: JSON.stringify({}),
      })
    ).json();

    crossed.push(one.inspectionResultId === settledOne.inspectionResultId);
  }

  const ok =
    crossed.every(Boolean) &&
    save.status === 201 &&
    noToken.status === 400 &&
    confirmed.status === 200 &&
    confirmed.headers.get('etag') !== null &&
    settled.statusCode === 'CONFIRMED' &&
    settled.overallJudgmentCode === 'ACCEPTED' &&
    settled.versionNo === 2 &&
    replay.status === 200 &&
    rejected.status === 400 &&
    untouched.overallJudgmentCode === 'REJECTED' &&
    untouched.remarks === 'orig' &&
    untouched.statusCode === 'DRAFT' &&
    !summarySwallowed &&
    !trendSwallowed;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} P-02-13 확정이 토큰을 요구하고, 이름 경로가 번호에 먹히지 않는다`);
}

{
  const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngBytes = Buffer.concat([PNG_SIGNATURE, Buffer.from('seed-smoke 흉내 PNG')]);

  const initialLayout = await fetch(`${BASE}/mdm/warehouses/1001/layout`);
  const initialLayoutEtag = initialLayout.headers.get('etag');
  const initialLayoutBody = await initialLayout.json();

  const uploadForm = new FormData();
  uploadForm.set('targetTypeCode', 'WAREHOUSE');
  uploadForm.set('targetId', '1001');
  uploadForm.set('file', new Blob([pngBytes], { type: 'image/png' }), 'seed-smoke-drawing.png');
  const upload = await fetch(`${BASE}/app/attachments`, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'seed-smoke-w-co-08-upload' },
    body: uploadForm,
  });
  const uploaded = await upload.json();

  const save = await fetch(`${BASE}/mdm/warehouses/1001/layout`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'seed-smoke-w-co-08-layout-save',
      'If-Match': initialLayoutEtag ?? '',
    },
    body: JSON.stringify({
      drawingAttachmentId: uploaded.attachmentId,
      markers: initialLayoutBody.markers,
    }),
  });
  const saved = await save.json();

  const staleSave = await fetch(`${BASE}/mdm/warehouses/1001/layout`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'seed-smoke-w-co-08-layout-stale',
      'If-Match': initialLayoutEtag ?? '',
    },
    body: JSON.stringify({ drawingAttachmentId: uploaded.attachmentId, markers: [] }),
  });
  const staleSaveBody = await staleSave.json();

  const content = await fetch(`${BASE}/app/attachments/${String(uploaded.attachmentId)}/content`);
  const contentBytes = new Uint8Array(await content.arrayBuffer());

  const gifForm = new FormData();
  gifForm.set('targetTypeCode', 'WAREHOUSE');
  gifForm.set('targetId', '1001');
  gifForm.set('file', new Blob([Buffer.from('GIF89a')], { type: 'image/gif' }), 'x.gif');
  const gifUpload = await fetch(`${BASE}/app/attachments`, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'seed-smoke-w-co-08-upload-gif' },
    body: gifForm,
  });
  const gifUploadBody = await gifUpload.json();

  const bigBytes = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(11 * 1024 * 1024)]);
  const bigForm = new FormData();
  bigForm.set('targetTypeCode', 'WAREHOUSE');
  bigForm.set('targetId', '1001');
  bigForm.set('file', new Blob([bigBytes], { type: 'image/png' }), 'big.png');
  const bigUpload = await fetch(`${BASE}/app/attachments`, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'seed-smoke-w-co-08-upload-big' },
    body: bigForm,
  });

  const ok =
    initialLayoutEtag !== null &&
    initialLayoutBody.warehouseId === 1001 &&
    upload.status === 201 &&
    uploaded.contentType === 'image/png' &&
    save.status === 200 &&
    saved.drawingAttachmentId === uploaded.attachmentId &&
    save.headers.get('etag') !== initialLayoutEtag &&
    staleSave.status === 409 &&
    staleSaveBody.conflictCause === 'user' &&
    content.ok &&
    content.headers.get('content-type') === 'image/png' &&
    contentBytes.length === pngBytes.length &&
    gifUpload.status === 400 &&
    gifUploadBody.errors?.[0]?.field === 'file' &&
    bigUpload.status === 413;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} W-CO-08 배치도 올리기·저장·충돌·받기·GIF 거부·용량 초과 흐름`);
}

{
  const SEED_CODES = [
    'W-02-01',
    'W-02-02',
    'W-02-03',
    'W-02-04',
    'W-02-10',
    'W-05-11',
    'W-05-12',
    'W-06-01',
    'W-06-05',
    'W-06-07',
    'W-CO-01',
    'W-CO-02',
    'W-CO-06',
    'W-CO-08',
    'W-CO-10',
  ];

  const replace = (key, codes) =>
    fetch(`${BASE}/app/roles/4/permissions`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(key === null ? {} : { 'Idempotency-Key': key }),
      },
      body: JSON.stringify({ permissionCodes: codes }),
    });

  const noKey = await replace(null, ['W-CO-02']);
  const unknown = await replace('seed-smoke-w-co-02-unknown', ['W-CO-02', 'W-99-99']);
  const unknownBody = await unknown.json();
  const lastAdmin = await replace('seed-smoke-w-co-02-last-admin', ['W-06-01']);
  const lastAdminBody = await lastAdmin.json();

  const saved = await replace('seed-smoke-w-co-02-save', ['W-CO-02', 'W-01-01', 'W-CO-02']);
  const savedBody = await saved.json();
  const reread = await (await fetch(`${BASE}/app/roles/4/permissions`)).json();
  const session = await (await fetch(`${BASE}/app/sessions/current`)).json();

  const restore = await replace('seed-smoke-w-co-02-restore', SEED_CODES);
  const restored = await restore.json();

  const ok =
    noKey.status === 400 &&
    unknown.status === 400 &&
    unknownBody.errors?.[0]?.field === 'permissionCodes[1]' &&
    lastAdmin.status === 400 &&
    lastAdminBody.errors?.[0]?.code === 'LAST_ADMIN' &&
    saved.status === 200 &&
    savedBody.items.length === 2 &&
    reread.items.map((row) => row.permissionCode).join(',') === 'W-CO-02,W-01-01' &&
    session.permissions.includes('W-01-01') &&
    !session.permissions.includes('W-06-01') &&
    session.permissions.includes('P-02-04') &&
    restore.status === 200 &&
    restored.items.length === SEED_CODES.length;

  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} W-CO-02 권한 치환·키 없음·없는 코드·마지막 관리자 거부 흐름`);
}

console.log(
  failed === 0
    ? `\n화면 ${String(ENTRIES.length + DETAILS.length)}자리 전부 열립니다.`
    : `\n${String(failed)}자리가 비어 화면이 서지 않습니다.`,
);

finish();
