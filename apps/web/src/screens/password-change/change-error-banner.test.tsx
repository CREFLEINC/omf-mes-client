import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChangeErrorBanner, toBannerContent } from './change-error-banner';
import type { ChangeOutcome } from './change-outcome';
import { currentMismatchBody, errorItemsBody, fieldErrorBody } from './fixtures';

const t = messages.passwordChange;

const renderBanner = (outcome: ChangeOutcome, onRetry = vi.fn()) => {
  const result = render(<ChangeErrorBanner outcome={outcome} onRetry={onRetry} />);

  return { ...result, onRetry };
};

const retryButton = () => screen.queryByRole('button', { name: messages.common.retry });

describe('ChangeErrorBanner — 배너가 서는 갈래와 서지 않는 갈래', () => {
  it('현재 비밀번호 불일치에는 배너가 서지 않는다', () => {
    expect(toBannerContent({ kind: 'network' })).not.toBeNull();

    expect(toBannerContent({ kind: 'currentMismatch' })).toBeNull();

    const { container } = renderBanner({ kind: 'currentMismatch' });

    expect(container).toBeEmptyDOMElement();
  });

  it('통신 실패는 이미 바뀌었을 수 있음을 알리고 다시 시도를 준다', () => {
    renderBanner({ kind: 'network' });

    expect(screen.getByText(t.banner.networkUnconfirmed)).toBeInTheDocument();
    expect(screen.getByText(t.banner.networkUnconfirmed).textContent).toContain(
      '이미 바뀌었을 수 있습니다',
    );
    expect(retryButton()).toBeInTheDocument();
  });

  it('다시 시도를 누르면 그 자리를 지나 되보낸다', async () => {
    const onRetry = vi.fn();

    renderBanner({ kind: 'network' }, onRetry);

    retryButton()?.click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('가를 근거가 없으면 공용 안내와 다시 시도가 서고 상태 코드는 나오지 않는다', () => {
    const { container } = renderBanner({ kind: 'unknown', status: 500 });

    expect(screen.getByText(messages.httpError.description)).toBeInTheDocument();
    expect(retryButton()).toBeInTheDocument();
    expect(container.textContent).not.toContain('500');
  });
});

describe('ChangeErrorBanner — 서버가 준 검증 오류(400)', () => {
  it('입력칸이 있는 이름뿐이면 배너가 서지 않는다', () => {
    expect(
      toBannerContent({ kind: 'invalid', errors: fieldErrorBody('newPassword').errors }),
    ).toBeNull();
  });

  it('모르는 이름과 화면 수준 오류는 배너에 선다', () => {
    renderBanner({
      kind: 'invalid',
      errors: errorItemsBody([
        {
          scope: 'field',
          field: 'unknownField',
          code: 'SYN_CODE_H',
          message: '합성 모르는 칸 문구입니다.',
        },
        ...currentMismatchBody().errors,
      ]).errors,
    });

    expect(screen.getByText(/합성 모르는 칸 문구입니다\./)).toBeInTheDocument();
    expect(screen.getByText(/합성 실패 문구입니다\./)).toBeInTheDocument();
  });

  it('서버가 준 문구가 있으면 다시 시도를 두지 않는다', () => {
    renderBanner({ kind: 'invalid', errors: currentMismatchBody().errors });

    expect(screen.getByText(/합성 실패 문구입니다\./)).toBeInTheDocument();
    expect(retryButton()).toBeNull();
  });

  it('빈 문구만 오면 공용 안내와 다시 시도가 선다', () => {
    renderBanner({
      kind: 'invalid',
      errors: errorItemsBody([
        { scope: 'field', field: 'newPassword', code: 'SYN_CODE_I', message: '   ' },
        { scope: 'screen', code: 'SYN_CODE_J', message: '' },
      ]).errors,
    });

    expect(screen.getByText(messages.httpError.description)).toBeInTheDocument();
    expect(retryButton()).toBeInTheDocument();
  });
});

describe('ChangeErrorBanner — 안내와 컨트롤이 같은 곳을 가리킨다', () => {
  const outcomes: [string, ChangeOutcome][] = [
    ['통신 실패', { kind: 'network' }],
    ['가를 근거 없음', { kind: 'unknown', status: 500 }],
    ['검증 실패(서버 문구)', { kind: 'invalid', errors: currentMismatchBody().errors }],
    [
      '검증 실패(빈 문구 폴백)',
      {
        kind: 'invalid',
        errors: errorItemsBody([{ scope: 'screen', code: 'SYN_CODE_K', message: ' ' }]).errors,
      },
    ],
  ];

  it.each(outcomes)('%s — 다시 시도를 권하는 문구와 버튼의 유무가 일치한다', (_label, outcome) => {
    renderBanner(outcome);

    const text = document.body.textContent ?? '';
    const advisesRetry = text.includes('다시 시도');
    const hasRetryButton = retryButton() !== null;

    expect(hasRetryButton).toBe(advisesRetry);
  });

  it('권하는 갈래와 권하지 않는 갈래가 둘 다 있다', () => {
    expect(toBannerContent({ kind: 'network' })?.canRetry).toBe(true);
    expect(
      toBannerContent({ kind: 'invalid', errors: currentMismatchBody().errors })?.canRetry,
    ).toBe(false);
  });
});

describe('ChangeErrorBanner — 제목과 본문이 서로를 부정하지 않는다', () => {
  it('통신 실패 배너의 제목이 실패를 단언하지 않는다', () => {
    expect(toBannerContent({ kind: 'invalid', errors: currentMismatchBody().errors })?.title).toBe(
      t.banner.failureTitle,
    );

    const network = toBannerContent({ kind: 'network' });

    expect(network?.title).not.toBe(t.banner.failureTitle);
    expect(network?.title).not.toContain('바꾸지 못');

    renderBanner({ kind: 'network' });

    expect(screen.getByText(t.banner.unconfirmedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.banner.failureTitle)).toBeNull();
  });

  it('단언하는 제목은 서버가 값을 거절한 갈래에만 쓴다', () => {
    expect(toBannerContent({ kind: 'invalid', errors: currentMismatchBody().errors })?.title).toBe(
      t.banner.failureTitle,
    );

    expect(toBannerContent({ kind: 'unknown', status: 500 })?.title).toBe(
      t.banner.unconfirmedTitle,
    );
    expect(toBannerContent({ kind: 'network' })?.title).toBe(t.banner.unconfirmedTitle);
  });
});
