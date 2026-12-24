import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner } from './load-error-banner';

const renderBanner = (error: unknown) => {
  const onRetry = vi.fn();
  render(<LoadErrorBanner error={error} onRetry={onRetry} />);

  return { onRetry, user: userEvent.setup() };
};

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, message });

describe('LoadErrorBanner', () => {
  it('다시 시도를 누르면 그 사실을 알린다', async () => {
    const { onRetry, user } = renderBanner(httpError(500, '서버 오류'));

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
