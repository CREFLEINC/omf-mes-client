import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LoginErrorBanner, type LoginErrorBannerProps } from './login-error-banner';

const renderBanner = (overrides: Partial<LoginErrorBannerProps> = {}) => {
  const props: LoginErrorBannerProps = {
    outcome: { kind: 'credentials' },
    onRetry: vi.fn(),
    ...overrides,
  };
  const user = userEvent.setup();

  render(<LoginErrorBanner {...props} />);

  return { user, ...props };
};
const queryRetry = (): HTMLElement | null =>
  screen.queryByRole('button', { name: messages.common.retry });

describe('LoginErrorBanner', () => {
  it('서버 오류에는 「다시 시도」가 서고, 누르면 되먹임이 돈다', async () => {
    const { user, onRetry } = renderBanner({ outcome: { kind: 'server' } });

    const retry = queryRetry();

    expect(retry).not.toBeNull();

    await user.click(retry as HTMLElement);

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
