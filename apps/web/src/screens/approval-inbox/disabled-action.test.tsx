import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DisabledAction } from './disabled-action';

const REASON = '열기: 이 화면은 아직 관리웹에 없습니다';

describe('DisabledAction', () => {
  it('사유가 그 버튼의 접근 설명이 된다', () => {
    render(<DisabledAction label="열기" reason={REASON} />);

    expect(screen.getByRole('button', { name: '열기' })).toHaveAccessibleDescription(REASON);
  });

  it('사유가 감춰지지 않은 글자로 함께 선다', () => {
    render(<DisabledAction label="열기" reason={REASON} />);

    expect(screen.getByText(REASON)).toBeVisible();
  });

  it('버튼이 실제로 잠긴다', () => {
    render(<DisabledAction label="열기" reason={REASON} />);

    expect(screen.getByRole('button', { name: '열기' })).toBeDisabled();
  });

  it('주 액션으로 잠기면 부 액션과 다른 위계로 그려진다', () => {
    render(
      <>
        <DisabledAction label="승인" reason="승인: 막힘" variant="filled" />
        <DisabledAction label="열기" reason={REASON} />
      </>,
    );

    const primary = screen.getByRole('button', { name: '승인' });
    const secondary = screen.getByRole('button', { name: '열기' });

    expect(primary.className).not.toBe(secondary.className);
    expect(primary).toBeDisabled();
    expect(primary).toHaveAccessibleDescription('승인: 막힘');
  });

  it('크기를 지정하지 않으면 기본 크기이고, 지정하면 그 크기로 그려진다', () => {
    render(
      <>
        <DisabledAction label="승인" reason="승인: 막힘" />
        <DisabledAction label="열기" reason={REASON} size="sm" />
      </>,
    );

    expect(screen.getByRole('button', { name: '승인' }).className).not.toBe(
      screen.getByRole('button', { name: '열기' }).className,
    );
  });

  it('사유가 서로 다르면 설명도 갈린다 — 한 문구로 뭉개지 않는다', () => {
    render(
      <>
        <DisabledAction label="열기" reason="열기: 이 대상은 열 수 있는 화면이 없습니다" />
        <DisabledAction label="닫기" reason={REASON} />
      </>,
    );

    expect(screen.getByRole('button', { name: '열기' })).toHaveAccessibleDescription(
      '열기: 이 대상은 열 수 있는 화면이 없습니다',
    );
    expect(screen.getByRole('button', { name: '닫기' })).toHaveAccessibleDescription(REASON);
  });
});
