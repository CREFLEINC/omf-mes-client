import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFitCount, useFitTableRows } from './pager';

let boxHeight = 300;
let boxWidth = 500;
let boxHeightFor: ((rendered: number) => number) | null = null;
let rowHeightFor: (rendered: number) => number = () => 40;

const observers: { callback: ResizeObserverCallback; targets: Set<Element> }[] = [];

class FakeResizeObserver {
  private readonly entry: { callback: ResizeObserverCallback; targets: Set<Element> };

  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, targets: new Set() };
    observers.push(this.entry);
  }

  observe(target: Element): void {
    this.entry.targets.add(target);
  }

  unobserve(target: Element): void {
    this.entry.targets.delete(target);
  }

  disconnect(): void {
    this.entry.targets.clear();
  }
}

const resize = (target: Element): void => {
  for (const each of observers) {
    if (each.targets.has(target)) each.callback([], each as unknown as ResizeObserver);
  }
};

const setViewport = (width: number, height: number): void => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};

const isBox = (element: HTMLElement): boolean => element.dataset.box === 'true';

const renderedRows = (element: HTMLElement): number => {
  const box = isBox(element) ? element : element.closest('[data-box="true"]');
  if (box === null) return 0;

  return box.querySelectorAll('tbody > tr, :scope > li').length;
};

beforeEach(() => {
  boxHeight = 300;
  boxWidth = 500;
  rowHeightFor = () => 40;
  boxHeightFor = null;
  observers.length = 0;
  setViewport(1920, 1080);
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!isBox(this)) return 0;

    return boxHeightFor === null ? boxHeight : boxHeightFor(renderedRows(this));
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return isBox(this) ? boxWidth : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.tagName === 'THEAD') return 36;
    if (this.tagName === 'TR' && this.dataset.tall === 'true') return 70;
    if (this.tagName === 'TR' || this.tagName === 'LI') return rowHeightFor(renderedRows(this));

    return 0;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TableProbe = ({
  show = true,
  resetKey,
  tall = [],
}: {
  show?: boolean;
  resetKey?: string;
  tall?: readonly number[];
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const size = useFitTableRows(ref, {
    fallback: 5,
    ...(resetKey === undefined ? {} : { resetKey }),
  });

  return (
    <>
      <output aria-label="size">{size}</output>
      {show ? (
        <div ref={ref} data-box="true">
          <table>
            <thead>
              <tr>
                <th>칸</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: size }, (_, index) => (
                <tr key={index} data-tall={tall.includes(index) ? 'true' : undefined}>
                  <td>{index}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>빈 표</p>
      )}
    </>
  );
};

const ListProbe = () => {
  const ref = useRef<HTMLUListElement>(null);
  const size = useFitCount(ref, { fallback: 5 });

  return (
    <>
      <output aria-label="size">{size}</output>
      <ul ref={ref} data-box="true">
        {Array.from({ length: size }, (_, index) => (
          <li key={index}>{index}</li>
        ))}
      </ul>
    </>
  );
};

const sizeNow = (): number => Number(screen.getByLabelText('size').textContent);

const oscillating = (rendered: number): number => (rendered >= 5 ? 70 : 40);

describe('FR-010 세 칸 쪽 줄 수 — 줄 높이가 줄 수에 따라 바뀌어도 돌지 않는다', () => {
  it('FR-010 세 칸 useFitTableRows 줄 수가 줄었다 늘었다 하면 작은 쪽에 멈춘다(Maximum update depth 없음)', () => {
    rowHeightFor = oscillating;

    render(<TableProbe />);

    expect(sizeNow()).toBe(3);
  });

  it('FR-010 세 칸 useFitCount 도 같다', () => {
    rowHeightFor = oscillating;

    render(<ListProbe />);

    expect(sizeNow()).toBe(4);
  });

  it('FR-010 세 칸 칸 크기가 바뀌면 다시 재고 늘어날 수 있다(1100 → 1920)', () => {
    rowHeightFor = oscillating;
    render(<TableProbe />);
    expect(sizeNow()).toBe(3);

    rowHeightFor = () => 40;
    boxHeight = 600;
    boxWidth = 900;
    setViewport(1100, 768);
    act(() => {
      resize(screen.getByText('칸').closest('[data-box="true"]') as Element);
    });

    expect(sizeNow()).toBe(14);
  });

  it('FR-010 세 칸 P-01-01 스캔 · 인쇄 직후 — 칸 높이가 줄 수에 따라 오르내려도(420 ↔ 384) 작은 쪽에 멈춘다', () => {
    rowHeightFor = () => 44;
    boxHeightFor = (rendered) => (rendered >= 8 ? 384 : 420);

    render(<TableProbe />);

    expect(sizeNow()).toBe(7);
  });

  it('FR-010 세 칸 T054 보기(resetKey)가 바뀌면 천장을 풀어 같은 창 크기에서도 다시 늘어난다', () => {
    rowHeightFor = oscillating;
    const { rerender } = render(<TableProbe resetKey="A|PRINTED|1" />);
    expect(sizeNow()).toBe(3);

    rowHeightFor = () => 40;
    rerender(<TableProbe resetKey="A|PRINTED|1" />);
    expect(sizeNow()).toBe(3);

    rerender(<TableProbe resetKey="A|UNPRINTED|1" />);
    expect(sizeNow()).toBe(6);
  });

  it('FR-010 세 칸 처음 줄어드는 것은 천장을 만들지 않는다 — 줄이 다시 낮아지면 지금처럼 늘어난다', () => {
    const { rerender } = render(<TableProbe />);
    expect(sizeNow()).toBe(6);

    rowHeightFor = () => 70;
    rerender(<TableProbe />);
    expect(sizeNow()).toBe(3);

    rowHeightFor = () => 40;
    rerender(<TableProbe />);
    expect(sizeNow()).toBe(6);
  });

  it('높은 줄 하나 때문에 나머지 줄 자리까지 비우지 않는다 — 실제 줄 높이를 더해 든 만큼', () => {
    render(<TableProbe tall={[0]} />);
    expect(sizeNow()).toBe(5);
  });

  it('FR-010 세 칸 줄 높이가 고르면 지금처럼 칸 높이에 드는 만큼', () => {
    render(<TableProbe />);
    expect(sizeNow()).toBe(6);

    render(<ListProbe />);
    expect(screen.getAllByLabelText('size')[1]).toHaveTextContent('7');
  });

  it('FR-010 세 칸 표 칸이 빈 상태로 갈렸다 다시 서면 새 칸을 지켜본다 — 그 뒤 크기 바뀜에도 다시 잰다', () => {
    const { rerender } = render(<TableProbe />);
    expect(sizeNow()).toBe(6);

    rerender(<TableProbe show={false} />);
    rerender(<TableProbe />);

    boxHeight = 600;
    setViewport(1100, 768);
    act(() => {
      resize(screen.getByText('칸').closest('[data-box="true"]') as Element);
    });

    expect(sizeNow()).toBe(14);
  });
});
