import { WebItemTable } from './web-item-table';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import type { MeasurementDrafts } from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { EMPTY_QUANTITY_DRAFT, type QuantityDraft } from '../pqc-inspection/quantity-draft';

import { autoJudgmentOf, PqcWebSteps, remainingAcceptedOf } from './web-steps';

const t = messages.pqcInspectionRegister.web;

const Harness = ({
  initialJudgment = '',
  rows = [],
  drafts = {},
}: {
  initialJudgment?: string;
  rows?: MeasurementRow[];
  drafts?: MeasurementDrafts;
}) => {
  const [draft, setDraft] = useState<QuantityDraft>(EMPTY_QUANTITY_DRAFT);
  const [judgment, setJudgment] = useState(initialJudgment);
  return (
    <>
      <output aria-label="판정 값">{judgment}</output>
      <PqcWebSteps
        rows={rows}
        drafts={drafts}
        onValueChange={() => undefined}
        onItemJudgmentChange={() => undefined}
        itemJudgmentOptions={[]}
        uomCodeOf={() => null}
        itemsLoading={false}
        inspectionPlanVersionId={null}
        inspectedQty={10}
        inspectionRound={null}
        uomCode="EA"
        draft={draft}
        onChange={setDraft}
        fieldErrors={{}}
        showErrors={false}
        judgmentOptions={[
          { value: 'ACCEPTED', label: '합격' },
          { value: 'REJECTED', label: '불합격' },
        ]}
        judgment={judgment}
        onJudgmentChange={setJudgment}
        isLocked={false}
      />
    </>
  );
};

const judgmentValue = () => screen.getByLabelText('판정 값');

describe('PqcWebSteps 자동 판정', () => {
  it('수량으로 판정을 채우고, 근거가 사라지면 비운다', async () => {
    render(<Harness />);

    await userEvent.type(screen.getByLabelText(t.quantity.accepted), '10');
    expect(judgmentValue()).toHaveTextContent('ACCEPTED');

    await userEvent.type(screen.getByLabelText(t.quantity.rejected), '1');
    expect(judgmentValue()).toHaveTextContent('REJECTED');

    await userEvent.clear(screen.getByLabelText(t.quantity.rejected));
    await userEvent.clear(screen.getByLabelText(t.quantity.accepted));
    expect(judgmentValue()).toHaveTextContent(/^$/);
  });

  it('저장돼 되살린 판정은 수량을 고쳐도 바꾸지 않는다', async () => {
    render(<Harness initialJudgment="ACCEPTED" />);

    await userEvent.type(screen.getByLabelText(t.quantity.rejected), '1');
    expect(judgmentValue()).toHaveTextContent('ACCEPTED');
  });
});

const draft = (accepted: string, rejected: string, held: string) => ({ accepted, rejected, held });

describe('PqcWebSteps 종합 판정 칸', () => {
  it('종합 판정은 받은 판정 목록을 단추 묶음으로 그린다', () => {
    render(<Harness />);

    const group = screen.getByRole('group', { name: t.judgmentBox });
    expect(within(group).getAllByRole('button').length).toBeGreaterThan(1);
    expect(screen.queryByRole('combobox', { name: t.judgmentBox })).toBeNull();
  });
});

describe('remainingAcceptedOf (PQC)', () => {
  it.each([
    [draft('100', '3', '2'), '95'],
    [draft('100', '', ''), '100'],
    [draft('100', '90', '20'), '0'],
    [draft('100', 'x', ''), null],
  ])('검사 수량 100 · %o → %s', (quantities, expected) => {
    expect(remainingAcceptedOf(quantities, 100)).toBe(expected);
  });
});

describe('autoJudgmentOf (PQC)', () => {
  it.each([
    [draft('100', '', ''), 'ACCEPTED'],
    [draft('100', '0', '0'), 'ACCEPTED'],
    [draft('99', '1', '0'), 'REJECTED'],
    [draft('50', '1', '0'), 'REJECTED'],
    [draft('99', '0', '1'), null],
    [draft('99', '', ''), null],
    [draft('x', '', ''), null],
  ])('검사 수량 100 · %o → %s', (quantities, expected) => {
    expect(autoJudgmentOf(quantities, 100)).toBe(expected);
  });
});

const row = (key: string, specId: number, sampleNo: number, name: string): MeasurementRow =>
  ({
    key,
    inspectionItemSpecId: specId,
    displayNo: specId,
    itemName: name,
    itemCode: `TST-${String(specId)}`,
    dataTypeCode: 'BOOLEAN',
    automaticJudgment: false,
    sampleNo,
    sampleCount: 2,
    required: true,
    spec: {},
    measured: null,
  }) as unknown as MeasurementRow;

describe('PqcWebSteps 자동 판정 옆 「불량 항목」 (#504)', () => {
  it('불합격량이 아니라 NG 가 있는 검사 항목 수를 센다 — 한 항목의 NG 시료 둘은 1', () => {
    const ng = { judgment: 'REJECTED', value: '', judgmentByPerson: true };
    const ok = { judgment: 'ACCEPTED', value: '', judgmentByPerson: true };
    render(
      <Harness
        rows={[row('a1', 1, 1, '외관'), row('a2', 1, 2, '외관'), row('b1', 2, 1, '중량')]}
        drafts={{ a1: ng, a2: ng, b1: ok }}
      />,
    );

    expect(
      screen.getByText(messages.partsIqcInspection.verdict.defectItems(1)),
    ).toBeInTheDocument();
  });
});


it('공정·출하 검사 표에서도 엑셀 여러 행의 값을 한 번에 전달한다', () => {
  let pasted: MeasurementDrafts = {};
  render(<WebItemTable rows={[{ ...row('a', 1, 1, '외경'), dataTypeCode: 'NUMERIC' }, { ...row('b', 2, 1, '내경'), dataTypeCode: 'NUMERIC' }]}
    drafts={{}} onValueChange={() => undefined} onJudgmentChange={() => undefined}
    onPasteDrafts={(next) => { pasted = next; }} judgmentOptions={[]} uomCodeOf={() => null}
    isLoading={false} isLocked={false} />);
  fireEvent.paste(screen.getByRole('textbox', { name: t.items.valueLabel('외경', 1) }), { clipboardData: { getData: () => '1\n2\n' } });
  expect(pasted['a']?.value).toBe('1');
  expect(pasted['b']?.value).toBe('2');
});
