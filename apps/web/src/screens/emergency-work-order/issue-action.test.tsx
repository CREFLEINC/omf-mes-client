import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IssueAction, IssueActionButtons, type IssueActionProps } from './issue-action';
import type { PendingWorkOrder } from './mutations';

const t = messages.emergencyWorkOrder;

const OPEN = { reason: undefined, isUncertain: false, canRetryRelease: false };

const pendingWorkOrder = (failedAt: PendingWorkOrder['failedAt']): PendingWorkOrder => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  body: { lotSize: 200 },
  ifMatch: 'W/"3"',
  failedAt,
});

const renderAction = (overrides: Partial<IssueActionProps> = {}) => {
  const onIssue = vi.fn();
  const onRetryRelease = vi.fn();
  const props = { lock: OPEN, releasedNo: null, pending: null, error: null, ...overrides };

  render(
    <>
      <IssueActionButtons lock={props.lock} onIssue={onIssue} onRetryRelease={onRetryRelease} />
      <IssueAction {...props} />
    </>,
  );

  return {
    onIssue,
    onRetryRelease,
    user: userEvent.setup(),
    action: screen.getByRole('button', { name: t.action }),
  };
};

describe('IssueAction', () => {
  it('잠기지 않았으면 누를 수 있다', async () => {
    const { onIssue, user, action } = renderAction();

    expect(action).toBeEnabled();
    await user.click(action);

    expect(onIssue).toHaveBeenCalledTimes(1);
  });

  describe('결과', () => {
    it('배포를 «보내지 못했으면» 그렇게 말한다', () => {
      renderAction({ pending: pendingWorkOrder('notSent') });

      expect(screen.getByText(t.outcome.notSent('SYN-WO-0007'))).toBeInTheDocument();
    });

    it('⛔ 배포를 «보냈는데 답을 못 받았으면» 안 됐다고 단언하지 않는다', () => {
      renderAction({ pending: pendingWorkOrder('unknown') });

      const notice = screen.getByText(t.outcome.releaseUnknown('SYN-WO-0007'));
      expect(notice).toHaveTextContent('확인되지 않았습니다');
      expect(screen.queryByText(t.outcome.notSent('SYN-WO-0007'))).not.toBeInTheDocument();
    });
  });

  describe('배포 재시도', () => {
    it('낼 수 있을 때만 버튼이 나온다', async () => {
      const { onRetryRelease, user } = renderAction({
        lock: { reason: t.lock.notSent('SYN-WO-0007'), isUncertain: false, canRetryRelease: true },
        pending: pendingWorkOrder('notSent'),
      });

      await user.click(screen.getByRole('button', { name: t.outcome.retryRelease }));

      expect(onRetryRelease).toHaveBeenCalledTimes(1);
    });
  });
});
