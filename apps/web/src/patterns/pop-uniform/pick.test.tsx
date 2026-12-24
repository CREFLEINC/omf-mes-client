import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PuTick } from './pick';

describe('선택 단추', () => {
  it('체크를 누르면 줄 누르기로 번지지 않는다', async () => {
    const onRow = vi.fn();
    const onToggle = vi.fn();
    render(
      <div onClick={onRow}>
        <PuTick checked={false} label="합성 선택" onToggle={onToggle} />
      </div>,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: '합성 선택' }));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onRow).not.toHaveBeenCalled();
  });
});
