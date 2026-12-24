import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DecisionPane, type DecisionPaneProps } from './decision-pane';

const t = messages.approvalInbox;

interface Handlers {
  onChangeComment: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
  user: ReturnType<typeof userEvent.setup>;
}

const renderPane = (overrides: Partial<DecisionPaneProps> = {}): Handlers => {
  const onChangeComment = vi.fn();
  const onApprove = vi.fn();
  const onReject = vi.fn();

  render(
    <DecisionPane
      isMyTurn
      comment=""
      onChangeComment={onChangeComment}
      isLocked={false}
      onApprove={onApprove}
      onReject={onReject}
      banner={null}
      {...overrides}
    />,
  );

  return { onChangeComment, onApprove, onReject, user: userEvent.setup() };
};

const approveButton = (): HTMLElement => screen.getByRole('button', { name: t.decision.approve });
const rejectButton = (): HTMLElement => screen.getByRole('button', { name: t.decision.reject });
const commentBox = (): HTMLElement => screen.getByLabelText(t.decision.commentLabel);

describe('DecisionPane', () => {
  describe('내 차례가 아닐 때 — 첫째 겹', () => {
    it('눌러도 창을 열지 않는다', async () => {
      const { onApprove, onReject, user } = renderPane({ isMyTurn: false, comment: '합성 의견' });

      await user.click(approveButton());
      await user.click(rejectButton());

      expect(onApprove).not.toHaveBeenCalled();
      expect(onReject).not.toHaveBeenCalled();
    });
  });

  describe('내 차례일 때', () => {
    it('승인은 의견이 비어도 열린다', async () => {
      const { onApprove, user } = renderPane({ comment: '' });

      expect(approveButton()).toBeEnabled();

      await user.click(approveButton());

      expect(onApprove).toHaveBeenCalledTimes(1);
    });

    it('의견이 차면 반려가 열린다', async () => {
      const { onReject, user } = renderPane({ comment: '합성 반려 사유' });

      expect(rejectButton()).toBeEnabled();

      await user.click(rejectButton());

      expect(onReject).toHaveBeenCalledTimes(1);
    });

    it('의견 입력칸이 열려 있고 친 값이 그대로 올라간다', async () => {
      const { onChangeComment, user } = renderPane();

      expect(commentBox()).toBeEnabled();

      await user.type(commentBox(), '가');

      expect(onChangeComment).toHaveBeenCalledWith('가');
    });
  });

  describe('보내는 중 — 첫째 겹', () => {
    it('눌러도 창을 다시 열지 않는다', async () => {
      const { onApprove, onReject, user } = renderPane({
        isLocked: true,
        comment: '합성 반려 사유',
      });

      await user.click(approveButton());
      await user.click(rejectButton());

      expect(onApprove).not.toHaveBeenCalled();
      expect(onReject).not.toHaveBeenCalled();
    });
  });
});
