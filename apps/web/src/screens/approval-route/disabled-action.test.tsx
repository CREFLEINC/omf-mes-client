import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DisabledAction } from './disabled-action';

const REASON = '저장: 고친 내용이 없습니다. 값을 바꾸면 저장할 수 있습니다.';

describe('DisabledAction', () => {
  it('사유가 그 버튼의 접근 설명이 된다', () => {
    render(<DisabledAction label="저장" reason={REASON} />);

    expect(screen.getByRole('button', { name: '저장' })).toHaveAccessibleDescription(REASON);
  });

  it('사유가 감춰지지 않은 글자로 함께 선다', () => {
    render(<DisabledAction label="저장" reason={REASON} />);

    expect(screen.getByText(REASON)).toBeVisible();
  });

  it('버튼이 실제로 잠긴다', () => {
    render(<DisabledAction label="저장" reason={REASON} />);

    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('주 액션 자리는 기본 변형과 다르게 그린다', () => {
    render(
      <>
        <DisabledAction label="등록" reason={REASON} variant="filled" />
        <DisabledAction label="저장" reason={REASON} />
      </>,
    );

    expect(screen.getByRole('button', { name: '등록' }).className).not.toBe(
      screen.getByRole('button', { name: '저장' }).className,
    );
  });

  it('배치 클래스를 감싸는 칸에 붙인다', () => {
    const { container } = render(
      <DisabledAction label="사용 중지" reason={REASON} className="form-actions-secondary" />,
    );

    expect(container.querySelector('.field-cell.form-actions-secondary')).not.toBeNull();
  });
});
