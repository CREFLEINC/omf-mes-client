import { describe, expect, it } from 'vitest';

import {
  BUNDLE_PAGE,
  BUNDLE_THRESHOLD,
  FIRST_VIEW_CAP,
  buildLineage,
  anyExpanded,
  blockedWorkOrders,
  canToggleAll,
  collapseAll,
  expandAll,
  firstView,
  hasNotFinalized,
  locate,
  openBundle,
  toggleRow,
  traceBlockedOf,
  visibleRows,
  type LineageLine,
  type VisibleRow,
} from './graph-rows';
import type { TraceGraph, TraceGraphEdge, TraceGraphNode } from './types';

const lot = (id: number, kind: TraceGraphNode['kind'] = 'PRODUCTION_LOT', lotNo?: string) =>
  ({
    nodeKey: `L:${String(id)}`,
    kind,
    lot: {
      lotId: id,
      lotNo: lotNo ?? `LOT-${String(id)}`,
      lotTypeCode: kind === 'MATERIAL_LOT' || kind === 'SPLIT_LOT' ? 'MATERIAL' : 'PRODUCTION',
      statusCode: 'NORMAL',
      lifecycleStatusCode: 'ACTIVE',
    },
    qty: 10,
    uomCode: 'EA',
  }) satisfies TraceGraphNode;

const wo = (id: number): TraceGraphNode => ({
  nodeKey: `W:${String(id)}`,
  kind: 'WORK_ORDER',
  workOrder: { workOrderId: id, workOrderNo: `WO-${String(id)}`, statusCode: 'CLOSED' },
});

const ship = (id: number): TraceGraphNode => ({
  nodeKey: `S:${String(id)}`,
  kind: 'SHIPMENT',
  shipment: {
    shipmentId: id,
    shipmentNo: `SH-${String(id)}`,
    shippedAt: null,
    statusCode: 'SHIPPED',
    customer: { partnerId: 1, code: 'C1', name: '고객 X' },
  },
});

const edge = (
  from: string,
  to: string,
  kind: TraceGraphEdge['kind'],
  qty = 10,
): TraceGraphEdge => ({
  from,
  to,
  kind,
  qty,
  basis: 'RECORDED',
});

const graph = (root: string, nodes: TraceGraphNode[], edges: TraceGraphEdge[]): TraceGraph => ({
  root,
  nodes,
  edges,
  limit: { exceeded: false, maxDepthReached: false, lotCount: nodes.length, lotCap: 5000 },
});

const keysOf = (rows: readonly VisibleRow[]) =>
  rows.map((row) => (row.type === 'node' ? row.line.nodeKey : `${row.type}:${row.key}`));

const small = graph(
  'L:1',
  [
    lot(1, 'MATERIAL_LOT', 'A'),
    wo(1),
    lot(11),
    lot(12),
    wo(2),
    lot(13),
    ship(1),
    lot(2, 'SPLIT_LOT'),
    wo(3),
  ],
  [
    edge('L:1', 'W:1', 'CONSUMED'),
    edge('L:1', 'L:2', 'SPLIT'),
    edge('W:1', 'L:11', 'PRODUCED'),
    edge('W:1', 'L:12', 'PRODUCED'),
    edge('L:2', 'W:3', 'CONSUMED'),
    edge('L:11', 'W:2', 'CONSUMED'),
    edge('W:2', 'L:13', 'PRODUCED'),
    edge('L:13', 'S:1', 'SHIPPED'),
  ],
);

