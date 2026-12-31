import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Steady } from './steady';

describe('확인하는 동안 앞 화면 유지', () => {
  it('확인이 끝난 뒤에만 새 내용으로 바꾼다', () => {
    const { rerender } = render(<Steady holds={false}>앞 결과</Steady>);

    rerender(<Steady holds>{null}</Steady>);
    expect(screen.getByText('앞 결과')).toBeInTheDocument();

    rerender(<Steady holds={false}>새 결과</Steady>);
    expect(screen.queryByText('앞 결과')).toBeNull();
    expect(screen.getByText('새 결과')).toBeInTheDocument();
  });
});
