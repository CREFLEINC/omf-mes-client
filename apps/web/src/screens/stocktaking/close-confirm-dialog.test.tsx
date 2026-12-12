import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
  it('마감할 실사와 요약 4칸이 전부 나열된다', () => {
    renderDialog();

    for (const value of [SUMMARY.countNo, SUMMARY.warehouseName, SUMMARY.plannedDate]) {
      expect(within(dialog()).getByText(value)).toBeInTheDocument();
    }

    expect(within(dialog()).getAllByText(t.detail.countValue(40))).toHaveLength(2);
    expect(within(dialog()).getAllByText(t.detail.countValue(0))).toHaveLength(2);
  });

  it('나열 차례가 제목줄과 요약 구획의 차례와 같다', () => {
    renderDialog();

    expect(
      within(dialog())
        .getAllByRole('term')
        .map((node) => node.textContent),
    ).toEqual([
      t.detail.inventoryCountNo,
      t.detail.warehouse,
      t.detail.plannedDate,
      t.detail.planned,
      t.detail.counted,
      t.detail.uncounted,
      t.detail.variance,
    ]);
  });

  it('되돌릴 수 없다는 사실을 밝힌다', () => {
    renderDialog();

    expect(within(dialog()).getByText(t.dialog.closeIrreversible)).toBeInTheDocument();
  });

  it('창 안에 선택칸이 없다', () => {
    renderDialog();

    expect(within(dialog()).getByText(SUMMARY.countNo)).toBeInTheDocument();
    expect(within(dialog()).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(dialog()).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(dialog()).queryAllByRole('checkbox')).toHaveLength(0);
  });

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

  it('창고 이름을 풀지 못한 사정도 그대로 내고 번호를 내지 않는다', () => {
    const { container } = render(
      <CloseConfirmDialog
        summary={{ ...SUMMARY, warehouseName: t.values.referenceFailed }}
        onConfirm={vi.fn<() => void>()}
        onClose={vi.fn<() => void>()}
      />,
    );

    expect(within(dialog()).getByText(t.values.referenceFailed)).toBeInTheDocument();
    expect(container.textContent ?? '').not.toContain('9101');
    expect(container.textContent ?? '').not.toContain('9001');
  });
});
