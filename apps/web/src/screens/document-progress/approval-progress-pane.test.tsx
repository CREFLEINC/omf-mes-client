import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toRequestProgressView } from './approval-progress';
import {
  ApprovalProgressPane,
  type ApprovalProgressPaneProps,
  type ApprovalProgressState,
} from './approval-progress-pane';
import { approvalRequestDetail } from './fixtures';
import { ApiRequestError } from '../../patterns/request';

const t = messages.documentProgress;

const readyState = (
  overrides: Partial<Parameters<typeof approvalRequestDetail>[0]> = {},
  approvedCodes: readonly string[] = [],
): ApprovalProgressState => ({
  kind: 'ready',
  view: toRequestProgressView(approvalRequestDetail(overrides), [], approvedCodes),
});

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const renderPane = (overrides: Partial<ApprovalProgressPaneProps> = {}) => {
  const props: ApprovalProgressPaneProps = {
    state: readyState(),
    onRetry: vi.fn(),
    ...overrides,
  };

  return { ...render(<ApprovalProgressPane {...props} />), props };
};

describe('ApprovalProgressPane — 다섯 갈래 · C4-3 · C4-4', () => {
  it('404면 없음 문면이 서고 다시 시도가 있다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ state: { kind: 'failed', error: httpError(404) } });

    expect(screen.getByText(t.approval.notFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });
});
