import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { readCancelAvailability } from './cancel-availability';
import { CancelPane, type CancelPaneProps, type CancelWithdrawAction } from './cancel-pane';
import { ApiRequestError } from '../../patterns/request';

const t = messages.documentProgress;

const AVAILABLE = readCancelAvailability({ cancellable: true, cancelBlockedReasonCode: null });

const blockedBy = (code: string | null) =>
  readCancelAvailability({ cancellable: false, cancelBlockedReasonCode: code });

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const renderPane = (overrides: Partial<CancelPaneProps> = {}) => {
  const props: CancelPaneProps = {
    hasCancelResource: true,
    availability: AVAILABLE,
    lock: { kind: 'ready' },
    reason: '',
    isSaving: false,
    isLocked: false,
    banner: null,
    withdraw: null,
    onChangeReason: vi.fn(),
    onOpenConfirm: vi.fn(),
    onRetryLock: vi.fn(),
    ...overrides,
  };

  return { ...render(<CancelPane {...props} />), props };
};

const requestButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.cancelRequest.label });

describe('취소 경로가 없는 유형 — C3-1', () => {
  it('경로가 있으면 요청 버튼이 선다', () => {
    renderPane();

    expect(requestButton()).toBeInTheDocument();
    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeInTheDocument();
  });
});

describe('잠금 토큰 축 — C3-3', () => {
  it('준비 중에는 요청 버튼이 잠긴다', () => {
    renderPane({ lock: { kind: 'preparing' } });

    expect(requestButton()).toBeDisabled();
  });

  it('준비 중이라는 사실이 버튼에 연결된다', () => {
    renderPane({ lock: { kind: 'preparing' } });

    const note = screen.getByText(t.cancelRequest.preparing);

    expect(requestButton()).toHaveAttribute('aria-describedby', note.id);
  });

  it('토큰이 준비되면 요청 버튼이 열린다', () => {
    renderPane({ reason: '사유' });

    expect(requestButton()).toBeEnabled();
    expect(screen.queryByText(t.cancelRequest.preparing)).not.toBeInTheDocument();
  });
});

describe('잠금 토큰 실패 — C3-4의 세 갈래', () => {
  it('다시 시도를 누르면 화면에 알린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ lock: { kind: 'failed', error: httpError(404) } });

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(props.onRetryLock).toHaveBeenCalledTimes(1);
  });

  it('실패하면 요청 버튼이 잠긴다', () => {
    renderPane({ lock: { kind: 'failed', error: httpError(500) } });

    expect(requestButton()).toBeDisabled();
  });
});

const withdrawAction = (overrides: Partial<CancelWithdrawAction> = {}): CancelWithdrawAction => ({
  isSaving: false,
  banner: null,
  onOpenConfirm: vi.fn(),
  ...overrides,
});

const withdrawButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.withdrawCancel.label });

describe('취소 요청 회수', () => {
  it('취소 요청 중이면 막힘 안내 아래에 회수 버튼이 선다', async () => {
    const user = userEvent.setup();
    const withdraw = withdrawAction();
    renderPane({ availability: blockedBy('CANCEL_IN_PROGRESS'), withdraw });

    expect(
      screen.getByText(t.cancelRequest.blocked(t.blockReasons.CANCEL_IN_PROGRESS)),
    ).toBeInTheDocument();
    expect(withdrawButton()).toBeEnabled();

    await user.click(withdrawButton());

    expect(withdraw.onOpenConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('사유와 요청', () => {
  it('친 글자를 화면에 알린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    await user.type(screen.getByLabelText(t.cancelRequest.reason), '가');

    expect(props.onChangeReason).toHaveBeenCalledWith('가');
  });

  it.each(['', '   '])('사유가 %j 이면 요청 버튼이 잠긴다', (reason) => {
    renderPane({ reason });

    expect(requestButton()).toBeDisabled();
    expect(requestButton()).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(t.cancelRequest.reasonRequired)).not.toBeInTheDocument();
  });

  it('요청 버튼을 누르면 확인 창을 열라고 알린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ reason: '사유' });

    await user.click(requestButton());

    expect(props.onOpenConfirm).toHaveBeenCalledTimes(1);
  });

  it('나가는 중에는 버튼과 사유 칸이 잠긴다', () => {
    renderPane({ isSaving: true, isLocked: true });

    expect(requestButton()).toBeDisabled();
    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeDisabled();
  });

  it('다른 대상의 요청이 나가는 중이어도 조작이 잠긴다', () => {
    renderPane({ isSaving: false, isLocked: true });

    expect(requestButton()).toBeDisabled();
    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeDisabled();
  });

  it('내 대상이 아니면 진행 표시가 돌지 않는다', () => {
    renderPane({ isSaving: false, isLocked: true });

    expect(requestButton()).not.toHaveAttribute('aria-busy', 'true');
  });

  it('내 대상이면 진행 표시가 돈다', () => {
    renderPane({ isSaving: true, isLocked: true });

    expect(requestButton()).toHaveAttribute('aria-busy', 'true');
  });
});
