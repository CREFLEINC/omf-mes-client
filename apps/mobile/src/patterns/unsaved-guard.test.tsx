import { messages } from '@omf-mes/i18n';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { runBackStep } from './back-step';
import { hasUnsavedWork, leaveWith, useUnsavedGuard } from './unsaved-guard';

const t = messages.taskFlow.discard;

const Probe = ({
  dirty,
  onDiscard,
  back,
}: {
  dirty: boolean;
  onDiscard: () => void;
  back?: boolean;
}) => <div className="mobile-shell">{useUnsavedGuard(dirty, onDiscard, { back })}</div>;

const pressBack = (): boolean => {
  let handled = false;

  act(() => {
    handled = runBackStep();
  });

  return handled;
};

describe('useUnsavedGuard', () => {
  it('저장하지 않은 것이 있으면 뒤로가기가 바로 지우지 않고 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    render(<Probe dirty onDiscard={onDiscard} />);

    expect(pressBack()).toBe(true);

    expect(await screen.findByRole('dialog', { name: t.title })).toBeInTheDocument();
    expect(onDiscard).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: t.proceed }));

    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: t.title })).toBeNull();
  });

  it('「취소」를 누르면 아무것도 지우지 않는다', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    render(<Probe dirty onDiscard={onDiscard} />);

    pressBack();
    await user.click(await screen.findByRole('button', { name: t.cancel }));

    expect(onDiscard).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: t.title })).toBeNull();
  });

  it('묻는 창이 떠 있을 때 뒤로가기를 한 번 더 누르면 창만 닫힌다', async () => {
    const onDiscard = vi.fn();
    render(<Probe dirty onDiscard={onDiscard} />);

    pressBack();
    expect(await screen.findByRole('dialog', { name: t.title })).toBeInTheDocument();
    pressBack();

    expect(screen.queryByRole('dialog', { name: t.title })).toBeNull();
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('화면을 떠나는 길은 묻고 나서 떠난다 - 화면 안의 것을 따로 비우지 않는다', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    const leave = vi.fn();
    render(<Probe dirty onDiscard={onDiscard} />);

    expect(hasUnsavedWork()).toBe(true);
    act(() => {
      leaveWith(leave);
    });

    expect(await screen.findByRole('dialog', { name: t.title })).toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: t.proceed }));

    expect(leave).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('저장하지 않은 것이 없으면 묻지 않는다', () => {
    const leave = vi.fn();
    render(<Probe dirty={false} onDiscard={vi.fn()} />);

    expect(hasUnsavedWork()).toBe(false);
    expect(pressBack()).toBe(false);
    leaveWith(leave);

    expect(leave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: t.title })).toBeNull();
  });

  it('더 안쪽 단계가 열려 있는 동안(back: false)은 뒤로가기를 받지 않고, 떠나는 길만 묻는다', async () => {
    const leave = vi.fn();
    render(<Probe dirty back={false} onDiscard={vi.fn()} />);

    expect(pressBack()).toBe(false);
    act(() => {
      leaveWith(leave);
    });

    expect(await screen.findByRole('dialog', { name: t.title })).toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
  });
});
