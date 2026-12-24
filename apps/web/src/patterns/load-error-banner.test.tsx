import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LoadErrorBanner } from './load-error-banner';
import { ApiRequestError } from './request';

describe('LoadErrorBanner', () => {
  it('배너와 다시 시도를 낸다', async () => {
    const onRetry = vi.fn();
    render(<LoadErrorBanner error={new ApiRequestError({ kind: 'network' })} onRetry={onRetry} />);

    expect(screen.getByText('목록을 불러오지 못했습니다')).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: '다시 시도' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
