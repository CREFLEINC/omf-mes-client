import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  WorkOrderCloseDetailSummaryPane,
  type WorkOrderCloseDetailSummaryPaneProps,
} from './detail-summary-pane';
import type { WorkOrderCloseDetailFact } from './queries';

const t = messages.workOrderClose.detailSummary;

const detail = (overrides: Partial<WorkOrderCloseDetailFact> = {}): WorkOrderCloseDetailFact => ({
  workOrderId: 701,
  workOrderNo: 'SYN-WO-ALPHA',
  productionPlanId: 801,
  routingOperationId: 901,
  itemId: 1001,
  orderQty: 100,
  uomId: 987654,
  workOrderTypeCode: 'SYN-WO-TYPE',
  priorityNo: 1,
  statusCode: 'SYN-WO-STATUS',
  productionLineId: null,
  responsibleWorkerId: null,
  plannedStartAt: null,
  plannedEndAt: null,
  plannedEquipmentId: null,
  plannedMoldId: null,
  plannedShiftId: null,
  remarks: null,
  completedAt: null,
  completionVarianceReasonCode: null,
  closedAt: null,
  closeDispositionCode: null,
  closedWorkerNo: null,
  closedWorkerName: null,
  closedByUserName: null,
  closeJudgmentCode: null,
  voidedLotCount: null,
  defaultFgLocationId: null,
  defaultScrapLocationId: null,
  progress: {
    goodQty: 180,
    defectQty: 12,
    holdQty: 0,
    scrapQty: 4,
    reworkQty: 5,
    achievementRate: 0.17,
    varianceQty: 73,
    completionJudgmentCode: 'UNDER',
  },
  preIssuedLots: { slotCount: 9, withResultCount: 6, withoutResultCount: 0 },
  productionOrderNo: 'SYN-PO-1',
  itemCode: 'SYN-ITEM',
  itemName: 'SYN ITEM NAME',
  ...overrides,
});

const resolvedState = (
  overrides: Partial<WorkOrderCloseDetailFact> = {},
  unitLabel: string | null = 'SYN-EA',
): WorkOrderCloseDetailSummaryPaneProps['state'] => ({
  kind: 'RESOLVED',
  detail: detail(overrides),
  unitLabel,
});

const renderPane = (
  state: WorkOrderCloseDetailSummaryPaneProps['state'],
  props: Partial<WorkOrderCloseDetailSummaryPaneProps> = {},
) => render(<WorkOrderCloseDetailSummaryPane state={state} {...props} />);

/** 머리 표에서 그 이름표의 값 칸. 칸이 없으면 null. */
const valueOf = (label: string): string | null => {
  const term = screen.queryAllByRole('term').find((dt) => dt.textContent === label);
  return term?.nextElementSibling?.textContent ?? null;
};

