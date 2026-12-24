import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChangeDetailDialog } from './change-detail-dialog';
import { auditEvent } from './fixtures';
import type { AuditEventView } from './types';

const renderDialog = (row: AuditEventView | null = auditEvent()) => {
  const onClose = vi.fn();

  render(<ChangeDetailDialog row={row} onClose={onClose} />);

  return { onClose, user: userEvent.setup() };
};

describe('ChangeDetailDialog — 창 수명', () => {
  it('바깥 어둠을 누르면 닫기를 올린다 — 읽기만 하는 창이라 잃을 것이 없다', async () => {
    const { onClose, user } = renderDialog();

    await user.click(screen.getByRole('dialog'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ChangeDetailDialog — 전후 비교', () => {
  it('객체 값이 원문 JSON으로 나오고 [object Object]가 어디에도 없다', () => {
    renderDialog(
      auditEvent({
        beforeValue: { sampleFieldA: { nested: 1 } },
        afterValue: { sampleFieldA: [1, 2] },
      }),
    );

    const row = screen.getByRole('group', { name: 'sampleFieldA' });
    expect(within(row).getByText('{"nested":1}')).toBeInTheDocument();
    expect(within(row).getByText('[1,2]')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('[object Object]');
  });
});
