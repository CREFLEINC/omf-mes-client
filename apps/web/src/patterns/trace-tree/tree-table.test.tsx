import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildLineage, firstView, type LineageLine } from './graph-rows';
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
      onOpenLot={() => undefined}
      names={names}
    />,
  );
};

describe('최종 마감 전 · 뒤 계보(피처 017)', () => {
  it('US2-4 최종 마감 전 W/O 줄에 「최종 마감 전」 칩과 아래 한 줄 「역추적할 수 없습니다」, 자재 LOT 은 없다', () => {
    renderTree({
      root: 'L:11',
      nodes: [productLot(11, 'SYN-P1'), workOrder(false)],
      edges: [{ from: 'L:11', to: 'W:1', kind: 'PRODUCED_BY', qty: 100, basis: 'RECORDED' }],
      limit,
    });
    const table = screen.getByRole('table');
    expect(within(table).getByText(tt.finalizeChips.notFinalized)).toBeInTheDocument();
    expect(within(table).getByText(tt.blocked.BACKWARD)).toBeInTheDocument();
    expect(within(table).queryByText(tt.stages.MATERIAL_LOT)).not.toBeInTheDocument();
  });

  it('US2-5 정방향 최종 마감 전 W/O 는 「추적할 수 없습니다」', () => {
    renderTree({
      root: 'L:1',
      nodes: [materialLot(1, 'SYN-A-LOT1'), workOrder(false)],
      edges: [{ from: 'L:1', to: 'W:1', kind: 'CONSUMED', qty: 120, basis: 'RECORDED' }],
      limit,
    });
    expect(screen.getByText(tt.blocked.FORWARD)).toBeInTheDocument();
  });

  it('Q6 최종 마감 뒤 간선은 「매칭 100 EA」와 「투입 스캔 순서 · 추정」, 칩 「최종 마감」', () => {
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
    expect(within(table).getByText(tt.finalizeChips.finalized)).toBeInTheDocument();
    expect(within(table).getByText('매칭 100 EA')).toBeInTheDocument();
    expect(within(table).getByText('투입 스캔 순서 · 추정')).toBeInTheDocument();
    /* T053 F4 — 수량 칸(104px)에서 말줄임하지 않고 접는다(「매칭 100 E/」·vi 「Ghép n EA」 사라짐). */
    expect(within(table).getByText('매칭 100 EA')).not.toHaveClass('ellipsis-cell');
    expect(within(table).getByText('매칭 100 EA')).toHaveClass('trace-tree-matched-qty');
    expect(within(table).queryByText(tt.blocked.BACKWARD)).not.toBeInTheDocument();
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
