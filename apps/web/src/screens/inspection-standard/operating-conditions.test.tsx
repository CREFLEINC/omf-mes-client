import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { OperatingConditions } from './operating-conditions';

/* omf-all-around#482 — 검사 생략 안내는 「운영 조건」 제목 줄(제목 오른쪽)에, 저장 오류 알림은 제목 줄 밖 그대로. */
describe('OperatingConditions — 제목 오른쪽 안내', () => {
  it('headNote 는 제목과 같은 줄에, banner 는 제목 줄 밖에 그린다', () => {
    render(
      <OperatingConditions
        cells={[]}
        isEditing={false}
        headNote={<p role="status">생략 안내</p>}
        banner={<p>저장 오류</p>}
      />,
    );
    const head = screen.getByRole('heading', { name: '운영 조건' }).parentElement;
    expect(head).toContainElement(screen.getByRole('status'));
    expect(head).not.toContainElement(screen.getByText('저장 오류'));
  });

  it('headNote 가 없으면 제목 줄에는 제목만 있다', () => {
    render(<OperatingConditions cells={[]} isEditing={false} />);
    const head = screen.getByRole('heading', { name: '운영 조건' }).parentElement;
    expect(head?.children).toHaveLength(1);
  });
});
