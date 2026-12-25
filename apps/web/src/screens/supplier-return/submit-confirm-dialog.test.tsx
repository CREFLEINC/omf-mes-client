import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PARTNER_LABEL } from './fixtures';
import { SubmitConfirmDialog, type SubmitSummary } from './submit-confirm-dialog';

const t = messages.supplierReturn;

const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const LOT_LABEL = 'LOT-2026-900010';

const SUMMARY: SubmitSummary = {
  supplierName: PARTNER_LABEL,
  issueTypeName: 'SAMPLE_ISSUE_TYPE_A',
  sourceDocumentTypeName: '입고 전표',
  destinationTypeName: '거래처',
  reasonName: 'SAMPLE_REASON_A',
  issuedAt: '2026-08-06 09:12',
  businessDate: '2026-08-06',
  replacementExpected: false,
  sendToErp: true,
  remarks: '',
  lines: [{ ordinal: 1, item: ITEM_LABEL, lot: LOT_LABEL, qty: '30 SAMPLE-EA' }],
  hasUnknownOnHand: false,
};

const renderDialog = (overrides: Partial<SubmitSummary> = {}) => {
  const onConfirm = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();

  const rendered = render(
    <SubmitConfirmDialog
      summary={{ ...SUMMARY, ...overrides }}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );

  return { ...rendered, onConfirm, onClose, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('SubmitConfirmDialog — 반품 처리 확인', () => {
  it('공급사·코드 넷·출고 일시·영업일·두 토글을 밝힌다', () => {
    renderDialog();

    const body = dialog();

    expect(body).toHaveTextContent(PARTNER_LABEL);
    expect(body).toHaveTextContent('SAMPLE_ISSUE_TYPE_A');
    expect(body).toHaveTextContent('입고 전표');
    expect(body).toHaveTextContent('거래처');
    expect(body).toHaveTextContent('SAMPLE_REASON_A');
    expect(body).toHaveTextContent('2026-08-06 09:12');
    expect(within(body).getByText(t.fields.replacementExpected)).toBeInTheDocument();
    expect(within(body).getByText(t.fields.sendToErp)).toBeInTheDocument();
  });

  it('반품 대상 건수와 줄별 품목·LOT·반품 수량을 보인다', () => {
    renderDialog({
      lines: [
        { ordinal: 1, item: ITEM_LABEL, lot: LOT_LABEL, qty: '30 SAMPLE-EA' },
        { ordinal: 2, item: '알 수 없음', lot: 'LOT-2026-900011', qty: '5 SAMPLE-EA' },
      ],
    });

    const body = dialog();

    expect(within(body).getByText(t.dialog.targetHead(2))).toBeInTheDocument();
    const lines = [...(body.querySelector('.info-facts')?.querySelectorAll('dl') ?? [])];
    expect(lines[0]).toHaveTextContent(ITEM_LABEL);
    expect(lines[0]).toHaveTextContent(LOT_LABEL);
    expect(lines[0]).toHaveTextContent(`${t.dialog.returnQty}30 SAMPLE-EA`);
    expect(lines[1]).toHaveTextContent('LOT-2026-900011');
    expect(lines[1]).toHaveTextContent('5 SAMPLE-EA');
  });

  it('재고 차감·등록과 전기의 결합·이 화면에 되돌릴 수단이 없음을 밝힌다', () => {
    renderDialog();

    const body = dialog();

    expect(within(body).getByText(t.dialog.submitEffects)).toBeInTheDocument();
    expect(within(body).getByText(t.dialog.submitCancelable)).toBeInTheDocument();
    expect(body.textContent ?? '').not.toContain('계약에 취소');
  });

  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(dialog());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('두 버튼이 무엇을 하는지 이름으로 밝힌다', async () => {
    const { onConfirm, onClose, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.actions.confirmSubmit }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