describe('WorkOrderCloseDetailSummaryPane', () => {
  it('머리 격자 표로 W/O · 품목 · P/O · 라인 · 수량을 한 칸에 하나씩 보인다', () => {
    renderPane(resolvedState({ productionLineId: 31 }), {
      statusLabel: (code) => (code === 'SYN-WO-STATUS' ? 'SYN 진행' : code),
      lineLabel: (id) => `LINE-${String(id)}`,
    });

    expect(document.querySelector('dl')).toHaveAccessibleName(t.pane);
    expect(valueOf(t.fields.workOrderNo)).toBe('SYN-WO-ALPHA');
    expect(valueOf(t.fields.statusCode)).toBe('SYN 진행');
    /* 단위는 지시 수량 칸에만 붙인다. */
    expect(valueOf(t.fields.orderQty)).toBe('100 SYN-EA');
    expect(valueOf(t.fields.goodQty)).toBe('180');
    expect(valueOf(t.fields.itemCode)).toBe('SYN-ITEM');
    expect(valueOf(t.fields.itemName)).toBe('SYN ITEM NAME');
    expect(valueOf(t.fields.productionOrder)).toBe('SYN-PO-1');
    expect(valueOf(t.fields.productionLine)).toBe('LINE-31');
    expect(valueOf(t.fields.achievementRate)).toBe('17%');
  });

  it('판정은 칩 하나로, 미달이면 미달 수량을 크기만 보인다', () => {
    renderPane(resolvedState());

    expect(valueOf(t.fields.judgment)).toBe(t.judgments.UNDER);
    expect(valueOf(t.fields.shortfallQty)).toBe('73');
    expect(valueOf(t.fields.overageQty)).toBeNull();
  });

  it('초과는 음수 대신 초과 수량으로, 차이 0 은 칸을 두지 않는다', () => {
    const { unmount } = renderPane(
      resolvedState({
        progress: {
          goodQty: 120,
          defectQty: 0,
          holdQty: 0,
          scrapQty: 0,
          reworkQty: 0,
          achievementRate: 1.2,
          varianceQty: -20,
          completionJudgmentCode: 'OVER',
        },
      }),
    );
    expect(valueOf(t.fields.overageQty)).toBe('20');
    unmount();

    renderPane(
      resolvedState({
        progress: {
          goodQty: 100,
          defectQty: 0,
          holdQty: 0,
          scrapQty: 0,
          reworkQty: 0,
          achievementRate: 1,
          varianceQty: 0,
          completionJudgmentCode: 'NORMAL',
        },
      }),
    );
    expect(valueOf(t.fields.shortfallQty)).toBeNull();
    expect(valueOf(t.fields.overageQty)).toBeNull();
    expect(valueOf(t.fields.judgment)).toBe(t.judgments.NORMAL);
  });

  it('보류 · 스크랩 · 재작업은 0 이 아닐 때만 칸을 둔다', () => {
    renderPane(resolvedState());

    expect(valueOf(t.fields.holdQty)).toBeNull();
    expect(valueOf(t.fields.scrapQty)).toBe('4');
    expect(valueOf(t.fields.reworkQty)).toBe('5');
  });

  it('폐번될 선발행 LOT 은 있을 때만 칸을 둔다', () => {
    const { unmount } = renderPane(resolvedState());
    expect(valueOf(t.fields.voidedLots)).toBeNull();
    unmount();

    renderPane(
      resolvedState({ preIssuedLots: { slotCount: 9, withResultCount: 6, withoutResultCount: 3 } }),
    );
    expect(valueOf(t.fields.voidedLots)).toBe(`3${t.units.count}`);
  });

  it('실적 집계가 없으면 판정 · 수량 칸 대신 「생산 실적 미확정」 한 칸', () => {
    renderPane(resolvedState({ progress: null }));

    expect(valueOf(t.fields.progress)).toBe(t.values.notConfirmed);
    expect(valueOf(t.fields.judgment)).toBeNull();
    expect(valueOf(t.fields.goodQty)).toBeNull();
  });

  it('응답에 품목 · P/O · 계획이 없으면 목록이 푼 품목 이름을 쓰고 나머지는 「—」', () => {
    renderPane(resolvedState({ itemCode: null, itemName: null, productionOrderNo: null }), {
      itemLabel: 'SYN-FALLBACK · 대체 품목',
    });

    expect(valueOf(t.fields.itemCode)).toBe('SYN-FALLBACK');
    expect(valueOf(t.fields.itemName)).toBe('대체 품목');
    expect(valueOf(t.fields.productionOrder)).toBe(t.values.blank);
    expect(valueOf(t.fields.productionLine)).toBe(t.values.blank);
    expect(valueOf(t.fields.plannedPeriod)).toBe(t.values.blank);
  });

  it('단위를 모르면 지어내지 않고 「단위 미확정」', () => {
    renderPane(resolvedState({}, null));

    expect(valueOf(t.fields.orderQty)).toBe(`100 ${t.values.unitNotConfirmed}`);
  });

  it('받는 중이면 상태 표시만, 받지 못했으면 넘겨받은 내용만 보인다', () => {
    const { unmount } = renderPane({ kind: 'CHECKING' });
    expect(screen.getByRole('status', { name: t.loading })).toBeVisible();
    expect(screen.queryByRole('term')).toBeNull();
    unmount();

    renderPane({ kind: 'UNAVAILABLE', content: <p>SYN-FAILED</p> });
    expect(screen.getByText('SYN-FAILED')).toBeVisible();
    expect(screen.queryByRole('term')).toBeNull();
  });
});
