import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { documentProgress, documentProgressFixtures } from './fixtures';
import { ProgressTable, type ProgressTableProps } from './progress-table';

vi.mock('../../patterns/item-text');

const t = messages.documentProgress;

const baseProps = (overrides: Partial<ProgressTableProps> = {}): ProgressTableProps => ({
  rows: documentProgressFixtures,
  isLoading: false,
  isTypeListPending: false,
  hasDocumentType: true,
  isBeyondLast: false,
  onFirstPage: vi.fn(),
  selectedDocumentId: null,
  isLocked: false,
  onSelect: vi.fn(),
  statusName: (code) => code,
  subTypeName: (code) => code,
  ...overrides,
});

const renderTable = (overrides: Partial<ProgressTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<ProgressTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const rowOf = (documentNo: string): HTMLElement =>
  screen
    .getByRole('button', { name: t.actions.selectRow(documentNo) })
    .closest('tr') as HTMLElement;

describe('ProgressTable — 줄 고르기', () => {
  it('누르면 그 문서의 번호를 화면에 넘긴다', async () => {
    const { onSelect, user } = renderTable({
      rows: [
        documentProgress(),
        documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' }),
      ],
    });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    expect(onSelect).toHaveBeenCalledWith(9002);
  });

  it('줄의 다른 칸을 눌러도 고른다', async () => {
    const { onSelect, user } = renderTable({
      rows: [documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' })],
    });

    await user.click(within(rowOf('SYN-GR-2026-0002')).getByText('SYN_STATUS_A'));

    expect(onSelect).toHaveBeenCalledWith(9002);
  });

  it('나가는 중에는 눌러도 고르지 않는다', async () => {
    const { onSelect, user } = renderTable({ isLocked: true });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('ProgressTable — 빈 상태와 로딩', () => {
  it('쪽 밖이면 첫 쪽으로 갈 수단을 함께 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));
    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});
