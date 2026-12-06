import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ResultValues } from './result-values';

const t = messages.iqcInboundLot.results.values;

const spec = (id: number, name: string, count: number, over: Record<string, unknown> = {}) => ({
  inspectionItemSpecId: id,
  inspectionPlanVersionId: 9,
  sequenceNo: id,
  inspectionItemCode: `TST-ITEM-${String(id)}`,
  inspectionItemName: name,
  dataTypeCode: 'NUMERIC',
  measurementCount: count,
  requiredFlag: true,
  automaticJudgment: true,
  ...over,
});

const measured = (itemId: number, sampleNo: number, value: number, judgment = 'ACCEPTED') => ({
  inspectionMeasurementId: itemId * 10 + sampleNo,
  inspectionItemSpecId: itemId,
  sampleNo,
  numericValue: value,
  judgmentCode: judgment,
  measuredAt: '2099-11-11T01:00:00Z',
});

const mount = () =>
  renderWithProviders(
    <ResultValues
      inspectionResultId={702}
      seqNo={2}
      uomId={1}
      specs={[
        spec(1, '합성 치수 A', 2, { targetValue: 6.76, lowerLimit: 6.66, upperLimit: 6.86 }),
        spec(2, '합성 치수 B', 3),
        spec(3, '합성 치수 C', 1),
        spec(4, '합성 외관', 1),
      ]}
      defectCodes={[{ defectCodeId: 51, defectName: '합성 긁힘' }]}
    />,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname.endsWith('/measurements'),
          respond: () =>
            jsonResponse({
              items: [
                measured(1, 1, 6.75),
                measured(1, 2, 6.77),
                measured(2, 1, 1.1),
                measured(3, 1, 9.9, 'REJECTED'),
              ],
              page: { page: 1, size: 200, totalItems: 4, totalPages: 1 },
            }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/quality/defect-records',
          respond: () =>
            jsonResponse({
              items: [{ defectRecordId: 1, defectCodeId: 51, defectQty: 3 }],
              page: { page: 1, size: 20, totalItems: 1, totalPages: 1 },
            }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/quality/inspection-results/702',
          respond: () => jsonResponse({ inspectionResultId: 702, remarks: '합성 비고' }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/mdm/uoms',
          respond: () =>
            jsonResponse({
              items: [{ uomId: 1, uomCode: 'EA', uomName: 'EA' }],
              page: { page: 1, size: 200, totalItems: 1, totalPages: 1 },
            }),
        },
      ]),
    },
  );

describe('검사 결과 입력 값 — dx-vina IQC 치수 측정 표 짜임(사용자 지시 2026-12-07)', () => {
  it('재지 않은 항목도 줄로 두고, 번호 칸 · 판정 칸이 줄의 형편을 말한다', async () => {
    mount();

    const table = await screen.findByRole('table', { name: t.caption(2) });
    expect(screen.getByText(t.filled(3, 4))).toBeInTheDocument();
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);

    /* 다 잼 — OK, 규격 두 층. */
    expect(within(rows[0] as HTMLElement).getByTitle(t.state.done)).toHaveTextContent('1');
    expect(rows[0]).toHaveTextContent('6.76 ±0.1');
    expect(rows[0]).toHaveTextContent('6.66 ~ 6.86');
    expect(rows[0]).toHaveTextContent(t.ok);
    /* 덜 잼 — 잰 수/시료 수. */
    expect(within(rows[1] as HTMLElement).getByTitle(t.state.wait)).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent(t.partial(1, 3));
    /* 규격 밖 — NG. */
    expect(within(rows[2] as HTMLElement).getByTitle(t.state.err)).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent(t.ng);
    /* 안 잼 — 「-」. */
    expect(within(rows[3] as HTMLElement).getByTitle(t.state.empty)).toBeInTheDocument();

    expect(await screen.findByText(t.defect('합성 긁힘', '3 EA'))).toBeInTheDocument();
    expect(await screen.findByText('합성 비고')).toBeInTheDocument();
  });
});
