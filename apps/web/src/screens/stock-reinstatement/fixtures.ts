import { createStubFetch, jsonResponse, type StubFetch } from '../../test/api-harness';

let sent: Request[] = [];
export const requestsSent = (): Request[] => sent;

const page = (items: unknown[]): Record<string, unknown> => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

export const decisionFixture = {
  dispositionDecisionId: 3101,
  nonconformanceId: 4101,
  nonconformanceNo: 'NC-SYNTH-4101',
  dispositionTypeCode: 'NORMAL',
  decisionQty: 200,
  uomId: 7101,
  reason: '재검사 결과 정상 판정',
  decidedBy: 5101,
  decidedByName: '합성 판정자',
  decidedAt: '2026-09-04T14:10:00+09:00',
  lotId: 6101,
  lotNo: 'LOT-SYNTH-6101',
  itemId: 8101,
  itemCode: 'FG-SYNTH-01',
  itemName: '합성 완제품',
  followUpStatusCode: 'NOT_STARTED',
  followUpQty: 0,
};

const warehouses = [
  {
    warehouseId: 101,
    plantId: 1,
    businessUnitId: 1,
    warehouseCode: 'WH-DEFECT',
    warehouseName: '합성 불량창고',
    warehouseTypeCode: 'PRODUCT',
    isExternal: false,
    isDefect: true,
    isActive: true,
  },
  {
    warehouseId: 202,
    plantId: 1,
    businessUnitId: 1,
    warehouseCode: 'WH-FG',
    warehouseName: '합성 완제품창고',
    warehouseTypeCode: 'PRODUCT',
    isExternal: false,
    isDefect: false,
    isActive: true,
  },
];

const location = (
  locationId: number,
  locationCode: string,
  locationName: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  locationId,
  warehouseId: 202,
  locationCode,
  locationName,
  isActive: true,
  locationLevelCode: 'CELL',
  isLeaf: true,
  systemRoleCode: null,
  ...extra,
});

/** 재고를 둘 수 없는 위치 — 적치 대기와 켜진 하위가 있는 랙. 어느 경우든 고를 거리에서 빠진다. */
export const unstockableLocations = [
  location(301, 'FG-STAGING', '적치 대기', {
    locationLevelCode: 'ZONE',
    systemRoleCode: 'PUTAWAY_STAGING',
  }),
  location(302, 'FG-A', '합성 완제품 랙', { locationLevelCode: 'RACK', isLeaf: false }),
];

/** 재고를 둘 수 있는 위치 둘 — 기본은 위치를 고르게 하는 창고. */
export const stockableLocations = [
  location(303, 'FG-A-01', '합성 완제품 셀'),
  location(304, 'FG-A-02', '합성 완제품 둘째 셀'),
];

const pathOf = (request: Request): string => new URL(request.url).pathname;

export interface ReinstatementStubOptions {
  emptyOptionalReasons?: boolean;
  postResponse?: () => Response;
  /** 대상 창고(202)의 위치 목록. 기본은 고를 수 있는 둘과 고를 수 없는 둘. */
  locations?: readonly Record<string, unknown>[];
  /** 처분 유형 — 기본 정상. 특채(#207)도 이 화면에 온다. */
  dispositionTypeCode?: string;
  /** LOT 종류 — 기본 제품. 처분 유형과 따로 움직인다(제품 + 특채 · 자재 + 정상). */
  lotTypeCode?: string;
  /** 품목유형 — 기본 제품(FINISHED). 재등록 대상 창고 유형을 정한다(omf-all-around#375). */
  itemTypeCode?: string;
  /** 열린 보류가 없는 LOT — 「해제할 보류」 칸 안내를 본다. */
  noOpenHolds?: boolean;
  /** LOT 재고가 있는 창고 — 기본 불량창고(101). 202 는 불량창고가 아닌 제품창고(omf-all-around#397). */
  lotWarehouseId?: number;
}

