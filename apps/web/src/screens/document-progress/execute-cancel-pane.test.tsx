import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExecuteCancelPane, type ExecuteCancelPaneProps } from './execute-cancel-pane';
import { ApiRequestError } from '../../patterns/request';

const t = messages.documentProgress;

const renderPane = (overrides: Partial<ExecuteCancelPaneProps> = {}) => {
  const props: ExecuteCancelPaneProps = {
    hasCancelRequest: true,
    isApproved: true,
    lock: { kind: 'ready' },
    isSaving: false,
    isLocked: false,
    banner: null,
    result: null,
    onOpenConfirm: vi.fn(),
    statusName: (code) => code,
    ...overrides,
  };

  return { ...render(<ExecuteCancelPane {...props} />), props };
};

const executeButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.executeCancel.label });

describe('ExecuteCancelPane — 요청이 없으면 · C4-7의 짝', () => {
  it('실행 버튼을 그리지 않는다', () => {
    renderPane({ hasCancelRequest: false });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('구획을 그리지 않는다', () => {
    renderPane({ hasCancelRequest: false });

    expect(screen.queryByRole('region', { name: t.executeCancel.label })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.executeCancel.label })).not.toBeInTheDocument();
  });

  it('요청이 있으면 실행 버튼이 선다', () => {
    renderPane();

    expect(executeButton()).toBeInTheDocument();
  });
});

describe('ExecuteCancelPane — 승인이 버튼을 연다 · C4-7', () => {
  it('승인 전이면 잠기고 승인 뒤에 실행할 수 있다고 말한다', () => {
    renderPane({ isApproved: false });

    expect(executeButton()).toBeDisabled();
    expect(screen.getByText(t.executeCancel.waitingApproval)).toBeInTheDocument();
  });

  it('승인 전이면 토큰이 있어도 열리지 않는다', () => {
    renderPane({ isApproved: false, lock: { kind: 'ready' } });

    expect(executeButton()).toBeDisabled();
    expect(executeButton().getAttribute('aria-describedby')).not.toBeNull();
  });

  it('승인되면 열리고 승인 안내가 없다', () => {
    renderPane({ isApproved: true });

    expect(executeButton()).toBeEnabled();
    expect(screen.queryByText(t.executeCancel.waitingApproval)).not.toBeInTheDocument();
  });
});

describe('ExecuteCancelPane — 잠금 토큰이 버튼을 연다', () => {
  it('토큰을 기다리는 동안 잠기고 그 사실을 말한다', () => {
    renderPane({ lock: { kind: 'preparing' } });

    expect(executeButton()).toBeDisabled();
    expect(screen.getByText(t.executeCancel.preparing)).toBeInTheDocument();
  });

  it('토큰을 못 읽었으면 잠기고 어디를 눌러야 하는지 말한다', () => {
    renderPane({ lock: { kind: 'failed', error: new ApiRequestError({ kind: 'network' }) } });

    expect(executeButton()).toBeDisabled();
    expect(screen.getByText(t.executeCancel.lockFailedNote)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('토큰이 오면 열린다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane();

    expect(executeButton()).toBeEnabled();
    await user.click(executeButton());

    expect(props.onOpenConfirm).toHaveBeenCalledTimes(1);
  });

  it('잠긴 이유가 버튼에 이어져 있다', () => {
    renderPane({ lock: { kind: 'preparing' } });

    const describedBy = executeButton().getAttribute('aria-describedby');

    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(t.executeCancel.preparing);
  });

  it('이유가 없으면 잇지 않는다', () => {
    renderPane();

    expect(executeButton()).not.toHaveAttribute('aria-describedby');
  });
});

describe('ExecuteCancelPane — 나가는 중과 잠금', () => {
  it('나가는 중이면 잠긴다', () => {
    renderPane({ isLocked: true });

    expect(executeButton()).toBeDisabled();
  });

  it('다른 대상의 실행이 나가는 중이면 잠기되 진행 표시는 서지 않는다', () => {
    renderPane({ isLocked: true, isSaving: false });

    expect(executeButton()).toBeDisabled();
    expect(executeButton()).not.toHaveAttribute('aria-busy');
  });

  it('이 대상의 실행이면 진행 표시가 선다', () => {
    renderPane({ isLocked: true, isSaving: true });

    expect(executeButton()).toHaveAttribute('aria-busy', 'true');
  });

  it('실패 배너 슬롯을 구획 안에 낸다', () => {
    renderPane({ banner: <p>합성 실행 실패</p> });

    expect(screen.getByText('합성 실행 실패')).toBeInTheDocument();
  });
});

describe('ExecuteCancelPane — 결과가 구획에 남는다', () => {
  it('결과가 있으면 결과 구획이 선다', () => {
    renderPane({
      result: {
        statusCode: 'SYN_STATUS_CANCELLED',
        reversed: true,
        reversalTransactionNo: 'SYN-TX-9501',
        reversalBusinessDate: '2026-08-07',
      },
    });

    expect(screen.getByRole('group', { name: t.executionResult.label })).toBeInTheDocument();
    expect(screen.getByText(t.ledger.pair('SYN-TX-9501', '2026-08-07'))).toBeInTheDocument();
  });

  it('결과가 없으면 결과 구획이 서지 않는다', () => {
    renderPane();

    expect(screen.queryByRole('group', { name: t.executionResult.label })).not.toBeInTheDocument();
  });

  it('결과가 있어도 버튼은 그대로 선다', () => {
    renderPane({
      result: {
        statusCode: 'SYN_STATUS_CANCELLED',
        reversed: false,
        reversalTransactionNo: null,
        reversalBusinessDate: null,
      },
    });

    expect(executeButton()).toBeInTheDocument();
  });
});
