import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { MeasurementSection } from './measurement-section';

const tXrf = messages.partsIqcInspection.xrf;

const judgments: LookupSource = {
  entries: [
    { value: 'ACCEPTED', label: '합격', isActive: true },
    { value: 'REJECTED', label: '불합격', isActive: true },
  ],
  isError: false,
  isLoading: false,
};

const element = (code: string, judgmentCode: string, contentPpm?: number) => ({
  elementCode: code,
  notDetected: contentPpm === undefined,
  limitPpm: 700,
  judgmentCode,
  ...(contentPpm === undefined ? {} : { contentPpm }),
});

const xrfRow = (id: number, itemId: number, judgmentCode: string, elements: unknown[]) => ({
  inspectionMeasurementId: id,
  inspectionItemSpecId: itemId,
  sampleNo: 1,
  judgmentCode,
  measuredAt: '2026-12-16T05:20:00Z',
  xrf: { sampleName: `PIN-${String(itemId)}`, elements },
});

const items = [
  xrfRow(1, 11, 'REJECTED', [element('Cr', 'ACCEPTED', 42.85), element('Pb', 'REJECTED', 812)]),
  xrfRow(2, 12, 'ACCEPTED', [element('Cr', 'ACCEPTED'), element('Pb', 'ACCEPTED', 18.2)]),
];

describe('MeasurementSection XRF', () => {
  it('shows the exceeded elements or 「기준 이내」 and the element values below the table', async () => {
    renderWithProviders(
      <MeasurementSection
        inspectionResultId={701}
        itemNames={
          new Map([
            [11, 'RoHS XRF ① 핀'],
            [12, 'RoHS XRF ② 몸체'],
          ])
        }
        judgmentSource={judgments}
      />,
      {
        fetch: createStubFetch([
          {
            match: (request) =>
              new URL(request.url).pathname === '/quality/inspection-results/701/measurements',
            respond: () =>
              jsonResponse({ items, page: { page: 1, size: 50, total: 2, totalItems: 2 } }),
          },
        ]),
      },
    );

    const table = await screen.findByRole('table', {
      name: messages.inspectionResultInsights.measurement.caption,
    });
    const pinRow = within(table).getByRole('row', { name: /① 핀/ });
    expect(within(pinRow).getByText(tXrf.exceededValue('Pb', 812))).toBeInTheDocument();
    const bodyRow = within(table).getByRole('row', { name: /② 몸체/ });
    expect(within(bodyRow).getByText(tXrf.within)).toBeInTheDocument();

    const pin = await screen.findByRole('group', { name: 'RoHS XRF ① 핀' });
    const values = within(pin).getByRole('table', { name: tXrf.partValues('RoHS XRF ① 핀') });
    expect(within(values).getByText('812')).toHaveClass('is-ng');
    expect(within(pin).getByText('PIN-11')).toBeInTheDocument();
  });
});
