import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { buildLineage, firstView, type LineageLine, type TreeView } from './graph-rows';
import {
  matchedOf,
  stageNameOf,
  stockPlace,
  TraceTreeTable,
  workOrderOperationOf,
} from './tree-table';
import type { TraceGraph } from './types';

const tt = messages.traceTree.tree;
const names = {
  lotStatus: (code: string) => code,
  workOrderStatus: (code: string) => code,
  iqc: (code: string) => code,
};
const productLot = (id: number, lotNo: string) => ({
  nodeKey: `L:${String(id)}`,
  kind: 'PRODUCTION_LOT' as const,
  lot: {
    lotId: id,
    lotNo,
    lotTypeCode: 'PRODUCTION',
    statusCode: 'NORMAL',
    lifecycleStatusCode: 'ACTIVE',
  },
  qty: 100,
  uomCode: 'EA',
});
const materialLot = (id: number, lotNo: string) => ({
  ...productLot(id, lotNo),
  kind: 'MATERIAL_LOT' as const,
  lot: { ...productLot(id, lotNo).lot, lotTypeCode: 'MATERIAL' },
});
const workOrder = (finalized: boolean) => ({
  nodeKey: 'W:1',
  kind: 'WORK_ORDER' as const,
  workOrder: {
    workOrderId: 1,
    workOrderNo: 'SYN-WO-1',
    statusCode: 'CLOSED',
    finalized,
    traceBlockedCode: finalized ? null : ('NOT_FINALIZED' as const),
  },
});
const limit = { exceeded: false, maxDepthReached: false, lotCount: 3, lotCap: 5000 };
const renderTree = (graph: TraceGraph) => {
  const lineage = buildLineage(graph);
  render(
    <TraceTreeTable
      lineage={lineage}
      view={firstView(lineage)}
      onViewChange={() => undefined}
      lotAction={() => null}
      names={names}
      widthKey="test:lineage"
    />,
  );
};

describe('최종 마감 전 · 뒤 계보(피처 017)', () => {
  it('US2-4 최종 마감 전 W/O 줄에 「최종 마감 전」 칩, 표 위 경고 하나에 W/O 번호, 자재 LOT 은 없다', () => {
    renderTree({
      root: 'L:11',
      nodes: [productLot(11, 'SYN-P1'), workOrder(false)],
      edges: [{ from: 'L:11', to: 'W:1', kind: 'PRODUCED_BY', qty: 100, basis: 'RECORDED' }],
      limit,
    });
    const table = screen.getByRole('table');
    expect(within(table).getByText(tt.finalizeChips.notFinalized)).toBeInTheDocument();
    /* 표 안 안내 줄 대신 계보 위 경고 하나(사용자 결정 2026-12-08). */
    expect(within(table).queryByText(/자재 정산을 하면/)).not.toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(tt.blockedTitle)).toBeInTheDocument();
    const body = screen.getByText(tt.blockedBody('SYN-WO-1', false));
    expect(table.contains(body)).toBe(false);
    expect(within(table).queryByText(tt.stages.MATERIAL_LOT)).not.toBeInTheDocument();
  });

  it('US2-5 정방향 최종 마감 전 W/O 는 「만들어진 생산 LOT 이 이어집니다」', () => {
    renderTree({
      root: 'L:1',
      nodes: [materialLot(1, 'SYN-A-LOT1'), workOrder(false)],
      edges: [{ from: 'L:1', to: 'W:1', kind: 'CONSUMED', qty: 120, basis: 'RECORDED' }],
      limit,
    });
    expect(screen.getByText(tt.blockedBody('SYN-WO-1', true))).toBeInTheDocument();
  });

  it('Q6 최종 마감 뒤 간선은 수량 칸 「매칭 100 EA」, 매칭 방식 칸 「투입 스캔 순서 · 추정」, 최종 마감 칸 칩', () => {
    renderTree({
      root: 'L:11',
      nodes: [productLot(11, 'SYN-P1'), workOrder(true), materialLot(1, 'SYN-A-LOT1')],
      edges: [
        { from: 'L:11', to: 'W:1', kind: 'PRODUCED_BY', qty: 100, basis: 'RECORDED' },
        {
          from: 'W:1',
          to: 'L:1',
          kind: 'CONSUMED',
          qty: 100,
          basis: 'FINAL_CLOSE_ESTIMATE',
          materialQty: 100,
          materialUomCode: 'EA',
          allocationMethodCode: 'FINAL_CLOSE_INPUT_ORDER',
        },
      ],
      limit,
    });
    const table = screen.getByRole('table');
    const body = table.querySelector('tbody') as HTMLElement;
    expect(within(body).getByText(tt.finalizeChips.finalized)).toBeInTheDocument();
    expect(within(table).getByText('매칭 100 EA')).toBeInTheDocument();
    expect(within(table).getByText('투입 스캔 순서 · 추정')).toBeInTheDocument();
    /* 한 칸에 값 하나(사용자 지시 2026-12-08) — 방식 · 최종 마감은 제 칸에, 그 값이 있을 때만 칸이 생긴다. */
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.trim());
    expect(headers).toContain(tt.columns.method);
    expect(headers).toContain(tt.columns.finalize);
    const cells = within(table.querySelectorAll('tbody tr')[2] as HTMLElement).getAllByRole('cell');
    expect(cells.some((cell) => cell.textContent === '매칭 100 EA')).toBe(true);
    expect(cells.some((cell) => cell.textContent === '투입 스캔 순서 · 추정')).toBe(true);
    expect(screen.queryByText(tt.blockedTitle)).not.toBeInTheDocument();
  });

  it('US6-1 SC-007 방식 이름 — 출고 순서 · 앞 공정 반제품, 매칭 양이 없는 옛 간선은 지금 그대로', () => {
    const line = (extra: Record<string, unknown>) =>
      ({
        node: { nodeKey: 'L:1', kind: 'MATERIAL_LOT', uomCode: 'KG' },
        edge: { from: 'W:1', to: 'L:1', kind: 'CONSUMED', qty: 5, basis: 'RECORDED', ...extra },
      }) as unknown as LineageLine;
    expect(
      matchedOf(
        line({
          materialQty: 2.5,
          materialUomCode: 'KG',
          allocationMethodCode: 'FINAL_CLOSE_ISSUE_ORDER',
        }),
      ),
    ).toEqual({ qty: '매칭 2.5 KG', method: '출고 순서 · 추정' });
    expect(
      matchedOf(line({ materialQty: 90, allocationMethodCode: 'FINAL_CLOSE_WIP_CHAIN' }))?.method,
    ).toBe('앞 공정 반제품 · 추정');
    expect(matchedOf(line({}))).toBeNull();
  });
});

