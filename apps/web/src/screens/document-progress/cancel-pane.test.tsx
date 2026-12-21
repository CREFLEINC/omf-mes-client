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
  it('요청 버튼도 사유 칸도 그리지 않는다', () => {
    renderPane({ hasCancelResource: false });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.cancelRequest.reason)).not.toBeInTheDocument();
  });

  it('왜 없는지와 무엇이 정해지면 서는지를 말한다', () => {
    renderPane({ hasCancelResource: false });

    expect(screen.getByText(t.cancelRequest.unsupportedTitle)).toBeInTheDocument();
  });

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

  it('준비 중에도 사유 칸은 잠기지 않는다', () => {
    renderPane({ lock: { kind: 'preparing' } });

    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeEnabled();
  });

  it('토큰이 준비되면 요청 버튼이 열린다', () => {
    renderPane({ reason: '사유' });

    expect(requestButton()).toBeEnabled();
    expect(screen.queryByText(t.cancelRequest.preparing)).not.toBeInTheDocument();
  });
});

describe('잠금 토큰 실패 — C3-4의 세 갈래', () => {
  it('403은 권한을 말하고 「다시 시도」를 내지 않는다', () => {
    renderPane({ lock: { kind: 'failed', error: httpError(403) } });

    expect(screen.getByText(t.cancelRequest.lockForbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('404는 문서를 찾지 못했다고 말하고 「다시 시도」를 낸다', () => {
    renderPane({ lock: { kind: 'failed', error: httpError(404) } });

    expect(screen.getByText(t.cancelRequest.lockNotFoundTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('그 밖의 실패는 서버 문구를 그대로 낸다', () => {
    renderPane({ lock: { kind: 'failed', error: httpError(500, '합성 서버 오류') } });

    expect(screen.getByText(t.cancelRequest.lockFailedTitle)).toBeInTheDocument();
    expect(screen.getByText('합성 서버 오류')).toBeInTheDocument();
  });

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

  it('실패해도 사유 칸은 잠기지 않는다', () => {
    renderPane({ lock: { kind: 'failed', error: httpError(403) } });

    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeEnabled();
  });

  it('실패 안내에 덧붙인 설명 줄이 없다', () => {
    const { container } = renderPane({ lock: { kind: 'failed', error: httpError(500) } });

    expect(container.querySelector('p.field-note')).toBeNull();
  });
});

describe('서버가 막은 상태 — C3-2', () => {
  it('사유 한 줄만 내고 계약이 열거한 사유가 우리말로 보인다', () => {
    renderPane({ availability: blockedBy('SUCCESSOR_EXISTS') });

    expect(screen.queryByRole('button', { name: t.cancelRequest.label })).not.toBeInTheDocument();
    expect(
      screen.getByText(t.cancelRequest.blocked(t.blockReasons.SUCCESSOR_EXISTS)),
    ).toBeInTheDocument();
  });

  it('모르는 코드는 코드 그대로 보인다', () => {
    renderPane({ availability: blockedBy('SYN_UNKNOWN_BLOCK_REASON') });

    expect(
      screen.getByText(t.cancelRequest.blocked('SYN_UNKNOWN_BLOCK_REASON')),
    ).toBeInTheDocument();
  });

  it('사유 코드가 없으면 그 사실을 적는다', () => {
    renderPane({ availability: blockedBy(null) });

    expect(screen.getByText(t.cancelRequest.blocked(t.values.noBlockReason))).toBeInTheDocument();
  });

  it('막혔으면 사유 칸이 없다', () => {
    renderPane({ availability: blockedBy('ALREADY_CANCELLED') });

    expect(screen.queryByLabelText(t.cancelRequest.reason)).not.toBeInTheDocument();
  });

  it('막혔고 아직 준비 중이면 서버 사유가 먼저다', () => {
    renderPane({
      availability: blockedBy('CANCEL_IN_PROGRESS'),
      lock: { kind: 'preparing' },
    });

    expect(
      screen.getByText(t.cancelRequest.blocked(t.blockReasons.CANCEL_IN_PROGRESS)),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.cancelRequest.preparing)).not.toBeInTheDocument();
  });

  it('서버 판정과 토큰 실패가 함께 참이면 서버 사유만 보인다 — 다시 시도해도 보낼 수 없다', () => {
    renderPane({
      availability: blockedBy('SUCCESSOR_EXISTS'),
      lock: { kind: 'failed', error: httpError(500) },
    });

    expect(
      screen.getByText(t.cancelRequest.blocked(t.blockReasons.SUCCESSOR_EXISTS)),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.cancelRequest.lockFailedTitle)).not.toBeInTheDocument();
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
  it('회수할 수 없는 전표에는 회수 버튼이 없다', () => {
    renderPane({ availability: blockedBy('CANCEL_IN_PROGRESS') });

    expect(screen.queryByRole('button', { name: t.withdrawCancel.label })).not.toBeInTheDocument();
  });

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

  it('토큰을 기다리는 동안 잠기고 그 사실을 말한다', () => {
    renderPane({
      availability: blockedBy('CANCEL_IN_PROGRESS'),
      lock: { kind: 'preparing' },
      withdraw: withdrawAction(),
    });

    expect(withdrawButton()).toBeDisabled();
    expect(screen.getByText(t.withdrawCancel.preparing)).toBeInTheDocument();
  });

  it('토큰을 못 읽었으면 잠기고 그 사실을 말한다', () => {
    renderPane({
      availability: blockedBy('CANCEL_IN_PROGRESS'),
      lock: { kind: 'failed', error: httpError(500) },
      withdraw: withdrawAction(),
    });

    expect(withdrawButton()).toBeDisabled();
    expect(screen.getByText(t.withdrawCancel.lockFailedNote)).toBeInTheDocument();
  });

  it('다른 쓰기가 나가는 중이면 잠긴다', () => {
    renderPane({
      availability: blockedBy('CANCEL_IN_PROGRESS'),
      isLocked: true,
      withdraw: withdrawAction(),
    });

    expect(withdrawButton()).toBeDisabled();
  });

  it('실패 배너를 회수 버튼 위에 낸다', () => {
    renderPane({
      availability: blockedBy('CANCEL_IN_PROGRESS'),
      withdraw: withdrawAction({ banner: <div role="alert">합성 회수 실패</div> }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent('합성 회수 실패');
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

  it('흐린 문구가 「취소 사유를 입력하세요」다', () => {
    renderPane();

    expect(screen.getByLabelText(t.cancelRequest.reason)).toHaveAttribute(
      'placeholder',
      '취소 사유를 입력하세요',
    );
  });

  it('사유 오류가 칸 옆에 붙는다', () => {
    renderPane({ reasonError: t.cancelRequest.reasonRequired });

    expect(screen.getByText(t.cancelRequest.reasonRequired)).toBeInTheDocument();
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

  it('배너 슬롯을 구획 안에 낸다', () => {
    renderPane({ banner: <p>합성 취소 요청 실패</p> });

    expect(screen.getByText('합성 취소 요청 실패')).toBeInTheDocument();
  });

  it('구획 머리에 안내문이 없다', () => {
    renderPane();

    expect(screen.getByRole('heading', { name: t.cancelRequest.label })).toBeInTheDocument();
    expect(screen.queryByText(/승인에 올립니다/u)).not.toBeInTheDocument();
  });
});
