import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { buildLineage, firstView, type TreeView } from './graph-rows';
import { TraceTreeTable } from './tree-table';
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
    expect(within(table).queryByText(/자재 정산을 하면/)).not.toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(tt.blockedTitle)).toBeInTheDocument();
    const body = screen.getByText(tt.blockedBody('SYN-WO-1', false));
    expect(table.contains(body)).toBe(false);
    expect(within(table).queryByText(tt.stages.MATERIAL_LOT)).not.toBeInTheDocument();
  });

  it('Q6 최종 마감 뒤 간선은 수량 칸 「연결 100 EA」, 최종 마감 칸 칩을 보이고 연결 방식 칸은 두지 않는다', () => {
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
    expect(within(table).getByText('연결 100 EA')).toBeInTheDocument();
    expect(within(table).queryByText(/추정/)).not.toBeInTheDocument();
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', '').trim());
    expect(headers).not.toContain('연결 방식');
    expect(headers).toContain(tt.columns.finalize);
    const cells = within(table.querySelectorAll('tbody tr')[2] as HTMLElement).getAllByRole('cell');
    expect(cells.some((cell) => cell.textContent === '연결 100 EA')).toBe(true);
    expect(screen.queryByText(tt.blockedTitle)).not.toBeInTheDocument();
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

  it('재고는 줄이 아니라 LOT 줄의 「창고」 칸에 창고 코드만', () => {
    render(<Harness />);
    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', '').trim());
    expect(headers).toContain(tt.columns.warehouse);
    expect(within(table).queryByText(tt.stages.STOCK)).not.toBeInTheDocument();
    const lotRow = within(table).getByText('SYN-P1').closest('tr') as HTMLElement;
    expect(within(lotRow).getByText('WH-P')).toBeInTheDocument();
    expect(within(table).queryByText(/완제품 창고/)).not.toBeInTheDocument();
  });
});