describe('계보 펼치기 · 접기 한 단추 · 창고 칸(사용자 지시 2026-12-08)', () => {
  const stocked: TraceGraph = {
    root: 'L:1',
    nodes: [
      materialLot(1, 'SYN-A-LOT1'),
      workOrder(true),
      productLot(11, 'SYN-P1'),
      {
        nodeKey: 'K:11:1',
        kind: 'STOCK' as const,
        qty: 100,
        uomCode: 'EA',
        warehouse: { warehouseId: 5, code: 'WH-P', name: '완제품 창고' },
        location: { locationId: 9, code: 'LOC-1', name: 'A-01-01' },
      },
    ],
    edges: [
      { from: 'L:1', to: 'W:1', kind: 'CONSUMED', qty: 100, basis: 'RECORDED' },
      { from: 'W:1', to: 'L:11', kind: 'PRODUCED', qty: 100, basis: 'RECORDED' },
      { from: 'L:11', to: 'K:11:1', kind: 'STOCKED', qty: 100, basis: 'RECORDED' },
    ],
    limit,
  };
  const Harness = () => {
    const lineage = buildLineage(stocked);
    const [view, setView] = useState<TreeView>(firstView(lineage));
    return (
      <TraceTreeTable
        lineage={lineage}
        view={view}
        onViewChange={setView}
        lotAction={() => null}
        names={names}
        widthKey="test:lineage"
      />
    );
  };

  it('W/O 번호는 셋까지 모두, 넘으면 「외 n건」', () => {
    expect(tt.workOrderList(['A', 'B'])).toBe('A, B');
    expect(tt.workOrderList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C 외 2건');
  });

  it('재고는 줄이 아니라 LOT 줄의 「창고」 칸에 창고 코드만', () => {
    render(<Harness />);
    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.trim());
    expect(headers).toContain(tt.columns.warehouse);
    expect(within(table).queryByText(tt.stages.STOCK)).not.toBeInTheDocument();
    const lotRow = within(table).getByText('SYN-P1').closest('tr') as HTMLElement;
    expect(within(lotRow).getByText('WH-P')).toBeInTheDocument();
    expect(within(table).queryByText(/완제품 창고/)).not.toBeInTheDocument();
  });

  it('펼쳐 있으면 [전체 접기] 하나, 누르면 [전체 펼치기]로 바뀐다', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: tt.expandAll })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: tt.collapseAll }));
    expect(screen.queryByText('SYN-P1')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: tt.collapseAll })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: tt.expandAll }));
    expect(screen.getByText('SYN-P1')).toBeInTheDocument();
  });
});

describe('계보 번호 · 재고 표기', () => {
  it('US2-6 공정 반제품 단계는 「반제품 LOT · 공정 10」, 공정이 없으면 단계 이름만', () => {
    expect(stageNameOf('SEMI_LOT', { operationSeq: 10 })).toBe('반제품 LOT · 공정 10');
    expect(stageNameOf('SEMI_LOT', { operationSeq: null })).toBe('반제품 LOT');
    expect(stageNameOf('PRODUCTION_LOT', { operationSeq: 30 })).toBe('생산 LOT');
    expect(stageNameOf('WORK_ORDER', undefined)).toBe('W/O');
  });

  it('Q13 W/O 줄은 공정 순번이 있으면 「· 공정 30」, 없으면 붙이지 않는다', () => {
    const woLine = (operationSeq: number | null | undefined) =>
      ({
        node: {
          nodeKey: 'W:1',
          kind: 'WORK_ORDER',
          workOrder: { workOrderId: 1, workOrderNo: 'WO-1', statusCode: 'CLOSED', operationSeq },
        },
      }) as unknown as LineageLine;
    expect(workOrderOperationOf(woLine(30))).toBe('· 공정 30');
    expect(workOrderOperationOf(woLine(null))).toBeNull();
    expect(workOrderOperationOf(woLine(undefined))).toBeNull();
  });

  it('재고는 엑셀과 같은 「창고 이름 (코드) / 위치 이름 (코드)」', () => {
    expect(
      stockPlace({ name: '완제품 창고', code: 'WH-P' }, { name: 'A-01-01', code: 'LOC-1' }),
    ).toBe('완제품 창고 (WH-P) / A-01-01 (LOC-1)');
  });
});
