import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChangeErrorBanner } from './change-error-banner';
import type { ChangeOutcome } from './change-outcome';

const renderBanner = (outcome: ChangeOutcome, onRetry = vi.fn()) => {
  const result = render(<ChangeErrorBanner outcome={outcome} onRetry={onRetry} />);

  return { ...result, onRetry };
};

const retryButton = () => screen.queryByRole('button', { name: messages.common.retry });

describe('ChangeErrorBanner — 배너가 서는 갈래와 서지 않는 갈래', () => {
  it('다시 시도를 누르면 그 자리를 지나 되보낸다', async () => {
    const onRetry = vi.fn();

    renderBanner({ kind: 'network' }, onRetry);

    retryButton()?.click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
