import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LoginErrorBanner, type LoginErrorBannerProps } from './login-error-banner';

const t = messages.login;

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

const banner = (): HTMLElement => screen.getByRole('alert');
const queryRetry = (): HTMLElement | null =>
  screen.queryByRole('button', { name: messages.common.retry });

describe('LoginErrorBanner', () => {
  it('로그인 정보 오류는 자격을 확인하라고 말한다', () => {
    renderBanner({ outcome: { kind: 'credentials' } });

    expect(banner()).toHaveTextContent(t.banner.credentialsTitle);
    expect(banner()).toHaveTextContent(t.banner.credentials);
  });

  it('서버 오류는 자격이 틀렸다고 말하지 않는다', () => {
    renderBanner({ outcome: { kind: 'server' } });

    expect(banner()).toHaveTextContent(t.banner.serverTitle);
    expect(banner()).toHaveTextContent(t.banner.server);
    expect(banner()).not.toHaveTextContent(t.banner.credentials);
  });

  it('두 갈래의 제목이 서로 겹치지 않는다', () => {
    const titles = [t.banner.credentialsTitle, t.banner.serverTitle];

    expect(new Set(titles).size).toBe(titles.length);
  });

  it('로그인 정보 오류에는 「다시 시도」가 서지 않는다', () => {
    renderBanner({ outcome: { kind: 'credentials' } });

    expect(queryRetry()).toBeNull();
  });

  it('서버 오류에는 「다시 시도」가 서고, 누르면 되먹임이 돈다', async () => {
    const { user, onRetry } = renderBanner({ outcome: { kind: 'server' } });

    const retry = queryRetry();

    expect(retry).not.toBeNull();

    await user.click(retry as HTMLElement);

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('갈래가 안고 온 원인이 화면에 새지 않는다', () => {
    const secret = 'SYN-INTERNAL-CAUSE-01';

    renderBanner({ outcome: { kind: 'server', cause: new Error(secret) } });

    expect(banner()).not.toHaveTextContent(secret);
  });

  it('배너가 이음매를 스스로 갖는다', () => {
    const { container } = render(
      <LoginErrorBanner outcome={{ kind: 'server' }} onRetry={vi.fn()} />,
    );

    expect(container.querySelector('.banner-slot')).not.toBeNull();
  });
});
