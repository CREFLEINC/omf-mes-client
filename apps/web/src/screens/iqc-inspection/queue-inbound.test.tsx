import type { InspectionRequestForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { waitingRequest } from './fixtures';
import { QueueTable } from './queue-table';
import type { ItemNameLookup, NameLookup } from './reference-lookup';
import { toInspectionQueueRow } from './types';

/**
 * W-01-01 대기열 — 새 흐름(대상 = 입하 LOT) 줄(005 · screens/W-01-01.md 「대기열 행 = 입하 LOT」).
 * ⛔ 전부 지어낸 값이다.
 */

const t = messages.iqcInspection.queue;
const ti = messages.iqcInboundLot.queue;

const inbound = (overrides: Partial<InspectionRequestForward>): InspectionRequestForward => ({
  ...waitingRequest,
  targetTypeCode: 'INBOUND_LOT' as InspectionRequestForward['targetTypeCode'],
  lotId: undefined,
  inboundLotId: 7001,
  inboundLotNo: 'IL-20991231-0003',
  lotCount: 3,
  targetQty: 3000,
  uomId: 10,
  overallJudgmentCode: undefined,
  confirmedAt: undefined,
  previewJudgmentCode: null,
  splitFromInboundLotNo: null,
  receivedAt: '2099-12-31T01:40:00Z',
  ...overrides,
});

const itemNames: ItemNameLookup = {
  labelOf: () => 'SAMPLE-ITEM-ZZ · 합성 품목 하',
  partsOf: () => ({ code: 'SAMPLE-ITEM-ZZ', name: '합성 품목 하' }),
};
const lotNumbers: NameLookup = {
  labelOf: (id) => (id === null || id === undefined ? '—' : 'SAMPLE-LOT|Q|0042'),
};
const suppliers: NameLookup = { labelOf: () => '(주)합성공급' };

const uomFetch = createStubFetch([
  {
    match: (r) => new URL(r.url).pathname === '/mdm/uoms',
    respond: () =>
      jsonResponse({
        items: [{ uomId: 10, uomCode: 'EA' }],
        page: { page: 1, size: 200, total: 1 },
      }),
  },
]);

const renderRows = (items: InspectionRequestForward[]) =>
  renderWithProviders(
    <QueueTable
      rows={items.map(toInspectionQueueRow)}
      itemNames={itemNames}
      lotNumbers={lotNumbers}
      suppliers={suppliers}
      selectedId={null}
      onSelect={() => undefined}
      empty={<p>{t.empty}</p>}
    />,
    { fetch: uomFetch },
  );

/* 의뢰번호 칸은 없다(사용자 지시 2026-11-30) — 줄은 여는 단추의 접근 이름(의뢰번호를 담는다)으로 찾는다. */
const rowOf = (requestNo: string): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(requestNo) }).closest('tr') as HTMLElement;

