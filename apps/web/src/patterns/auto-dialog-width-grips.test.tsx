import { Dialog } from '@crefle/web-ui';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AutoDialogWidthGrips } from './auto-dialog-width-grips';
import { DialogWidthGrip } from './dialog-width-grip';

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

  it('열린 창에 좌우 손잡이를 붙이고, 닫았다 다시 열어도 붙인다', async () => {
    const { rerender } = render(<Page open={false} />);
    expect(screen.queryAllByRole('separator')).toHaveLength(0);
    rerender(<Page />);
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
    rerender(<Page open={false} />);
    await waitFor(() => expect(document.querySelectorAll('.dialog-width-grip')).toHaveLength(0));
    rerender(<Page />);
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
  });

  it('손잡이가 이미 있는 창에는 더 붙이지 않는다', async () => {
    render(
      <>
        <Dialog open title="가" onClose={() => undefined}>
          <DialogWidthGrip label="폭" storageKey="own" />
        </Dialog>
        <Page />
      </>,
    );
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
    expect(gripsOf('가')).toHaveLength(2);
  });

  it('POP 화면의 창에는 붙이지 않는다', async () => {
    render(
      <>
        <div className="pop-ui">
          <Dialog open title="POP" onClose={() => undefined}>
            본문
          </Dialog>
        </div>
        <Page />
      </>,
    );
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
    expect(gripsOf('POP')).toHaveLength(0);
  });

  it('끌면 폭이 바뀌고 다시 열 때 이어지며, 두 번 누르면 처음 폭으로 돌아간다', async () => {
    const first = render(<Page />);
    await waitFor(() => expect(gripsOf('검사 기준 12')).toHaveLength(2));
    fireEvent.pointerDown(gripsOf('검사 기준 12')[1]!, { clientX: 0 });
    fireEvent.pointerMove(window, { clientX: 300 });
    fireEvent.pointerUp(window);
    expect(screen.getByRole('dialog')).toHaveStyle({ width: '600px' });
    first.unmount();

    render(<Page />);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveStyle({ width: '600px' }));
    fireEvent.doubleClick(gripsOf('검사 기준 12')[1]!);
    expect(screen.getByRole('dialog').style.width).toBe('');
    expect(screen.getByRole('dialog').style.maxWidth).toBe('');
  });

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
