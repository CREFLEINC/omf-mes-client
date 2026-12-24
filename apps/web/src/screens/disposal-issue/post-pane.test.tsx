import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PARTNER_LABEL } from './fixtures';
import { PostPane, type PostPaneProps } from './post-pane';

const t = messages.disposalIssue;

const renderPane = (overrides: Partial<PostPaneProps> = {}) => {
  const onOpenConfirm = vi.fn();

  render(
    <PostPane
      isDone={false}
      blockReason={null}
      destination={t.values.selfDisposal}
      isLocked={false}
      onOpenConfirm={onOpenConfirm}
      {...overrides}
    />,
  );

  return { onOpenConfirm, user: userEvent.setup() };
};

const postButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.postIssue });

describe('PostPane — 잠금과 사유', () => {
  it('버튼을 누르면 확인을 요청한다', async () => {
    const { onOpenConfirm, user } = renderPane();

    await user.click(postButton());

    expect(onOpenConfirm).toHaveBeenCalledTimes(1);
  });

  it('잠긴 버튼을 눌러도 확인을 요청하지 않는다', async () => {
    const { onOpenConfirm, user } = renderPane({
      blockReason: t.actionReasons.postNeedsSubmission,
    });

    await user.click(postButton());

    expect(onOpenConfirm).not.toHaveBeenCalled();
  });
});

describe('PostPane — 처리 완료', () => {
  it('버튼 대신 완료 문구와 도착지를 보인다', () => {
    renderPane({ isDone: true, blockReason: t.actionReasons.alreadyPosted });

    expect(screen.getByRole('heading', { name: t.post.doneTitle })).toBeVisible();
    expect(screen.getByText(t.post.done)).toBeVisible();
    expect(screen.getByText(t.values.selfDisposal)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('PostPane — 도착지 표시', () => {
  it('도착지를 라벨과 함께 보인다', () => {
    renderPane({ destination: PARTNER_LABEL });

    expect(screen.getByText(t.post.destinationLabel)).toBeVisible();
    expect(screen.getByText(PARTNER_LABEL)).toBeVisible();
  });
});
