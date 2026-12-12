import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { LoadErrorBanner, describeLoadError } from './load-error-banner';

const renderBanner = (error: unknown) => {
  const onRetry = vi.fn();
  render(<LoadErrorBanner error={error} onRetry={onRetry} />);

  return { onRetry, user: userEvent.setup() };
};

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, message });

describe('describeLoadError', () => {
  it('갈래마다 다른 사유를 낸다', () => {
    expect(describeLoadError({ kind: 'network' })).toBe(messages.httpError.offline);
    expect(describeLoadError({ kind: 'http', status: 403 })).toBe(messages.httpError.forbidden);
    expect(describeLoadError({ kind: 'http', status: 500, message: '서버 오류' })).toBe(
      '서버 오류',
    );
  });

  it('서버가 빈 문구를 주면 본문을 지우지 않는다', () => {
    expect(describeLoadError({ kind: 'http', status: 500, message: '' })).toBe(
      messages.httpError.description,
    );
    expect(describeLoadError({ kind: 'validation', errors: [] })).toBe(
      messages.httpError.description,
    );
  });

  it('공백뿐인 문구도 걸러 낸다 — 다듬지 않으면 본문이 빈 배너가 선다', () => {
    expect(describeLoadError({ kind: 'http', status: 500, message: '   ' })).toBe(
      messages.httpError.description,
    );
  });

  it('충돌 사유가 비거나 공백뿐이어도 본문을 지우지 않는다', () => {
    expect(describeLoadError({ kind: 'conflict', cause: 'user', message: '' })).toBe(
      messages.httpError.description,
    );
    expect(describeLoadError({ kind: 'conflict', cause: 'user', message: '  ' })).toBe(
      messages.httpError.description,
    );
    expect(describeLoadError({ kind: 'conflict', cause: 'user', message: '합성 충돌 사유' })).toBe(
      '합성 충돌 사유',
    );
  });

  it('여러 오류를 이을 때 공백뿐인 항목을 잇기 전에 걸러 낸다', () => {
    expect(
      describeLoadError({
        kind: 'validation',
        errors: [{ scope: 'screen', code: 'SYN_CODE_A', message: '  ' }],
      }),
    ).toBe(messages.httpError.description);

    expect(
      describeLoadError({
        kind: 'validation',
        errors: [
          { scope: 'screen', code: 'SYN_CODE_A', message: '  ' },
          { scope: 'screen', code: 'SYN_CODE_B', message: '합성 사유 나' },
        ],
      }),
    ).toBe('합성 사유 나');
  });
});

describe('LoadErrorBanner', () => {
  it('다시 시도를 누르면 그 사실을 알린다', async () => {
    const { onRetry, user } = renderBanner(httpError(500, '서버 오류'));

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('권한 없음에는 다시 시도를 내지 않는다', () => {
    renderBanner(httpError(403));

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});
