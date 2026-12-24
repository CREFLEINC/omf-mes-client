import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  SubmitConfirmDialog,
  type SubmitConfirmDialogProps,
  type SubmitSummary,
} from './submit-confirm-dialog';

vi.mock('../../patterns/item-text');

const t = messages.disposalIssue;

const SUMMARY: SubmitSummary = {
  goodsReceiptNo: 'GR-2026-900001',
  warehouseName: 'SAMPLE-WH-01 · 합성 폐기창고 가',
  issueTypeName: 'SAMPLE_GI_TYPE_A',
  sourceDocumentTypeName: 'INBOUND_RECEIPT',
  reasonName: 'SAMPLE_GI_REASON_A',
  issuedAt: '2026-08-11 09:30',
  businessDate: '2026-08-11',
  remarks: '',
  destination: t.values.selfDisposal,
  lines: [
    {
      ordinal: 1,
      itemName: '합성 자재 가',
      itemCode: 'SAMPLE-ITEM-01',
      lot: 'SAMPLE-LOT-0001',
      qty: '10 SAMPLE-UOM-EA',
    },
    {
      ordinal: 2,
      itemName: '합성 자재 나',
      itemCode: 'SAMPLE-ITEM-02',
      lot: 'SAMPLE-LOT-0003',
      qty: '2 SAMPLE-UOM-BX',
    },
  ],
  reason: '불량 판정분 폐기\n\n  입고 검사 부적합 12박스',
  hasUnknownOnHand: false,
};

const renderDialog = (overrides: Partial<SubmitConfirmDialogProps> = {}) =>
  render(
    <SubmitConfirmDialog summary={SUMMARY} onConfirm={vi.fn()} onClose={vi.fn()} {...overrides} />,
  );

describe('SubmitConfirmDialog 창의 규율', () => {
  it('결재 요청을 누르면 알리고, 입력으로 돌아가기를 누르면 닫는다', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    renderDialog({ onConfirm, onClose });
    await user.click(screen.getByRole('button', { name: t.actions.requestApproval }));

    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: t.actions.backToInput }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
