import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { type XrfForm, type XrfPart } from './xrf';
import type { XrfReports } from './xrf-report';
import { XrfSection } from './xrf-section';

const t = messages.partsIqcInspection.xrf;

const parts: XrfPart[] = [
  {
    itemId: 1,
    name: 'RoHS XRF ① 핀',
    materialName: 'BRASS-ZINC',
    elements: [
      { elementCode: 'Cr', upperLimitPpm: 700 },
      { elementCode: 'Cd', upperLimitPpm: 70 },
    ],
  },
  {
    itemId: 2,
    name: 'RoHS XRF ② 몸체',
    materialName: 'PE',
    elements: [{ elementCode: 'Cl', upperLimitPpm: 900 }],
  },
];

const Harness = ({ initial = {}, reports }: { initial?: XrfForm; reports?: XrfReports }) => {
  const [form, setForm] = useState<XrfForm>(initial);
  return (
    <XrfSection parts={parts} form={form} disabled={false} onChange={setForm} reports={reports} />
  );
};

const reportsOf = (ready: boolean): XrfReports => ({
  ready,
  fileNameOf: (id) => (id === 3001 ? 'XRF_PIN-1.pdf' : null),
  upload: vi.fn(() => Promise.resolve(3001)),
  open: vi.fn(() => Promise.resolve(true)),
});

const pinTitle = 'RoHS XRF ① 핀';

describe('XrfSection', () => {
  it('uploads a report for one part and links it to that part only', async () => {
    const reports = reportsOf(true);
    render(<Harness reports={reports} />);
    const pin = screen.getByRole('group', { name: pinTitle });
    const file = new File(['%PDF'], 'XRF_PIN-1.pdf', { type: 'application/pdf' });

    fireEvent.change(within(pin).getByLabelText(t.reportPick(pinTitle)), {
      target: { files: [file] },
    });

    expect(await within(pin).findByRole('button', { name: 'XRF_PIN-1.pdf' })).toBeInTheDocument();
    expect(reports.upload).toHaveBeenCalledWith(file);
    const body = screen.getByRole('group', { name: 'RoHS XRF ② 몸체' });
    expect(within(body).getByRole('button', { name: t.reportUpload })).toBeEnabled();

    await userEvent.click(within(pin).getByRole('button', { name: t.reportRemove(pinTitle) }));
    await waitFor(() => {
      expect(within(pin).getByRole('button', { name: t.reportUpload })).toBeEnabled();
    });
  });
});
