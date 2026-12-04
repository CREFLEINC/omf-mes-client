import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HUB_ACTIONS_ID } from './hub-actions';
import { SplitOrientationToggle, useSplitOrientation } from './split-orientation';

/** 창 폭을 흉내 낸다 — `(max-width: …)`, `(min-width: …)` 질의가 맞는지 정한다. */
const stubWidth = (width: number) => {
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('max-width')
        ? width <= Number(/max-width: (\d+)px/.exec(query)?.[1])
        : width >= Number(/min-width: (\d+)px/.exec(query)?.[1]),
      media: query,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    })),
  );
  return listeners;
};

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.getElementById(HUB_ACTIONS_ID)?.remove();
});

const mountHubActions = () => {
  const target = document.createElement('div');
  target.id = HUB_ACTIONS_ID;
  document.body.append(target);
  return target;
};

/* 배치 단추는 「⋯」에 접지 않고 [좌우 | 상하] 붙임 단추로 탭 줄에 늘 보인다(사용자 지시 2026-12-04). */
describe('목록 · 상세 배치', () => {
  it('배치 단추는 「더보기」 없이 탭 줄에 [좌우 | 상하]로 늘 보인다', async () => {
    stubWidth(1536);
    const target = mountHubActions();
    render(<SplitOrientationToggle orientation="row" onChange={vi.fn()} />);

    const group = await screen.findByRole('group', { name: '목록·상세 배치' });
    expect(target).toContainElement(group);
    expect(group).toHaveClass('segmented');
    expect(screen.queryByRole('button', { name: '더보기' })).toBeNull();
    expect(screen.getByRole('button', { name: '좌우' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '상하' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('탭 묶음 밖이면 그리지 않고, inline 이면 그 자리에 세운다', () => {
    stubWidth(1536);
    const { unmount } = render(<SplitOrientationToggle orientation="row" onChange={vi.fn()} />);
    expect(screen.queryByRole('group', { name: '목록·상세 배치' })).toBeNull();

    unmount();
    render(<SplitOrientationToggle orientation="row" onChange={vi.fn()} inline />);
    expect(screen.getByRole('group', { name: '목록·상세 배치' })).toBeInTheDocument();
  });

  it('고른 배치를 남기고 다시 읽는다', () => {
    stubWidth(1536);
    const { result } = renderHook(() => useSplitOrientation('test:layout'));
    expect(result.current.orientation).toBe('row');
    act(() => result.current.change('column'));
    expect(result.current.orientation).toBe('column');
    expect(window.localStorage.getItem('test:layout')).toBe('column');
  });

  it('1440px 이상에서는 단추가 고른 배치를 보이고 좌우를 고를 수 있다', async () => {
    stubWidth(1440);
    mountHubActions();
    const onChange = vi.fn();
    render(<SplitOrientationToggle orientation="column" onChange={onChange} />);

    const side = await screen.findByRole('button', { name: '좌우' });
    expect(side).toBeEnabled();
    expect(side).toHaveAttribute('aria-pressed', 'false');
    await userEvent.setup().click(side);
    expect(onChange).toHaveBeenCalledWith('row');
  });

  it('⛔ 고른 배치를 다시 눌러도 알리지 않는다', async () => {
    stubWidth(1536);
    mountHubActions();
    const onChange = vi.fn();
    render(<SplitOrientationToggle orientation="row" onChange={onChange} />);

    await userEvent.setup().click(await screen.findByRole('button', { name: '좌우' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('1440px보다 좁으면 단추는 상하를 눌린 상태로 보이고, 좌우는 사유와 함께 끈다', async () => {
    stubWidth(1366);
    mountHubActions();
    render(<SplitOrientationToggle orientation="row" onChange={vi.fn()} />);

    const side = await screen.findByRole('button', { name: '좌우' });
    expect(side).toHaveAttribute('aria-pressed', 'false');
    expect(side).toBeDisabled();
    expect(side).toHaveAttribute('title', '창이 좁아 상하로 배치됩니다.');
    expect(screen.getByRole('button', { name: '상하' })).toHaveAttribute('aria-pressed', 'true');
  });
});
