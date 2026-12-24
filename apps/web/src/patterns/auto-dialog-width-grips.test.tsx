import { Dialog } from '@crefle/web-ui';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AutoDialogWidthGrips } from './auto-dialog-width-grips';

const gripsOf = (name: string) =>
  within(screen.getByRole('dialog', { name })).queryAllByRole('separator');

const Page = ({ open = true, onClose = () => undefined }) => (
  <>
    <Dialog open={open} title="검사 기준 12" onClose={onClose}>
      본문
    </Dialog>
    <AutoDialogWidthGrips />
  </>
);

describe('AutoDialogWidthGrips', () => {
  afterEach(() => window.localStorage.clear());

  it('끌다가 창 바깥에서 놓아도 창이 닫히지 않는다', async () => {
    const onClose = vi.fn();
    render(<Page onClose={onClose} />);
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
    fireEvent.pointerDown(gripsOf('검사 기준 12')[1]!, { clientX: 0 });
    fireEvent.pointerUp(window);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 5));
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
