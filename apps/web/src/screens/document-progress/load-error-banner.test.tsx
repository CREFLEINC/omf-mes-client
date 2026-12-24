import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner } from './load-error-banner';

const httpError = (status: number, message?: string): ApiRequestError =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const validationError = (code: string, message: string): ApiRequestError =>
  new ApiRequestError({ kind: 'validation', errors: [{ scope: 'screen', code, message }] });

const renderBanner = (error: unknown) => {
  const onRetry = vi.fn();

  render(<LoadErrorBanner error={error} onRetry={onRetry} />);

  return { onRetry, user: userEvent.setup() };
};

describe('LoadErrorBanner — 일반 조회 실패', () => {
  it('실패 사실과 「다시 시도」를 함께 낸다', async () => {
    const { onRetry, user } = renderBanner(httpError(500, '일시적인 오류입니다'));

    expect(screen.getByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.getByText('일시적인 오류입니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('LoadErrorBanner — 덮지 않는 문서 유형(400)', () => {
  it('항목 사유가 실려 온 서버 오류에도 「다시 시도」가 남는다', async () => {
    const { onRetry, user } = renderBanner(validationError('SOME_CODE', '항목 사유입니다'));

    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