describe('계보 줄 만들기(graph → rows)', () => {
  it('US1-1 깊이 우선으로 들여 쓰고 줄 순서는 그래프 줄 순서다', () => {
    const lineage = buildLineage(small);
    const rows = visibleRows(lineage, firstView(lineage));
    expect(keysOf(rows)).toEqual([
      'L:1',
      'W:1',
      'L:11',
      'W:2',
      'L:13',
      'S:1',
      'L:12',
      'L:2',
      'W:3',
    ]);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 2, 3, 4, 5, 2, 1, 2]);
  });

  it('US1-2 반제품(다시 투입된 생산 LOT)은 반제품 LOT 으로 적는다', () => {
    const lineage = buildLineage(small);
    const stageOf = (key: string) => lineage.all.find((line) => line.nodeKey === key)?.stage;
    expect(stageOf('L:11')).toBe('SEMI_LOT');
    expect(stageOf('L:13')).toBe('PRODUCTION_LOT');
    expect(stageOf('L:2')).toBe('SPLIT_LOT');
  });

  it('US2-6 공정 반제품(유형 WIP)은 투입 전이어도 반제품 LOT — 유형이 생산이면 지금처럼 끝 LOT', () => {
    const wip = (id: number) => ({
      ...lot(id),
      lot: { ...lot(id).lot, lotTypeCode: 'WIP', operationSeq: 10, processName: '가공' },
    });
    const pending = graph(
      'L:1',
      [lot(1, 'MATERIAL_LOT', 'A'), wo(1), wip(11), lot(12)],
      [
        edge('L:1', 'W:1', 'CONSUMED'),
        edge('W:1', 'L:11', 'PRODUCED'),
        edge('W:1', 'L:12', 'PRODUCED'),
      ],
    );
    const lineage = buildLineage(pending);
    const stageOf = (key: string) => lineage.all.find((line) => line.nodeKey === key)?.stage;
    expect(stageOf('L:11')).toBe('SEMI_LOT');
    expect(stageOf('L:12')).toBe('PRODUCTION_LOT');
  });

  it('US2-4 출고 번호 없는 생산 LOT 자식은 「분리 LOT」(013), 역방향의 원래 LOT 은 「분리된 원래 LOT」', () => {
    const separated = graph(
      'L:41',
      [{ ...lot(41, 'SPLIT_LOT'), lot: { ...lot(41).lot, lotTypeCode: 'PRODUCTION' } }, lot(4)],
      [edge('L:41', 'L:4', 'SPLIT_FROM')],
    );
    const lineage = buildLineage(separated);
    expect(lineage.all.map((line) => line.stage)).toEqual(['SEPARATED_LOT', 'SEPARATED_ORIGIN']);
  });

  it('OQC 에서 채운 관계는 받은 LOT · 준 LOT 으로 적고, 서로 채워 준 고리에서 멈춘다', () => {
    const mutual = graph(
      'L:1',
      [lot(1), lot(2), { nodeKey: 'S:1', kind: 'SHIPMENT' }],
      [
        edge('L:1', 'L:2', 'REFILL', 2),
        edge('L:2', 'L:1', 'REFILL', 1),
        edge('L:2', 'S:1', 'SHIPPED'),
      ],
    );
    const forward = buildLineage(mutual);
    expect(forward.all.map((line) => [line.nodeKey, line.stage, line.mark])).toEqual([
      ['L:1', 'PRODUCTION_LOT', 'none'],
      ['L:2', 'REFILLED_LOT', 'none'],
      ['L:1', 'REFILLED_LOT', 'cycle'],
      ['S:1', 'SHIPMENT', 'none'],
    ]);

    const backward = buildLineage(
      graph('L:2', [lot(2), lot(1)], [edge('L:2', 'L:1', 'REFILL_FROM', 2)]),
    );
    expect(backward.all.map((line) => line.stage)).toEqual(['PRODUCTION_LOT', 'REFILL_SOURCE']);
  });

  it('2026-12-09 입하 LOT 과 부분 출고 분할의 원래 LOT 은 계보 줄로 펴지 않는다(분리의 원래 LOT 은 편다)', () => {
    const split = graph(
      'L:9',
      [
        lot(9),
        wo(1),
        { ...lot(21, 'SPLIT_LOT'), lot: { ...lot(21).lot, lotTypeCode: 'MATERIAL' } },
        lot(20, 'MATERIAL_LOT'),
        { nodeKey: 'I:1', kind: 'INBOUND_LOT' },
        lot(22, 'MATERIAL_LOT'),
        { nodeKey: 'I:2', kind: 'INBOUND_LOT' },
      ],
      [
        edge('L:9', 'W:1', 'PRODUCED_BY'),
        edge('W:1', 'L:21', 'CONSUMED'),
        edge('L:21', 'L:20', 'SPLIT_FROM'),
        edge('L:20', 'I:1', 'RECEIVED_FROM'),
        edge('W:1', 'L:22', 'CONSUMED'),
        edge('L:22', 'I:2', 'RECEIVED_FROM'),
      ],
    );
    const lineage = buildLineage(split);
    expect(lineage.all.map((line) => line.nodeKey)).toEqual(['L:9', 'W:1', 'L:21', 'L:22']);
    expect(lineage.all.find((line) => line.nodeKey === 'L:21')?.children).toEqual([]);
  });

  it('경계-여러 길 같은 LOT 에 두 길로 닿으면 두 번째부터 「위와 같음」이고 아래를 펴지 않는다', () => {
    const twoWays = graph(
      'L:1',
      [lot(1, 'MATERIAL_LOT'), wo(1), lot(2, 'SPLIT_LOT'), lot(11)],
      [
        edge('L:1', 'W:1', 'CONSUMED'),
        edge('L:1', 'L:2', 'SPLIT'),
        edge('W:1', 'L:11', 'PRODUCED'),
        edge('L:2', 'W:1', 'CONSUMED'),
      ],
    );
    const lineage = buildLineage(twoWays);
    const rows = visibleRows(lineage, firstView(lineage));
    expect(keysOf(rows)).toEqual(['L:1', 'W:1', 'L:11', 'L:2', 'W:1']);
    const last = rows.at(-1);
    expect(last?.type === 'node' && last.line.mark).toBe('duplicate');
    expect(last?.type === 'node' && last.line.children).toEqual([]);
  });

  it('Q15 조상과 같은 항목은 「같은 LOT 이 다시 나와 더 펼치지 않음」으로 멈춘다', () => {
    const cycle = graph(
      'L:1',
      [lot(1), wo(1)],
      [edge('L:1', 'W:1', 'CONSUMED'), edge('W:1', 'L:1', 'PRODUCED')],
    );
    const lineage = buildLineage(cycle);
    const rows = visibleRows(lineage, firstView(lineage));
    expect(keysOf(rows)).toEqual(['L:1', 'W:1', 'L:1']);
    const last = rows.at(-1);
    expect(last?.type === 'node' && last.line.mark).toBe('cycle');
  });

  it('US1-5 접은 줄 아래만 숨고 다시 펴면 돌아온다', () => {
    const lineage = buildLineage(small);
    const view = firstView(lineage);
    const w1 = lineage.all.find((line) => line.nodeKey === 'W:1');
    const folded = toggleRow(view, w1?.key ?? '');
    expect(keysOf(visibleRows(lineage, folded))).toEqual(['L:1', 'W:1', 'L:2', 'W:3']);
    expect(keysOf(visibleRows(lineage, toggleRow(folded, w1?.key ?? '')))).toEqual(
      keysOf(visibleRows(lineage, view)),
    );
  });
});

