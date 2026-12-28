import { describe, expect, it } from 'vitest';

import { createApiClient } from './client';
import {
  getInboundLot,
  getItemRoutings,
  getLocation,
  getLocationLineage,
  getLot,
  getLotGoodsIssues,
  getLotReturnDispositions,
  getReleaseWorkOrder,
  getWorkOrderIssueRequests,
  getWorkOrderMaterials,
} from './list-batches';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const setup = (answer: (url: URL) => Response) => {
  const asked: string[] = [];
  const { client } = createApiClient({
    baseUrl: 'http://api.test',
    fetch: async (request) => {
      const url = new URL(request.url);
      asked.push(decodeURIComponent(url.pathname + url.search));
      return answer(url);
    },
  });

  return { client, asked };
};

const listOf = (items: unknown[], total = items.length) =>
  json({ items, page: { page: 1, size: 200, total } });

const location = (locationId: number, parentLocationId: number | null) => ({
  locationId,
  parentLocationId,
  locationCode: `L-${String(locationId)}`,
});

describe('목록 한 번으로 읽는 단건 조회', () => {
  it('함께 찾는 것은 번호를 모아 요청 하나로 읽고, 답에 없는 번호는 404 다', async () => {
    const { client, asked } = setup(() => listOf([location(1, null), location(2, null)]));

    const [first, second, missing] = await Promise.all([
      getLocation(client, 1),
      getLocation(client, 2),
      getLocation(client, 3),
    ]);

    expect(asked).toEqual(['/mdm/locations?locationIds=1,2,3']);
    expect(first.data?.location.locationCode).toBe('L-1');
    expect(second.data?.location.locationCode).toBe('L-2');
    expect(missing.data).toBeUndefined();
    expect(missing.response.status).toBe(404);
  });

  it('LOT 은 물은 수만큼 쪽 크기를 실어 한 쪽에 다 받고, 100개를 넘으면 나눈다', async () => {
    const { client, asked } = setup((url) =>
      listOf(
        (url.searchParams.get('lotIds') ?? '')
          .split(',')
          .map((lotId) => ({ lotId: Number(lotId), lotNo: `LOT-${lotId}` })),
      ),
    );
    const lotIds = Array.from({ length: 101 }, (_, index) => index + 1);

    const lots = await Promise.all(lotIds.map((lotId) => getLot(client, lotId)));

    expect(lots.map(({ data }) => data?.lot.lotId)).toEqual(lotIds);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toMatch(/&size=100$/);
    expect(asked[1]).toBe('/trace/lots?lotIds=101&size=1');
  });

  it('위치 경로는 상위까지 한 번에 받아 맨 위부터 세운다', async () => {
    const { client, asked } = setup(() =>
      listOf([location(30, 20), location(31, 20), location(20, 10), location(10, null)]),
    );

    const [left, right] = await Promise.all([
      getLocationLineage(client, 30),
      getLocationLineage(client, 31),
    ]);

    expect(asked).toEqual(['/mdm/locations?locationIds=30,31&withAncestors=true']);
    expect(left.data?.map((each) => each.locationId)).toEqual([10, 20, 30]);
    expect(right.data?.map((each) => each.locationId)).toEqual([10, 20, 31]);
  });

  it('Routing 은 품목별로 나누고, Rev 가 없는 품목은 빈 목록이다', async () => {
    const { client, asked } = setup(() =>
      listOf([
        { routingId: 2, itemId: 5, routingVersion: 2 },
        { routingId: 1, itemId: 5, routingVersion: 1 },
      ]),
    );

    const [some, none] = await Promise.all([
      getItemRoutings(client, 5),
      getItemRoutings(client, 6),
    ]);

    expect(asked).toEqual(['/planning/routings?itemIds=5,6']);
    expect(some.data?.items.map((each) => each.routingId)).toEqual([2, 1]);
    expect(none.data).toEqual({ items: [] });
  });

  it('LOT 별 출고는 조건이 같은 것끼리 모으고, 여러 LOT 을 담은 전표는 LOT 마다 준다', async () => {
    const { client, asked } = setup((url) =>
      url.searchParams.get('statusCode') === 'POSTED'
        ? listOf([])
        : url.searchParams.get('page') === '1'
          ? listOf([{ goodsIssueId: 1, lines: [{ lotId: 7 }, { lotId: 8 }, { lotId: 9 }] }], 2)
          : listOf([{ goodsIssueId: 2, lines: [{ lotId: 8 }] }], 2),
    );
    const registered = { statusCode: 'REGISTERED' };

    const [seven, eight, posted] = await Promise.all([
      getLotGoodsIssues(client, 7, registered),
      getLotGoodsIssues(client, 8, registered),
      getLotGoodsIssues(client, 7, { statusCode: 'POSTED' }),
    ]);

    expect(asked.sort()).toEqual([
      '/logistics/goods-issues?statusCode=POSTED&lotIds=7&withLines=true&page=1&size=200',
      '/logistics/goods-issues?statusCode=REGISTERED&lotIds=7,8&withLines=true&page=1&size=200',
      '/logistics/goods-issues?statusCode=REGISTERED&lotIds=7,8&withLines=true&page=2&size=200',
    ]);
    expect(seven.data?.map((each) => each.goodsIssueId)).toEqual([1]);
    expect(eight.data?.map((each) => each.goodsIssueId)).toEqual([1, 2]);
    expect(posted.data).toEqual([]);
  });

  it('반품 처분은 서버가 알려 준 LOT 으로 나눈다', async () => {
    const { client } = setup(() =>
      listOf([
        { dispositionDecisionId: 1, lotId: 70, matchedLotIds: [7] },
        { dispositionDecisionId: 2, lotId: 8, matchedLotIds: [7, 8] },
      ]),
    );

    const [seven, eight] = await Promise.all([
      getLotReturnDispositions(client, 7),
      getLotReturnDispositions(client, 8),
    ]);

    expect(seven.data?.map((each) => each.dispositionDecisionId)).toEqual([1, 2]);
    expect(eight.data?.map((each) => each.dispositionDecisionId)).toEqual([2]);
  });

  it('배포 전 W/O · 자재 소요 · 출고 요청 · 입하 LOT 상세를 저마다 한 번에 읽는다', async () => {
    const { client, asked } = setup((url) =>
      listOf(
        url.pathname === '/logistics/inbound-lots'
          ? [{ inboundLotId: 1, lots: [], events: [] }]
          : [
              { workOrderId: 1, items: [], validation: { passed: true, findings: [] } },
              { workOrderId: 2, items: [], validation: { passed: false, findings: [] } },
            ],
      ),
    );

    const [, second, plain] = await Promise.all([
      getReleaseWorkOrder(client, 1, { withValidation: true }),
      getReleaseWorkOrder(client, 2, { withValidation: true }),
      getReleaseWorkOrder(client, 1, { withValidation: false }),
      getWorkOrderMaterials(client, 1),
      getWorkOrderMaterials(client, 2),
      getWorkOrderIssueRequests(client, 1),
      getWorkOrderIssueRequests(client, 2),
      getInboundLot(client, 1),
    ]);

    expect(second.data?.validation?.passed).toBe(false);
    expect(plain.data?.workOrderId).toBe(1);
    expect(asked.sort()).toEqual([
      '/logistics/inbound-lots?inboundLotIds=1&withDetail=true&size=1',
      '/logistics/material-issue-requests?workOrderIds=1,2&page=1&size=200',
      '/production/work-order-material-requirements?workOrderIds=1,2',
      '/production/work-orders?workOrderIds=1&withValidation=false&withProgress=false&size=1',
      '/production/work-orders?workOrderIds=1,2&withValidation=true&withProgress=false&size=2',
    ]);
  });

  it('요청이 실패하면 함께 찾은 것이 모두 그 실패를 받고, 다음 조회는 새로 묻는다', async () => {
    let status = 500;
    const { client, asked } = setup(() =>
      status === 200 ? listOf([{ lotId: 1, lotNo: 'LOT-1' }]) : json({ message: '' }, status),
    );

    const failed = await Promise.all([getLot(client, 1), getLot(client, 2)]);
    status = 200;
    const retried = await getLot(client, 1);

    expect(failed.map(({ response }) => response.status)).toEqual([500, 500]);
    expect(retried.data?.lot.lotNo).toBe('LOT-1');
    expect(asked).toHaveLength(2);
  });
});
