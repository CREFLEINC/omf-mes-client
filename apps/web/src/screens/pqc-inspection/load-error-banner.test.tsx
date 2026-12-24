import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { QueueLoadErrorBanner } from './load-error-banner';

const renderBanner = (error: ApiError, onRetry = vi.fn()) => {
  renderWithProviders(<QueueLoadErrorBanner error={error} onRetry={onRetry} />);
  return onRetry;
};

const retryButton = () => screen.queryByRole('button', { name: messages.common.retry });

describe('QueueLoadErrorBanner', () => {
  it('연결이 끊기면 연결을 확인하라고 말하고 다시 시도할 자리를 둔다', async () => {
    const onRetry = renderBanner({ kind: 'network' });

    expect(screen.getByText(messages.httpError.offline)).toBeInTheDocument();

    const button = retryButton();
    expect(button).not.toBeNull();

    await userEvent.click(button as HTMLElement);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