const bigCount = 234;
const big = (() => {
  const nodes: TraceGraphNode[] = [lot(1, 'MATERIAL_LOT', 'C'), wo(1)];
  const edges: TraceGraphEdge[] = [edge('L:1', 'W:1', 'CONSUMED')];
  for (let index = 0; index < bigCount; index += 1) {
    const id = 100 + index;
    nodes.push(lot(id));
    nodes.push({
      nodeKey: `K:${String(id)}:1`,
      kind: 'STOCK',
      qty: 10,
      warehouse: { warehouseId: 1, code: 'WH', name: '제품창고' },
      location: { locationId: 1, code: 'A-01', name: 'A-01' },
    });
    edges.push(edge('W:1', `L:${String(id)}`, 'PRODUCED'));
    edges.push(edge(`L:${String(id)}`, `K:${String(id)}:1`, 'STOCKED'));
  }
  return graph('L:1', nodes, edges);
})();

describe('Q17 큰 계보 — 묶음 · [더 보기] · 처음 펼침', () => {
  it(`같은 부모 아래 같은 종류가 ${String(BUNDLE_THRESHOLD)}개를 넘으면 「생산 LOT n개」 묶음으로 접어 둔다`, () => {
    const lineage = buildLineage(big);
    const rows = visibleRows(lineage, firstView(lineage));
    expect(keysOf(rows)).toEqual(['L:1', 'W:1', expect.stringMatching(/^bundle:/) as string]);
    const bundle = rows[2];
    expect(bundle?.type === 'bundle' && bundle.count).toBe(bigCount);
    expect(bundle?.type === 'bundle' && bundle.kind).toBe('PRODUCTION_LOT');
  });

  it(`SC-006 처음 그린 줄은 ${String(FIRST_VIEW_CAP)} 이하이고 [전체 펼치기]는 꺼진다`, () => {
    const lineage = buildLineage(big);
    expect(lineage.total).toBe(2 + bigCount);
    expect(lineage.canExpandAll).toBe(false);
    expect(visibleRows(lineage, firstView(lineage)).length).toBeLessThanOrEqual(FIRST_VIEW_CAP);
  });

  it(`묶음을 펴면 ${String(BUNDLE_PAGE)}개와 [더 보기], 누를 때마다 ${String(BUNDLE_PAGE)}개씩 더`, () => {
    const lineage = buildLineage(big);
    const bundle = visibleRows(lineage, firstView(lineage))[2];
    const key = bundle?.key ?? '';
    const once = openBundle(firstView(lineage), key);
    const rows = visibleRows(lineage, once);
    const lots = rows.filter(
      (row) => row.type === 'node' && row.line.node?.kind === 'PRODUCTION_LOT',
    );
    expect(lots).toHaveLength(BUNDLE_PAGE);
    const more = rows.at(-1);
    expect(more?.type).toBe('more');
    expect(more?.type === 'more' && more.remaining).toBe(bigCount - BUNDLE_PAGE);
    let opened = once;
    for (let page = 1; page * BUNDLE_PAGE < bigCount; page += 1) opened = openBundle(opened, key);
    const all = visibleRows(lineage, opened);
    expect(
      all.filter((row) => row.type === 'node' && row.line.node?.kind === 'PRODUCTION_LOT'),
    ).toHaveLength(bigCount);
    expect(all.some((row) => row.type === 'more')).toBe(false);
  });

  it('작은 계보(묶음을 다 푼 줄이 200 이하)는 처음부터 모두 펴고 [전체 펼치기]가 켜진다', () => {
    const lineage = buildLineage(small);
    expect(lineage.canExpandAll).toBe(true);
    expect(visibleRows(lineage, firstView(lineage))).toHaveLength(lineage.total);
  });

  it('[모두 접기]는 뿌리 아래 한 단계만, [전체 펼치기]는 모두', () => {
    const lineage = buildLineage(small);
    expect(keysOf(visibleRows(lineage, collapseAll(lineage)))).toEqual(['L:1', 'W:1', 'L:2']);
    expect(visibleRows(lineage, expandAll(lineage))).toHaveLength(lineage.total);
  });

  it('한 단추 — 하나라도 펴져 있으면 접기, 모두 접으면 펼치기', () => {
    const lineage = buildLineage(small);
    expect(canToggleAll(lineage)).toBe(true);
    expect(anyExpanded(lineage, expandAll(lineage))).toBe(true);
    expect(anyExpanded(lineage, collapseAll(lineage))).toBe(false);
  });

  it('재고는 줄로 펴지 않고 그 LOT 줄의 stocks 에 둔다', () => {
    const lineage = buildLineage(big);
    expect(lineage.all.some((line) => line.node?.kind === 'STOCK')).toBe(false);
    const first = lineage.all.find((line) => line.nodeKey === 'L:100');
    expect(first?.stocks.map((stock) => stock.warehouse?.code)).toEqual(['WH']);
    expect(first?.children).toHaveLength(0);
  });
});

