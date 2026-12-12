import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { goodsReceipt, INTERNAL_IDS } from './fixtures';
import { ReceiptSummaryPane } from './receipt-summary-pane';

const t = messages.supplierReturn;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';

describe('ReceiptSummaryPane', () => {
  it('고른 전표의 다섯 값을 밝힌다', () => {
    render(<ReceiptSummaryPane receipt={goodsReceipt()} warehouseName={WAREHOUSE_LABEL} />);

    const pane = screen.getByRole('group', { name: t.summary.label });

    expect(pane).toHaveTextContent('GR-2026-900001');
    expect(pane).toHaveTextContent(WAREHOUSE_LABEL);
    expect(pane).toHaveTextContent('2026-08-06 07:12');
    expect(pane).toHaveTextContent('SAMPLE_GR_TYPE_A');
    expect(pane).toHaveTextContent('SAMPLE_GR_STATUS_A');
  });

  it('다섯 값에 라벨이 붙는다', () => {
    render(<ReceiptSummaryPane receipt={goodsReceipt()} warehouseName={WAREHOUSE_LABEL} />);

    for (const label of [
      t.summary.goodsReceiptNo,
      t.summary.warehouse,
      t.summary.receiptDatetime,
      t.summary.receiptType,
      t.summary.status,
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('내부 번호를 내지 않는다', () => {
    const { container } = render(
      <ReceiptSummaryPane receipt={goodsReceipt()} warehouseName={WAREHOUSE_LABEL} />,
    );

    expect(container.textContent ?? '').toContain(WAREHOUSE_LABEL);

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('이름을 못 푼 갈래의 문구를 그대로 낸다', () => {
    render(<ReceiptSummaryPane receipt={goodsReceipt()} warehouseName={t.values.unknown} />);

    expect(screen.getByRole('group', { name: t.summary.label })).toHaveTextContent(
      t.values.unknown,
    );
  });
});
