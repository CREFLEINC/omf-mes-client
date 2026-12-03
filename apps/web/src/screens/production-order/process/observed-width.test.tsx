import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useObservedWidth } from './observed-width';

/* 시험 환경에는 ResizeObserver 가 없다 — 지켜보는 요소와 알림을 손으로 다룬다. */
const observers: { target: Element | null; notify: () => void; disconnected: boolean }[] = [];
class FakeResizeObserver {
  private entry: { target: Element | null; notify: () => void; disconnected: boolean };
  constructor(callback: () => void) {
    this.entry = { target: null, notify: callback, disconnected: false };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.target = target;
  }
  disconnect() {
    this.entry.disconnected = true;
  }
}

const Probe = ({ version }: { version: number }) => {
  const box = useObservedWidth<HTMLDivElement>();
  return (
    <>
      <div key={version} ref={box.ref} data-testid="box" />
      <output>{box.width}</output>
    </>
  );
};

const setWidth = (element: HTMLElement, width: number) =>
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });

afterEach(() => {
  observers.length = 0;
  vi.unstubAllGlobals();
});

describe('useObservedWidth', () => {
  it('요소가 새로 그려지면 옛 요소를 놓고 새 요소를 잰다(배치 단추가 숨은 채로 남던 문제 · 2026-12-02)', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const { rerender } = render(<Probe version={1} />);
    const first = screen.getByTestId('box');
    setWidth(first, 900);
    act(() => observers[0]!.notify());
    expect(screen.getByRole('status')).toHaveTextContent('900');

    rerender(<Probe version={2} />);
    const second = screen.getByTestId('box');
    expect(second).not.toBe(first);
    expect(observers[0]!.disconnected).toBe(true);
    const current = observers.find((entry) => entry.target === second && !entry.disconnected);
    expect(current).toBeDefined();
    setWidth(second, 1300);
    act(() => current!.notify());
    expect(screen.getByRole('status')).toHaveTextContent('1300');
  });

  it('폭 0(아직 그려지지 않음)은 버리고 직전 값을 지킨다', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    render(<Probe version={1} />);
    const box = screen.getByTestId('box');
    setWidth(box, 800);
    act(() => observers[0]!.notify());
    setWidth(box, 0);
    act(() => observers[0]!.notify());
    expect(screen.getByRole('status')).toHaveTextContent('800');
  });
});
