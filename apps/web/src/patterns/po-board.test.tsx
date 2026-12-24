import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaneSplitter } from './po-board';

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe('PaneSplitter — 가로 막대(#193)', () => {
  it('horizontal 이면 가로 막대로 읽히고 ↑·↓ 로 비율을 옮긴다', () => {
    const onChange = vi.fn();
    render(<PaneSplitter label="막대" ratio={0.4} onChange={onChange} orientation="horizontal" />);
    const bar = screen.getByRole('separator', { name: '막대' });

    expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(bar, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.42));
    fireEvent.keyDown(bar, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.38));
  });

  it('기본은 세로 막대이고 ←·→ 로 비율을 옮긴다', () => {
    const onChange = vi.fn();
    render(<PaneSplitter label="막대" ratio={0.4} onChange={onChange} />);
    const bar = screen.getByRole('separator', { name: '막대' });

    expect(bar).toHaveAttribute('aria-orientation', 'vertical');
    fireEvent.keyDown(bar, { key: 'ArrowDown' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(bar, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.42));
  });
});
