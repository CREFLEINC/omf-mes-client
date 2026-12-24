import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner } from './load-error-banner';

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

describe('LoadErrorBanner', () => {
  it('실패 제목과 다시 시도를 함께 낸다', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();

    render(<LoadErrorBanner error={httpError(500, '')} onRetry={onRetry} />);

    expect(screen.getByText(messages.httpError.loadTitle)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