describe('Q18 최종 LOT 줄 → 경로 펼치기', () => {
  it('기준 LOT 에서 그 LOT 까지 첫 경로와 묶음을 펴고 그 줄 키를 돌려준다', () => {
    const lineage = buildLineage(big);
    const target = 'L:209';
    const located = locate(lineage, collapseAll(lineage), target);
    expect(located).not.toBeNull();
    const rows = visibleRows(lineage, located?.view ?? firstView(lineage));
    const index = rows.findIndex((row) => row.key === located?.rowKey);
    expect(index).toBeGreaterThan(0);
    const found = rows[index];
    expect(found?.type === 'node' && found.line.nodeKey).toBe(target);
    expect(located?.view.located).toBe(located?.rowKey);
  });

  it('계보에 없는 항목이면 null', () => {
    const lineage = buildLineage(small);
    expect(locate(lineage, firstView(lineage), 'L:999')).toBeNull();
  });

  it('접힌 조상도 편다', () => {
    const lineage = buildLineage(small);
    const located = locate(lineage, collapseAll(lineage), 'S:1');
    expect(keysOf(visibleRows(lineage, located?.view ?? firstView(lineage)))).toContain('S:1');
  });
});

describe('최종 마감 전 W/O 줄', () => {
  const blockedWo = (id: number): TraceGraphNode => ({
    nodeKey: `W:${String(id)}`,
    kind: 'WORK_ORDER',
    workOrder: {
      workOrderId: id,
      workOrderNo: `WO-${String(id)}`,
      statusCode: 'CLOSED',
      finalized: false,
      traceBlockedCode: 'NOT_FINALIZED',
    },
  });

  it('US2-4 역방향(생산 LOT → W/O)은 W/O 에서 멈추고 표 안 안내 줄 없이 계보 위 경고로 모은다', () => {
    const lineage = buildLineage(
      graph('L:11', [lot(11), blockedWo(1)], [edge('L:11', 'W:1', 'PRODUCED_BY')]),
    );
    const rows = visibleRows(lineage, firstView(lineage));
    expect(keysOf(rows)).toEqual(['L:11', 'W:1']);
    expect(blockedWorkOrders(lineage)).toEqual({ workOrderNos: ['WO-1'], forward: false });
    expect(hasNotFinalized(graph('L:11', [lot(11), blockedWo(1)], []))).toBe(true);
  });

  it('US2-5 정방향(자재 LOT → W/O)은 「추적할 수 없습니다」', () => {
    const lineage = buildLineage(
      graph('L:1', [lot(1, 'MATERIAL_LOT'), blockedWo(1)], [edge('L:1', 'W:1', 'CONSUMED')]),
    );
    expect(blockedWorkOrders(lineage)?.forward).toBe(true);
  });

  it('US6-3 반제품을 만든 앞 공정 W/O 가 최종 마감 전이면 그 단계에서 짧게(WIP)', () => {
    const wip = { ...lot(21), lot: { ...lot(21).lot, lotTypeCode: 'WIP' } };
    const lineage = buildLineage(
      graph(
        'L:31',
        [lot(31), wo(2), wip, blockedWo(1)],
        [
          edge('L:31', 'W:2', 'PRODUCED_BY'),
          edge('W:2', 'L:21', 'CONSUMED'),
          edge('L:21', 'W:1', 'PRODUCED_BY'),
        ],
      ),
    );
    expect(traceBlockedOf(lineage.all.find((line) => line.nodeKey === 'W:1') as LineageLine)).toBe(
      'WIP',
    );
    expect(blockedWorkOrders(lineage)).toEqual({ workOrderNos: ['WO-1'], forward: false });
  });

  it('최종 마감된 W/O · 칸이 없는 옛 응답은 안내 줄을 내지 않는다(SC-007)', () => {
    const lineage = buildLineage(small);
    expect(blockedWorkOrders(lineage)).toBeNull();
    expect(hasNotFinalized(small)).toBe(false);
  });
});