describe('W-01-01 대기열 입하 LOT 행', () => {
  it('US3-1 입하 LOT 줄이 자재 관리 LOT 수 · 합계 · 상태를 보인다 — 입하 LOT 번호 칸은 없다', async () => {
    renderRows([inbound({})]);

    const table = screen.getByRole('table');
    expect(within(table).getByText(ti.columns.lotCount)).toBeInTheDocument();
    expect(within(table).getByText(ti.columns.overallJudgment)).toBeInTheDocument();

    /* 입하 LOT 번호 · 의뢰번호 칸은 뺐다(사용자 지시 2026-11-30) — 번호는 상세가 보인다. */
    expect(within(table).queryByText(/IL-20991231-0003/)).not.toBeInTheDocument();
    expect(within(table).queryByText(t.columns.lotId)).not.toBeInTheDocument();
    expect(within(table).queryByText(t.columns.inspectionRequestNo)).not.toBeInTheDocument();

    /* 「3개 · 3,000 EA」 한 줄(omf-all-around#274). */
    const lotCountCell = table.querySelector('.iqc-inbound-queue-one');
    await waitFor(() => {
      expect(lotCountCell).toHaveTextContent(`${ti.lotCount(3)} · 3,000 EA`);
    });

    expect(within(table).getByText(ti.status.REQUESTED)).toBeInTheDocument();
    /* 표 위 안내 · 표 아래 건수 줄은 없다(omf-all-around#274). */
    expect(document.querySelector('.iqc-inbound-queue-hint')).toBeNull();
    expect(document.querySelector('.iqc-inbound-queue-counts')).toBeNull();
  });

  it('분리로 생긴 입하 LOT 도 칸 아래에 줄을 더 세우지 않는다(사용자 지시 2026-11-30 — 칸 값은 한 줄)', () => {
    renderRows([inbound({ splitFromInboundLotNo: 'IL-20991230-0017' })]);

    expect(screen.queryByText(/0017/)).not.toBeInTheDocument();
  });

  it('US3-1 종합 판정 — 확정이면 칩, 확정 전이면 미리 보기, 결과가 없으면 「—」', () => {
    renderRows([
      inbound({
        inspectionRequestId: 1,
        inspectionRequestNo: 'IR-T-1',
        inboundLotNo: 'IL-20991231-0001',
        statusCode: 'COMPLETED',
        confirmedAt: '2099-12-31T03:00:00Z',
        overallJudgmentCode: 'ACCEPTED',
      }),
      inbound({
        inspectionRequestId: 2,
        inspectionRequestNo: 'IR-T-2',
        inboundLotNo: 'IL-20991231-0002',
        statusCode: 'IN_PROGRESS',
        previewJudgmentCode: 'REJECTED',
      }),
      inbound({
        inspectionRequestId: 3,
        inspectionRequestNo: 'IR-T-3',
        inboundLotNo: 'IL-20991231-0003',
      }),
    ]);

    const judgment = messages.partsIqcInspection.judgment;

    const confirmed = within(rowOf('IR-T-1'));
    expect(confirmed.getByText(judgment.ACCEPTED ?? '')).toBeInTheDocument();
    expect(confirmed.getByText(ti.status.CONFIRMED)).toBeInTheDocument();

    const previewed = within(rowOf('IR-T-2'));
    /* 확정 전 예상 판정은 보이지 않는다(사용자 지시 2026-11-16 · #274). */
    expect(previewed.getByText('—')).toBeInTheDocument();
    expect(previewed.queryByText(judgment.REJECTED ?? '')).toBeNull();
    expect(previewed.getByText(ti.status.IN_PROGRESS)).toBeInTheDocument();

    const empty = within(rowOf('IR-T-3'));
    expect(empty.getByText('—')).toBeInTheDocument();
    expect(empty.getByText(ti.status.REQUESTED)).toBeInTheDocument();
  });

  it('US3-1 이전 데이터(대상 LOT) 줄이 섞여 있으면 LOT 번호 칸 없이 새 칸은 「—」다', () => {
    renderRows([inbound({ inspectionRequestNo: 'IR-T-9' }), waitingRequest]);

    const legacy = within(rowOf('IR-2026-0001'));
    expect(legacy.queryByTitle('SAMPLE-LOT|Q|0042')).not.toBeInTheDocument();
    expect(legacy.getAllByText('—')).toHaveLength(2);
    expect(legacy.getByText(messages.oqcInspection.status.requested)).toBeInTheDocument();
  });

  it('이전 데이터 줄만 있으면 지금 대기열 그대로다 — 새 칸이 서지 않는다', () => {
    renderRows([waitingRequest]);

    const table = screen.getByRole('table');
    expect(within(table).getByText(t.columns.lotId)).toBeInTheDocument();
    expect(within(table).queryByText(ti.columns.lotCount)).not.toBeInTheDocument();
    expect(within(table).queryByText(ti.columns.overallJudgment)).not.toBeInTheDocument();
    expect(within(table).getByTitle('SAMPLE-LOT|Q|0042')).toBeInTheDocument();
  });
});
