import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HUB_ACTIONS_ID } from './hub-actions';
import { SplitOrientationToggle } from './split-orientation';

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

describe('목록 · 상세 배치', () => {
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
});
