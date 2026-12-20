import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NO_BREAK_SPACE } from './approval-progress-pane';
import { INTERNAL_IDS } from './fixtures';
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

describe('SubmitConfirmDialog 보이는 것', () => {
  it('전표·코드·일시를 다시 보인다', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText('GR-2026-900001')).toBeInTheDocument();
    expect(within(dialog).getByText('SAMPLE-WH-01 · 합성 폐기창고 가')).toBeInTheDocument();
    expect(within(dialog).getByText('SAMPLE_GI_TYPE_A')).toBeInTheDocument();
    expect(within(dialog).getByText('INBOUND_RECEIPT')).toBeInTheDocument();
    expect(within(dialog).getByText('SAMPLE_GI_REASON_A')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-08-11 09:30')).toBeInTheDocument();
  });

  it('도착지 한 행을 보인다', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText(t.formFields.disposalPartner)).toBeInTheDocument();
    expect(within(dialog).getByText(t.values.selfDisposal)).toBeInTheDocument();
  });

  it('폐기 거래처를 골랐으면 그 이름이 같은 자리에 선다', () => {
    renderDialog({
      summary: { ...SUMMARY, destination: 'SAMPLE-PARTNER-01 · 합성 폐기업체 가' },
    });

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText(t.formFields.disposalPartner)).toBeInTheDocument();
    expect(within(dialog).getByText('SAMPLE-PARTNER-01 · 합성 폐기업체 가')).toBeInTheDocument();
    expect(within(dialog).queryByText(t.values.selfDisposal)).not.toBeInTheDocument();
  });

  it.each(['폐기 계정', '도착지 유형'])('%s 행이 없다', (label) => {
    renderDialog();

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText(t.formFields.issueType)).toBeInTheDocument();

    expect(within(dialog).queryByText(label)).not.toBeInTheDocument();
  });

  it('영업일이 파생임을 값에서 밝힌다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.businessDateAuto('2026-08-11'))).toBeInTheDocument();
  });

  it('출고 유형 · 원천 문서 유형 · 영업일은 처리 상세 안에 있다', () => {
    const { container } = renderDialog();

    const details = container.ownerDocument.querySelector('details');

    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(details).toHaveTextContent(t.dialog.details);
    expect(details).toHaveTextContent('SAMPLE_GI_TYPE_A');
    expect(details).toHaveTextContent('INBOUND_RECEIPT');
    expect(details).toHaveTextContent(t.dialog.businessDateAuto('2026-08-11'));
  });

  it('출고 정보 상자에 다섯 값을 보인다', () => {
    renderDialog();

    const info = screen.getByRole('region', { name: t.dialog.issueInfo });

    for (const label of [
      t.summary.goodsReceiptNo,
      t.summary.warehouse,
      t.formFields.reason,
      t.dialog.issuedAt,
      t.formFields.disposalPartner,
    ]) {
      expect(within(info).getByText(label)).toBeInTheDocument();
    }
  });

  it('비고는 값이 있을 때만 보인다', () => {
    const { unmount } = renderDialog();

    expect(screen.queryByText(t.formFields.remarks)).not.toBeInTheDocument();
    unmount();

    renderDialog({ summary: { ...SUMMARY, remarks: '합성 비고' } });

    const info = screen.getByRole('region', { name: t.dialog.issueInfo });

    expect(within(info).getByText(t.formFields.remarks)).toBeInTheDocument();
    expect(within(info).getByText('합성 비고')).toBeInTheDocument();
  });

  it('폐기 대상을 줄마다 품목명 · 코드 · LOT · 수량으로 보인다', () => {
    renderDialog();

    const target = screen.getByRole('region', { name: t.dialog.targetHead(2) });
    const rows = within(target).getAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('합성 자재 가')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('SAMPLE-ITEM-01')).toBeInTheDocument();
    expect(
      within(rows[0] as HTMLElement).getByText(`${t.lineTable.lot} SAMPLE-LOT-0001`),
    ).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('10 SAMPLE-UOM-EA')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText('2 SAMPLE-UOM-BX')).toBeInTheDocument();
  });
});

describe('SubmitConfirmDialog 사유', () => {
  it('결재 요청 사유를 한 번만 보인다', () => {
    renderDialog();

    expect(screen.getAllByText('불량 판정분 폐기')).toHaveLength(1);
    expect(screen.queryByText('결재함 목록에는 첫 줄이 표시됩니다.')).not.toBeInTheDocument();
  });

  it('전문의 줄바꿈과 들여쓰기를 살린다', () => {
    renderDialog();

    const reason = screen.getByRole('region', { name: t.dialog.approvalReason });
    const lines = [...reason.querySelectorAll('.di-confirm-reason > p')].map(
      (node) => node.textContent,
    );

    expect(lines).toEqual([
      '불량 판정분 폐기',
      NO_BREAK_SPACE,
      `${NO_BREAK_SPACE.repeat(2)}입고 검사 부적합 12박스`,
    ]);
  });
});

describe('SubmitConfirmDialog 사실', () => {
  it('지금은 재고가 움직이지 않는다고 적는다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.submitEffects)).toBeInTheDocument();
  });

  it('되돌릴 수 없음을 적는다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.submitNoUndo)).toBeInTheDocument();
  });

  it('보유 수량 미확인 줄이 섞였을 때만 그 사실을 적는다', () => {
    const { unmount } = renderDialog();

    expect(screen.queryByText(t.dialog.submitOnHandUnknown)).not.toBeInTheDocument();
    unmount();

    renderDialog({ summary: { ...SUMMARY, hasUnknownOnHand: true } });

    expect(screen.getByText(t.dialog.submitOnHandUnknown)).toBeInTheDocument();
  });
});

describe('SubmitConfirmDialog 창의 규율', () => {
  it('선택칸이 없다', () => {
    renderDialog();

    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });

  it('X 손잡이가 없다', () => {
    renderDialog();

    expect(screen.queryByRole('button', { name: messages.common.close })).not.toBeInTheDocument();
  });

  it('바닥 버튼 둘이 무엇을 하는지 낱말로 말한다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: t.actions.backToInput })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.requestApproval })).toBeInTheDocument();
  });

  it('바닥 버튼의 보이는 글자가 지정 문면 그대로다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: t.actions.requestApproval })).toHaveTextContent(
      /^결재 요청$/,
    );
    expect(screen.getByRole('button', { name: t.actions.backToInput })).toHaveTextContent(
      /^입력으로 돌아가기$/,
    );
  });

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

  it('업무 번호는 보이고 내부 번호는 보이지 않는다', () => {
    const { container } = renderDialog();

    expect(screen.getByText('GR-2026-900001')).toBeInTheDocument();

    const text = container.textContent ?? '';

    for (const id of INTERNAL_IDS) expect(text).not.toContain(id);
  });
});
