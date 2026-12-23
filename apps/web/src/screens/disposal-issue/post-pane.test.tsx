import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PARTNER_LABEL } from './fixtures';
import type { ReferenceSource } from './lookups';
import { describeIssueDestination, PostPane, type PostPaneProps } from './post-pane';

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

describe('PostPane — 상시 문구를 두지 않는다', () => {
  it('버튼 위에 늘 떠 있는 문장이 없다', () => {
    renderPane();

    expect(screen.queryByText(/처리하는 자리입니다/)).not.toBeInTheDocument();
    expect(screen.queryByText(/판정하지 못/)).not.toBeInTheDocument();
    expect(screen.queryByText(/재고를 차감합니다/)).not.toBeInTheDocument();
  });

  it('막을 까닭이 없으면 버튼이 열려 있다', () => {
    renderPane({ blockReason: null });

    expect(postButton()).toBeEnabled();
  });

  it('승인 전이면 잠기고 사유가 읽힌다', () => {
    renderPane({ blockReason: t.actionReasons.postNotApproved });

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNotApproved);
  });
});

describe('PostPane — 잠금과 사유', () => {
  it('미상신이면 잠기고 사유가 버튼 옆에서 읽힌다', () => {
    renderPane({ blockReason: t.actionReasons.postNeedsSubmission });

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNeedsSubmission);
  });

  it('열려 있으면 사유가 붙지 않는다', () => {
    renderPane({ blockReason: null });

    expect(postButton()).toBeEnabled();
    expect(postButton()).not.toHaveAccessibleDescription(t.actionReasons.postNeedsSubmission);
  });

  it('보내는 동안 잠기고 사유가 붙는다', () => {
    renderPane({ isLocked: true, blockReason: null });

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postLocked);
  });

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

describe('describeIssueDestination — 세 갈래', () => {
  const partners = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
    entries: [{ value: '9561', label: PARTNER_LABEL, isActive: true }],
    isError: false,
    isLoading: false,
    truncated: false,
    ...overrides,
  });

  it('짝이 없으면 자체 폐기라 말한다', () => {
    expect(
      describeIssueDestination(
        { destinationTypeCode: null, destinationId: null },
        partners({ entries: [] }),
      ),
    ).toBe(t.values.selfDisposal);
  });

  it('짝이 있으면 「코드 · 이름」으로 말한다', () => {
    expect(
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9561 },
        partners(),
      ),
    ).toBe(PARTNER_LABEL);
  });

  it('목록에 없는 거래처는 알 수 없음으로 말한다', () => {
    expect(
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9563 },
        partners(),
      ),
    ).toBe(t.values.unknown);
  });

  it('미도착·실패를 목록에 없음과 가른다', () => {
    const target = { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9561 };

    expect(describeIssueDestination(target, partners({ entries: [], isLoading: true }))).toBe(
      t.values.referenceLoading,
    );
    expect(describeIssueDestination(target, partners({ isError: true }))).toBe(
      t.values.referenceFailed,
    );
  });

  it('짝 한쪽만 온 전표를 자체 폐기로 접지 않는다', () => {
    expect(
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: null },
        partners(),
      ),
    ).toBe(t.values.unknown);
  });

  it('어느 갈래에도 번호를 담지 않는다', () => {
    for (const text of [
      describeIssueDestination({ destinationTypeCode: null, destinationId: null }, partners()),
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9561 },
        partners(),
      ),
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9563 },
        partners(),
      ),
      describeIssueDestination(
        { destinationTypeCode: 'DISPOSAL_SITE', destinationId: 9561 },
        partners({ isError: true }),
      ),
    ]) {
      expect(text).not.toContain('9561');
      expect(text).not.toContain('9563');
    }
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

  it('버튼이 잠겨 있어도 도착지가 보인다', () => {
    renderPane({
      destination: t.values.selfDisposal,
      blockReason: t.actionReasons.postNeedsSubmission,
    });

    expect(screen.getByText(t.values.selfDisposal)).toBeVisible();
  });
});
