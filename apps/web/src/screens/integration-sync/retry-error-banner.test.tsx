import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ApiError } from '@omf-mes/api-client';
import { describe, expect, it, vi } from 'vitest';

import { RetryErrorBanner } from './retry-error-banner';

const renderBanner = (error: ApiError | null, lockedAt?: string | null) => {
  const onReload = vi.fn();
  render(<RetryErrorBanner error={error} onReload={onReload} lockedAt={lockedAt} />);

  return { onReload, user: userEvent.setup() };
};

describe('RetryErrorBanner — 충돌 3값', () => {
  it('충돌은 다시 조회하면 풀리므로 그 수단을 함께 낸다', async () => {
    const { onReload, user } = renderBanner({ kind: 'conflict', cause: 'user', message: '' });

    await user.click(screen.getByRole('button', { name: '다시 조회' }));

    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
