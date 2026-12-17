import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ResultValues, distributionOf, orderSpecs } from './result-values';

const t = messages.iqcInboundLot.results.values;

const spec = (id: number, name: string, count: number, over: Record<string, unknown> = {}) => ({
  xrfMaterialId: null,
  xrfMaterialCode: null,
  xrfMaterialName: null,
  xrfLimits: null,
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
    for (const text of [
      t.summary.done(1),
      t.summary.err(1),
      t.summary.wait(1),
      t.summary.empty(1),
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);

    expect(within(rows[0] as HTMLElement).getByTitle(t.state.done)).toHaveTextContent('1');
    expect(rows[0]).toHaveTextContent('6.76 ±0.1');
    expect(rows[0]).toHaveTextContent('6.66 ~ 6.86');
    expect(rows[0]).toHaveTextContent(t.accepted);
    expect(within(rows[1] as HTMLElement).getByTitle(t.state.wait)).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent(t.partial(1, 3));
    expect(within(rows[2] as HTMLElement).getByTitle(t.state.err)).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent(t.rejected);
    expect(within(rows[3] as HTMLElement).getByTitle(t.state.empty)).toBeInTheDocument();

    expect(await screen.findByText(t.defect('합성 긁힘', '3 EA'))).toBeInTheDocument();
    expect(await screen.findByText('합성 비고')).toBeInTheDocument();
  });

  it('분포 막대(시안 B) — 하한 · 상한이 있으면 띠 20~80%, 한쪽만 있으면 그쪽 끝까지, 한계가 없거나 숫자가 아니면 없음', () => {
    const both = distributionOf(
      spec(1, '합성 치수', 3, { targetValue: 6.76, lowerLimit: 6.66, upperLimit: 6.86 }) as never,
      [measured(1, 1, 6.76), measured(1, 2, 7.5, 'REJECTED')] as never,
    );
    expect(both?.band).toEqual({ start: 20, end: 80 });
    expect(both?.nominal).toBeCloseTo(50);
    expect(both?.dots[0]?.at).toBeCloseTo(50);
    expect(both?.dots[1]).toEqual({ at: 98, ng: true });

    const upperOnly = distributionOf(
      spec(2, '합성 평탄도', 1, { upperLimit: 0.5 }) as never,
      [measured(2, 1, 0.2)] as never,
    );
    expect(upperOnly?.band).toEqual({ start: 0, end: 80 });
    expect(upperOnly?.dots[0]?.at).toBeCloseTo(20);

    expect(distributionOf(spec(3, '합성 치수', 1) as never, [] as never)).toBeNull();
    expect(
      distributionOf(
        spec(4, '합성 외관', 1, { dataTypeCode: 'BOOLEAN', upperLimit: 1 }) as never,
        [] as never,
      ),
    ).toBeNull();
  });
});

describe('orderSpecs (#503)', () => {
  const specs = [
    spec(3, '라벨', 1, { dataTypeCode: 'BOOLEAN' }),
    spec(1, '외관', 1, { dataTypeCode: 'BOOLEAN' }),
    spec(2, '중량', 1),
  ] as never[];
  const names = (list: { inspectionItemName: string }[]) => list.map((s) => s.inspectionItemName);

  it('기본은 기준서 순번 순 — 수동 검사 화면 그대로', () => {
    expect(names(orderSpecs(specs, false))).toEqual(['외관', '중량', '라벨']);
  });

  it('inputOrder 면 입력 창처럼 숫자 측정 항목 먼저, 각 묶음은 순번 순', () => {
    expect(names(orderSpecs(specs, true))).toEqual(['중량', '외관', '라벨']);
  });
});

describe('검사 결과 탭 XRF 구역', () => {
  const xrfSpec = spec(5, 'RoHS XRF ① 핀', 1, {
    dataTypeCode: 'XRF',
    xrfMaterialName: 'BRASS-ZINC',
    xrfLimits: [
      { elementCode: 'Cr', upperLimitPpm: 700 },
      { elementCode: 'Pb', upperLimitPpm: 700 },
      { elementCode: 'Cd', upperLimitPpm: 70 },
    ],
  });

  const mountXrf = () =>
    renderWithProviders(
      <ResultValues
        inspectionResultId={703}
        seqNo={1}
        uomId={1}
        specs={[spec(1, '합성 치수 A', 1), xrfSpec]}
        defectCodes={[]}
        inputOrder
      />,
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname.endsWith('/measurements'),
            respond: () =>
              jsonResponse({
                items: [
                  measured(1, 1, 6.75),
                  {
                    inspectionMeasurementId: 51,
                    inspectionItemSpecId: 5,
                    sampleNo: 1,
                    judgmentCode: 'REJECTED',
                    measuredAt: '2099-11-11T05:20:00Z',
                    xrf: {
                      sampleName: 'PIN-1',
                      attachmentId: 3001,
                      elements: [
                        {
                          elementCode: 'Cr',
                          contentPpm: 42.85,
                          notDetected: false,
                          limitPpm: 700,
                          judgmentCode: 'ACCEPTED',
                        },
                        {
                          elementCode: 'Pb',
                          contentPpm: 812,
                          notDetected: false,
                          limitPpm: 700,
                          judgmentCode: 'REJECTED',
                        },
                        {
                          elementCode: 'Cd',
                          notDetected: true,
                          limitPpm: 70,
                          judgmentCode: 'ACCEPTED',
                        },
                      ],
                    },
                  },
                ],
                page: { page: 1, size: 500, totalItems: 2, totalPages: 1 },
              }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/app/attachments',
            respond: () =>
              jsonResponse({
                items: [{ attachmentId: 3001, fileName: 'XRF_PIN-1.pdf' }],
                page: { page: 1, size: 20, totalItems: 1, totalPages: 1 },
              }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/quality/defect-records',
            respond: () =>
              jsonResponse({
                items: [],
                page: { page: 1, size: 20, totalItems: 0, totalPages: 0 },
              }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/quality/inspection-results/703',
            respond: () => jsonResponse({ inspectionResultId: 703, remarks: '' }),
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

  it('XRF 줄은 측정값 표에서 빠지고 표 아래 부위별 원소 값으로 보인다', async () => {
    mountXrf();
    const table = await screen.findByRole('table', { name: t.caption(1) });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).queryByText('#5')).not.toBeInTheDocument();

    const tx = messages.partsIqcInspection.xrf;
    const pin = screen.getByRole('group', { name: 'RoHS XRF ① 핀' });
    expect(within(pin).getByText(tx.material('BRASS-ZINC'))).toBeInTheDocument();
    expect(within(pin).getByText('PIN-1')).toBeInTheDocument();
    const values = within(pin).getByRole('table', { name: tx.partValues('RoHS XRF ① 핀') });
    const pb = within(values).getByRole('row', { name: /Pb/ });
    expect(within(pb).getByText('812')).toHaveClass('is-ng');
    expect(within(pb).getByText(messages.partsIqcInspection.judgment.REJECTED)).toBeInTheDocument();
    expect(within(values).getByRole('row', { name: /Cd/ })).toHaveTextContent(tx.nd);
    expect(await within(pin).findByRole('button', { name: /XRF_PIN-1\.pdf/ })).toBeInTheDocument();
  });
});
