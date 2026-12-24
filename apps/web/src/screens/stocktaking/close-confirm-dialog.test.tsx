import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CloseConfirmDialog, type CloseSummary } from './close-confirm-dialog';

const t = messages.stocktaking;

const SUMMARY: CloseSummary = {
  countNo: 'IC-2026-900011',
  warehouseName: 'SAMPLE-WH-01 · 합성 창고 가',
  plannedDate: '2026-08-06',
  summary: { plannedCount: 40, countedCount: 40, uncountedCount: 0, varianceCount: 0 },
};

const renderDialog = (summary: CloseSummary = SUMMARY) => {
  const onConfirm = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();

  render(<CloseConfirmDialog summary={summary} onConfirm={onConfirm} onClose={onClose} />);

  return { onConfirm, onClose, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('CloseConfirmDialog — 마감할 대상과 진행 요약을 다시 보인다', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(dialog());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('[실사 마감 실행]은 마감하고 [취소]는 창만 닫는다', async () => {
    const { onConfirm, onClose, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.actions.confirmClose }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
