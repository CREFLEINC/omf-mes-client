import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { describeLoadError, LoadErrorBanner } from './load-error-banner';

const t = messages.documentProgress;

const httpError = (status: number, message?: string): ApiRequestError =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const validationError = (code: string, message: string): ApiRequestError =>
  new ApiRequestError({ kind: 'validation', errors: [{ scope: 'screen', code, message }] });

const renderBanner = (error: unknown) => {
  const onRetry = vi.fn();

  render(<LoadErrorBanner error={error} onRetry={onRetry} />);

  return { onRetry, user: userEvent.setup() };
};

describe('describeLoadError', () => {
  it('연결이 끊긴 실패와 서버가 거부한 실패를 가른다', () => {
    expect(describeLoadError({ kind: 'network' })).toBe(messages.httpError.offline);
    expect(describeLoadError({ kind: 'http', status: 403 })).toBe(messages.httpError.forbidden);
  });

  it('서버가 빈 문구를 주면 기본 안내로 채운다', () => {
    expect(describeLoadError({ kind: 'http', status: 500, message: '' })).toBe(
      messages.httpError.description,
    );
  });

  it('서버 문구가 있으면 그대로 낸다', () => {
    expect(describeLoadError({ kind: 'http', status: 500, message: '서버 점검 중입니다' })).toBe(
      '서버 점검 중입니다',
    );
  });

  it('검증·잠금 갈래는 항목 사유를 이어 붙인다', () => {
    const errors = [
      { scope: 'screen' as const, code: 'A', message: '첫째 사유' },
      { scope: 'screen' as const, code: 'B', message: '둘째 사유' },
    ];

    expect(describeLoadError({ kind: 'validation', errors })).toBe('첫째 사유 둘째 사유');
    expect(describeLoadError({ kind: 'stateLocked', errors })).toBe('첫째 사유 둘째 사유');
  });

  it('항목 사유가 비면 기본 안내로 채운다', () => {
    expect(
      describeLoadError({
        kind: 'validation',
        errors: [{ scope: 'screen', code: 'A', message: '' }],
      }),
    ).toBe(messages.httpError.description);
  });

  it('충돌 갈래는 서버 문구를 내고 비면 기본 안내로 채운다', () => {
    expect(
      describeLoadError({ kind: 'conflict', cause: 'user', message: '먼저 저장됐습니다' }),
    ).toBe('먼저 저장됐습니다');
    expect(describeLoadError({ kind: 'conflict', cause: 'user', message: '' })).toBe(
      messages.httpError.description,
    );
  });
});

describe('LoadErrorBanner — 일반 조회 실패', () => {
  it('실패 사실과 「다시 시도」를 함께 낸다', async () => {
    const { onRetry, user } = renderBanner(httpError(500, '일시적인 오류입니다'));

    expect(screen.getByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.getByText('일시적인 오류입니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('권한 없음에는 「다시 시도」를 내지 않는다', () => {
    renderBanner(httpError(403));

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});

describe('LoadErrorBanner — 덮지 않는 문서 유형(400)', () => {
  it('일반 조회 실패와 다른 문면을 낸다', () => {
    renderBanner(httpError(400, '지원하지 않는 유형'));

    expect(screen.getByText(t.errors.unsupportedTitle)).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  it('문면이 일반 조회 실패 문면과 같지 않다', () => {
    expect(t.errors.unsupportedTitle).not.toBe(messages.httpError.loadTitle);
  });

  it('「다시 시도」를 내지 않는다', () => {
    renderBanner(httpError(400, '지원하지 않는 유형'));

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('항목 사유가 실려 온 오류를 유형 갈래로 받지 않는다', () => {
    renderBanner(validationError('SOME_CODE', '항목 사유입니다'));

    expect(screen.queryByText(t.errors.unsupportedTitle)).not.toBeInTheDocument();
    expect(screen.getByText('항목 사유입니다')).toBeInTheDocument();
  });

  it('항목 사유가 실려 온 서버 오류에도 「다시 시도」가 남는다', async () => {
    const { onRetry, user } = renderBanner(validationError('SOME_CODE', '항목 사유입니다'));

    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
