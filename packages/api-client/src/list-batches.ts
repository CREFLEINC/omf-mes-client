import { EVERY_PAGE_LIMIT } from './every-page';
import type { components } from './generated/api';
import type { GoodsIssueListed, WorkOrderListed } from './list-extras';
import { createBatchedRead, type BatchAnswer, type Client } from './read-batch';
import type { InboundLotDetail } from './schemas-005';

type Schemas = components['schemas'];
type Location = Schemas['Location'];

const LIST_SIZE = 200;

interface Paged<Row> {
  data?: { items: Row[]; page: Schemas['PageMeta'] };
  error?: unknown;
  response: Response;
}

const allRows = async <Row>(
  read: (page: number) => Promise<Paged<Row>>,
): Promise<{ rows?: Row[]; error?: unknown; response: Response }> => {
  const rows: Row[] = [];
  let page = 1;

  for (;;) {
    const { data, error, response } = await read(page);
    if (data === undefined) return { error, response };
    rows.push(...data.items);

    const isLast = data.items.length === 0 || rows.length >= data.page.total;
    if (isLast || page >= EVERY_PAGE_LIMIT) return { rows, response };
    page += 1;
  }
};

const byKey = <Key, Row, Value>(
  { rows, error, response }: { rows?: readonly Row[]; error?: unknown; response: Response },
  keyOf: (row: Row) => Key,
  valueOf: (row: Row) => Value,
): BatchAnswer<Key, Value> =>
  rows === undefined
    ? { error, response }
    : { found: new Map(rows.map((row) => [keyOf(row), valueOf(row)])), response };

/** 열쇠마다 걸린 줄을 모은다. 걸린 줄이 없는 열쇠는 빈 목록이다. */
const groupedBy = <Key, Row>(
  { rows, error, response }: { rows?: readonly Row[]; error?: unknown; response: Response },
  keys: readonly Key[],
  keysOf: (row: Row) => readonly Key[],
): BatchAnswer<Key, Row[]> => {
  if (rows === undefined) return { error, response };
  const found = new Map<Key, Row[]>(keys.map((key) => [key, []]));
  for (const row of rows) for (const key of new Set(keysOf(row))) found.get(key)?.push(row);

  return { found, response };
};

/** 위치 하나 — `GET /mdm/locations/{locationId}` 의 `location` 과 같다. 저장에 쓸 ETag 는 없다. */
export const getLocation = createBatchedRead<number, { location: Location }>(
  async (client, locationIds) => {
    const { data, error, response } = await client.GET('/mdm/locations', {
      params: { query: { locationIds: [...locationIds] } },
    });

    return byKey(
      { rows: data?.items, error, response },
      (row) => row.locationId,
      (location) => ({ location }),
    );
  },
);

/** 위치와 그 상위 위치 — 맨 위(구역)부터 자기까지. */
export const getLocationLineage = createBatchedRead<number, Location[]>(
  async (client, locationIds) => {
    const { data, error, response } = await client.GET('/mdm/locations', {
      params: { query: { locationIds: [...locationIds], withAncestors: true } },
    });
    if (data === undefined) return { error, response };

    const rowOf = new Map(data.items.map((row) => [row.locationId, row]));
    const found = new Map<number, Location[]>();
    for (const locationId of locationIds) {
      const lineage: Location[] = [];
      let next = rowOf.get(locationId);
      while (next !== undefined && !lineage.includes(next)) {
        lineage.unshift(next);
        next = rowOf.get(next.parentLocationId ?? 0);
      }
      if (lineage.length > 0) found.set(locationId, lineage);
    }

    return { found, response };
  },
);

/** LOT 하나의 기본 정보. 외부 식별자·보류·진행 누계·분할 이력이 필요하면 `GET /trace/lots/{lotId}` 를 쓴다. */
export const getLot = createBatchedRead<number, { lot: Schemas['Lot'] }>(async (client, lotIds) => {
  const { data, error, response } = await client.GET('/trace/lots', {
    params: { query: { lotIds: [...lotIds], size: lotIds.length } },
  });

  return byKey(
    { rows: data?.items, error, response },
    (row) => row.lotId,
    (lot) => ({ lot }),
  );
});

