import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { withXrfReading, type XrfForm, type XrfPart } from './xrf';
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

const Harness = ({ initial = {} }: { initial?: XrfForm }) => {
  const [form, setForm] = useState<XrfForm>(initial);
  return <XrfSection parts={parts} form={form} disabled={false} onChange={setForm} />;
};

const pinTitle = 'RoHS XRF ① 핀';

describe('XrfSection', () => {
  it('draws nothing when the plan has no XRF parts', () => {
    const { container } = render(
      <XrfSection parts={[]} form={{}} disabled={false} onChange={() => undefined} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one block per part with its elements and limits', () => {
    render(<Harness />);
    const pin = screen.getByRole('group', { name: pinTitle });
    expect(within(pin).getByText(t.material('BRASS-ZINC'))).toBeInTheDocument();
    expect(within(pin).getByRole('rowheader', { name: 'Cr' })).toBeInTheDocument();
    expect(within(pin).getByText(t.limitValue(70))).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'RoHS XRF ② 몸체' })).toBeInTheDocument();
    expect(screen.getByText(t.progress(0, 2, 0))).toBeInTheDocument();
  });

  it('judges a typed content against the element limit', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const cd = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cd') });
    await user.type(cd, '70.5');
    expect(cd).toHaveAttribute('aria-invalid', 'true');
    const row = screen.getByRole('row', { name: /Cd/ });
    expect(
      within(row).getByText(messages.partsIqcInspection.judgment.REJECTED ?? '불합격'),
    ).toBeInTheDocument();
    expect(screen.getByText(t.progress(0, 2, 1))).toBeInTheDocument();
  });

  it('marks ND as accepted and locks the content cell', async () => {
    const user = userEvent.setup();
    render(<Harness initial={withXrfReading({}, 1, 'Cr', { text: '42.85' })} />);
    await user.click(screen.getByRole('button', { name: t.ndLabel(pinTitle, 'Cd') }));
    const cd = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cd') });
    expect(cd).toBeDisabled();
    expect(cd).toHaveValue(t.nd);
    expect(screen.getByText(t.progress(1, 2, 0))).toBeInTheDocument();
  });

  it('warns about a content that is not a number', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cr') }), 'abc');
    expect(screen.getByRole('alert')).toHaveTextContent(t.invalid);
  });
});
