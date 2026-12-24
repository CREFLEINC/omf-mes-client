import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NeedTable, type NeedRow } from './need-table';

const n = messages.materialInputScan.needs;

const needRow = (overrides: Partial<NeedRow> = {}): NeedRow => ({
  itemId: 1,
  itemCode: 'SYN-RM-01',
  itemName: '합성 자재',
  basis: 'issued',
  given: { kind: 'sum', qty: 25, uom: 'KG' },
  used: { kind: 'sum', qty: 25, uom: 'KG' },
  left: { kind: 'sum', qty: 0, uom: 'KG' },
  isOpen: false,
  isIssueWaiting: false,
  ...overrides,
});

describe('NeedTable', () => {
  it('출고 수량을 알면 투입 완료를 알린다', () => {
    render(<NeedTable rows={[needRow()]} isEmptyKnown />);

    expect(screen.getByText(n.summary(1, 0))).toBeInTheDocument();
  });

  it('출고 수량을 모르면 투입 완료라고 알리지 않는다', () => {
    render(
      <NeedTable
        rows={[needRow({ given: { kind: 'none' }, left: { kind: 'none' } })]}
        isEmptyKnown={false}
      />,
    );

    expect(screen.getByText('합성 자재')).toBeInTheDocument();
    expect(screen.queryByText(n.summary(1, 0))).toBeNull();
  });

  it('아직 출고되지 않은 자재만 있어도 미완료 건수를 알린다', () => {
    render(
      <NeedTable
        rows={[needRow({ given: { kind: 'none' }, isOpen: true, isIssueWaiting: true })]}
        isEmptyKnown
      />,
    );

    expect(screen.getByText(n.summary(1, 1))).toBeInTheDocument();
  });

  it('소요를 모르면 출고 열로 보인다', () => {
    render(<NeedTable rows={[needRow()]} isEmptyKnown />);

    expect(screen.getByRole('columnheader', { name: n.given })).toBeInTheDocument();
    expect(screen.queryByText(n.issuedOnly('25 KG'))).toBeNull();
  });

  it('소요 열에서 출고 기준인 품목은 출고 수량임을 밝힌다', () => {
    render(
      <NeedTable
        rows={[
          needRow({ basis: 'required', given: { kind: 'sum', qty: 20, uom: 'KG' } }),
          needRow({ itemId: 2, itemCode: 'SYN-RM-02' }),
        ]}
        isEmptyKnown
      />,
    );

    expect(screen.getByRole('columnheader', { name: n.required })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: n.given })).toBeNull();
    expect(screen.getByRole('cell', { name: '20 KG' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: n.issuedOnly('25 KG') })).toBeInTheDocument();
  });
});
