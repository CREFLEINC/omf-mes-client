import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner } from './load-error';

const httpError = (status: number, message?: string): ApiRequestError =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const retry = (): HTMLElement => screen.getByRole('button', { name: messages.common.retry });

describe('LoadErrorBanner', () => {
  it('조회 실패는 다시 시도를 낸다', async () => {
    const onRetry = vi.fn();
    render(<LoadErrorBanner error={httpError(500)} onRetry={onRetry} />);

    await userEvent.setup().click(retry());

    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByText(messages.httpError.loadTitle)).toBeInTheDocument();
  });
});
