import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toRequestProgressView, type RequestProgressView } from './approval-progress';
import { ApprovalProgressPane, type ApprovalProgressPaneProps } from './approval-progress-pane';
import { approvalRequestDetailFixture } from './fixtures';
import { ApiRequestError } from '../../patterns/request';

const view = (approvedCodes: readonly string[] = []): RequestProgressView =>
  toRequestProgressView(approvalRequestDetailFixture, [], approvedCodes);

const baseProps = (
  overrides: Partial<ApprovalProgressPaneProps> = {},
): ApprovalProgressPaneProps => ({
  state: { kind: 'ready', view: view() },
  isJudgePending: true,
  isIssueClosed: false,
  onRetry: vi.fn(),
  ...overrides,
});

const renderPane = (overrides: Partial<ApprovalProgressPaneProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<ApprovalProgressPane {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const httpError = (status: number): ApiRequestError =>
  new ApiRequestError({ kind: 'http', status, message: '' });

describe('ApprovalProgressPane — 못 읽었을 때', () => {
  it('403이 아니면 다시 시도가 있고 눌리면 다시 부른다', async () => {
    const { onRetry, user } = renderPane({ state: { kind: 'failed', error: httpError(404) } });

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
