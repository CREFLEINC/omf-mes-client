import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner } from './load-error-banner';

describe('LoadErrorBanner', () => {
  const renderBanner = (error: unknown) => {
    const onRetry = vi.fn<() => void>();

    render(<LoadErrorBanner error={error} onRetry={onRetry} />);

    return { onRetry, user: userEvent.setup() };
  };

  it('「다시 시도」를 누르면 상위에 알린다', async () => {
    const { onRetry, user } = renderBanner(new ApiRequestError({ kind: 'http', status: 500 }));

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