/** 입하 LOT 하나의 상세(자재 관리 LOT·이력 포함). */
export const getInboundLot = createBatchedRead<number, InboundLotDetail>(
  async (client, inboundLotIds) => {
    const { data, error, response } = await client.GET('/logistics/inbound-lots', {
      params: {
        query: { inboundLotIds: [...inboundLotIds], withDetail: true, size: inboundLotIds.length },
      },
    });

    return byKey(
      { rows: data?.items as InboundLotDetail[] | undefined, error, response },
      (row) => row.inboundLotId,
      (row) => row,
    );
  },
);

/** 품목 하나의 Routing Rev 전부. */
export const getItemRoutings = createBatchedRead<number, { items: Schemas['Routing'][] }>(
  async (client, itemIds) => {
    const { data, error, response } = await client.GET('/planning/routings', {
      params: { query: { itemIds: [...itemIds] } },
    });
    const { found, ...rest } = groupedBy({ rows: data?.items, error, response }, itemIds, (row) => [
      row.itemId,
    ]);

    return found === undefined
      ? rest
      : { found: new Map([...found].map(([itemId, items]) => [itemId, { items }])), response };
  },
);

/** 배포 전 W/O 하나 — 배정·계획 시각·생산 창고 규칙, 달라고 하면 4M 점검 결과까지. 진행 누계는 없다. */
export const getReleaseWorkOrder = createBatchedRead<
  number,
  WorkOrderListed,
  { withValidation: boolean }
>(async (client, workOrderIds, { withValidation }) => {
  const { data, error, response } = await client.GET('/production/work-orders', {
    params: {
      query: {
        workOrderIds: [...workOrderIds],
        withValidation,
        withProgress: false,
        size: workOrderIds.length,
      },
    },
  });

  return byKey(
    { rows: data?.items, error, response },
    (row) => row.workOrderId,
    (row) => row,
  );
});

interface MaterialRequirements {
  items: Schemas['WorkOrderMaterialRequirement'][];
}

/** W/O 하나의 배포 전 자재 소요. 공장을 풀 계획이 없는 W/O 는 404 다. */
export const getWorkOrderMaterials = createBatchedRead<number, MaterialRequirements>(
  async (client, workOrderIds) => {
    const { data, error, response } = await client.GET(
      '/production/work-order-material-requirements',
      { params: { query: { workOrderIds: [...workOrderIds] } } },
    );

    return byKey(
      { rows: data?.items, error, response },
      (row) => row.workOrderId,
      (row) => row,
    );
  },
);

/** W/O 하나의 자재 출고 요청 전부. */
export const getWorkOrderIssueRequests = createBatchedRead<
  number,
  Schemas['MaterialIssueRequest'][]
>(async (client: Client, workOrderIds) =>
  groupedBy(
    await allRows((page) =>
      client.GET('/logistics/material-issue-requests', {
        params: { query: { workOrderIds: [...workOrderIds], page, size: LIST_SIZE } },
      }),
    ),
    workOrderIds,
    (row) => (typeof row.workOrderId === 'number' ? [row.workOrderId] : []),
  ),
);

export interface LotIssueScope {
  issueTypeCode?: string;
  sourceDocumentTypeCode?: Schemas['GoodsIssue']['sourceDocumentTypeCode'];
  statusCode?: string;
  itemTypeCode?: string[];
}

/** 그 LOT 을 출고한 줄이 있는 출고 전표 전부 — 결재 상태와 줄까지. */
export const getLotGoodsIssues = createBatchedRead<number, GoodsIssueListed[], LotIssueScope>(
  async (client, lotIds, scope) =>
    groupedBy(
      await allRows((page) =>
        client.GET('/logistics/goods-issues', {
          params: {
            query: { ...scope, lotIds: [...lotIds], withLines: true, page, size: LIST_SIZE },
          },
        }),
      ),
      lotIds,
      (row) => (row.lines ?? []).map((line) => line.lotId),
    ),
);

/** 그 LOT 의 반품 처분 전부 — 최근 판정부터. */
export const getLotReturnDispositions = createBatchedRead<number, Schemas['DispositionDecision'][]>(
  async (client, lotIds) =>
    groupedBy(
      await allRows((page) =>
        client.GET('/quality/disposition-decisions', {
          params: {
            query: { dispositionTypeCode: 'RETURN', lotIds: [...lotIds], page, size: LIST_SIZE },
          },
        }),
      ),
      lotIds,
      (row) => row.matchedLotIds ?? [],
    ),
);
