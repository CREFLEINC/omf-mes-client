import { dragInspectionCells } from '../../test/inspection-grid-pointer';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { withXrfReading, type XrfForm, type XrfPart } from './xrf';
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

  it('keeps the report upload off until the result is saved once', () => {
    render(<Harness reports={reportsOf(false)} />);
    const pin = screen.getByRole('group', { name: pinTitle });

    expect(within(pin).getByRole('button', { name: t.reportUpload })).toBeDisabled();
    expect(within(pin).getByText(t.reportAfterDraft)).toBeInTheDocument();
  });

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


describe('XRF 키보드 이동', () => {
  it('방향키와 Enter 로 다음 원소·다음 부위로 이동하고 ND 입력칸은 건너뛴다', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const cr = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cr') });
    const cd = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cd') });
    const cl = screen.getByRole('textbox', { name: t.cell('RoHS XRF ② 몸체', 'Cl') });
    await user.click(cr);
    await user.keyboard('{ArrowDown}');
    expect(cd).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(cl).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(cl).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(cd).toHaveFocus();
    await user.click(screen.getByRole('button', { name: t.ndLabel(pinTitle, 'Cd') }));
    expect(cd).toBeDisabled();
    await user.click(cr);
    await user.keyboard('{Enter}');
    expect(cl).toHaveFocus();
  });
});


it('XRF 에 엑셀 여러 행을 붙여넣으면 다음 부위까지 반영하고 ND 도 판정한다', () => {
  render(<Harness />);
  const cr = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cr') });
  fireEvent.paste(cr, { clipboardData: { getData: () => '10\r\nND\r\n20\r\n' } });
  expect(cr).toHaveValue('10');
  expect(screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cd') })).toHaveValue('ND');
  expect(screen.getByRole('textbox', { name: t.cell('RoHS XRF ② 몸체', 'Cl') })).toHaveValue('20');
});


it('XRF 입력칸을 드래그하고 바로 입력하면 선택한 셀에만 적용한다', () => {
  render(<Harness />);
  const cr = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cr') });
  const cd = screen.getByRole('textbox', { name: t.cell(pinTitle, 'Cd') });
  dragInspectionCells(cr, cd);
  fireEvent.change(cr, { target: { value: 'ND' } });
  expect(cr).toHaveValue('ND');
  expect(cd).toHaveValue('ND');
  expect(screen.getByRole('textbox', { name: t.cell('RoHS XRF ② 몸체', 'Cl') })).toHaveValue('');
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('textbox', { name: '일괄 입력값' })).toBeNull();
});