export const reinstatementStub = (options: ReinstatementStubOptions = {}): StubFetch => {
  sent = [];
  const decision = {
    ...decisionFixture,
    dispositionTypeCode: options.dispositionTypeCode ?? 'NORMAL',
  };
  const lotTypeCode = options.lotTypeCode ?? 'PRODUCT';
  const inner = createStubFetch([
    {
      match: (request) =>
        request.method === 'GET' && pathOf(request) === '/quality/disposition-decisions',
      respond: () => jsonResponse(page([decision])),
    },
    {
      match: (request) =>
        request.method === 'GET' && /^\/quality\/disposition-decisions\/\d+$/.test(pathOf(request)),
      respond: () => jsonResponse(decision),
    },
    {
      match: (request) =>
        request.method === 'GET' && /^\/quality\/nonconformances\/\d+$/.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          nonconformanceId: 4101,
          nonconformanceNo: 'NC-SYNTH-4101',
          itemId: 8101,
          sourceCode: 'RETURN',
          severityCode: 'MAJOR',
          description: '반품 외관 이상',
          statusCode: 'DECIDED',
          openedAt: '2026-09-02T09:00:00+09:00',
          affectedQtyTotal: 200,
          uomId: 7101,
          dispositionProgressCode: 'COMPLETED',
          lots: [],
        }),
    },
    {
      match: (request) => request.method === 'GET' && /^\/trace\/lots\/\d+$/.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          lot: {
            lotId: 6101,
            lotNo: 'LOT-SYNTH-6101',
            itemId: 8101,
            lotTypeCode,
            plantId: 1,
            initialQty: 200,
            uomId: 7101,
            expiryDate: '2027-02-01',
            sourceTypeCode: 'INBOUND_RECEIPT_LINE',
            sourceId: 9101,
            statusCode: 'DEFECTIVE',
          },
          externalIdentifiers: [],
          holds: [],
        }),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/quality/lot-statuses',
      respond: () =>
        jsonResponse(
          page([
            {
              lotId: 6101,
              lotNo: 'LOT-SYNTH-6101',
              itemId: 8101,
              lotTypeCode,
              lotStatusCode: 'DEFECTIVE',
              versionNo: 7,
              warehouseId: options.lotWarehouseId ?? 101,
              onHandQty: 200,
              heldQty: 200,
              availableQty: 0,
              uomId: 7101,
              openHoldCount: 1,
              fullyHeld: true,
            },
          ]),
        ),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/quality/lot-holds',
      respond: () =>
        jsonResponse(
          page(
            options.noOpenHolds === true
              ? []
              : [
                  {
                    lotHoldId: 71001,
                    lotId: 6101,
                    lotNo: 'LOT-SYNTH-6101',
                    itemId: 8101,
                    holdQty: 200,
                    uomId: 7101,
                    reasonCode: 'CUSTOMER_RETURN',
                    statusCode: 'HELD',
                    heldAt: '2026-09-02T08:30:00+09:00',
                    lotStatusCode: 'DEFECTIVE',
                  },
                ],
          ),
        ),
    },
    {
      match: (request) => request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          item: {
            itemId: 8101,
            itemCode: 'FG-SYNTH-01',
            itemName: '합성 완제품',
            itemTypeCode: options.itemTypeCode ?? 'FINISHED',
            isActive: true,
          },
        }),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/warehouses',
      respond: () => jsonResponse(page(warehouses)),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/locations',
      respond: () =>
        jsonResponse(
          page([...(options.locations ?? [...unstockableLocations, ...stockableLocations])]),
        ),
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/code-values',
      respond: (request) => {
        const group = new URL(request.url).searchParams.get('codeGroupCode');
        if (group === 'LOT_HOLD_REASON') {
          return jsonResponse(
            page([
              {
                code: 'CUSTOMER_RETURN',
                codeName: '고객 반품',
                nameKo: '고객 반품',
                isActive: true,
              },
            ]),
          );
        }
        if (group === 'LOT_HOLD_RELEASE_REASON') {
          return jsonResponse(
            page([
              {
                code: 'RETEST_PASS',
                codeName: '재검사 합격',
                nameKo: '재검사 합격',
                isActive: true,
              },
            ]),
          );
        }
        return jsonResponse(
          page(
            options.emptyOptionalReasons === true
              ? []
              : [
                  {
                    code: 'RETURN_ACCEPTED',
                    codeName: '반품 재수용',
                    nameKo: '반품 재수용',
                    isActive: true,
                  },
                ],
          ),
        );
      },
    },
    {
      match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/uoms',
      respond: () =>
        jsonResponse(
          page([{ uomId: 7101, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }]),
        ),
    },
    {
      match: (request) =>
        request.method === 'POST' && pathOf(request) === '/logistics/stock-reinstatements',
      respond: () =>
        options.postResponse?.() ??
        jsonResponse(
          {
            stockTransferId: 8801,
            stockTransferNo: 'ST-SYNTH-8801',
            lotId: 6101,
            lotStatusCode: 'NORMAL',
            releasedLotHoldId: 71001,
            reinstatedQty: 200,
            uomId: 7101,
            toWarehouseId: 202,
            occurredAt: '2026-09-05T10:00:00+09:00',
            remainingHeldQty: 0,
          },
          { status: 201 },
        ),
    },
  ]);

  return async (request: Request): Promise<Response> => {
    sent.push(request.clone());
    return inner(request);
  };
};
