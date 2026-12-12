import { type Column, Table } from '@crefle/web-ui';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIT_SCALE_VAR, fitScale, fitWidth, useFitColumns } from './column-fit';

interface Row {
  id: number;
  code: string;
  name: string;
}

const COLUMNS: Column<Row>[] = [
  { key: 'code', header: '코드', width: '200px' },
  { key: 'name', header: '이름' },
];

const observers: { callback: ResizeObserverCallback; target: Element | null }[] = [];

class FakeResizeObserver {
  private readonly entry: { callback: ResizeObserverCallback; target: Element | null };

  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, target: null };
    observers.push(this.entry);
  }

  observe(target: Element): void {
    this.entry.target = target;
  }

  unobserve(): void {}

  disconnect(): void {
    this.entry.target = null;
  }
}

const resizeTo = (element: HTMLElement, width: number): void => {
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
  observers
    .filter((each) => each.target === element)
    .forEach((each) => {
      each.callback([], each as unknown as ResizeObserver);
    });
};

let renders = 0;

const Harness = ({ columns = COLUMNS }: { columns?: Column<Row>[] }) => {
  renders += 1;
  const fit = useFitColumns(columns);

  return (
    <div ref={fit.ref} data-testid="box">
      <Table
        columns={fit.columns}
        rows={[{ id: 1, code: 'A-1', name: '품목' }]}
        getRowId={(row) => String(row.id)}
      />
    </div>
  );
};

beforeEach(() => {
  renders = 0;
  observers.length = 0;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fitScale', () => {
  it('폭 없는 열까지 들어갈 자리가 있으면 정한 폭 그대로다', () => {
    expect(fitScale([200, null], 400, false)).toBe(1);
  });

  it('자리가 모자라면 폭 없는 열 몫을 남기고 정한 폭을 줄인다', () => {
    expect(fitScale([200, null], 220, false)).toBe(0.5);
  });

  it('모든 열에 폭이 있으면 상자 폭에 맞춰 늘이거나 줄인다', () => {
    expect(fitScale([100, 100], 300, false)).toBe(1.5);
    expect(fitScale([100, 100], 100, false)).toBe(0.5);
  });

  it('가로 스크롤 표는 줄이지 않는다', () => {
    expect(fitScale([100, 100], 100, true)).toBe(1);
  });

  it('상자 폭을 모르면 정한 폭 그대로다', () => {
    expect(fitScale([200, null], 0, false)).toBe(1);
  });
});

describe('useFitColumns', () => {
  it('px 폭 열은 상자 배율을 따르는 폭으로, 폭 없는 열은 그대로 넘긴다', () => {
    render(<Harness />);

    const widths = Array.from(screen.getByRole('table').querySelectorAll('col')).map(
      (col) => (col as HTMLElement).style.width,
    );
    expect(widths).toEqual([fitWidth(200), '']);
  });

  it('상자 폭이 바뀌면 표를 다시 그리지 않고 배율만 바꾼다', () => {
    render(<Harness />);
    const box = screen.getByTestId('box');
    const before = renders;

    resizeTo(box, 220);
    expect(box.style.getPropertyValue(FIT_SCALE_VAR)).toBe('0.5');

    resizeTo(box, 400);
    expect(box.style.getPropertyValue(FIT_SCALE_VAR)).toBe('1');
    expect(renders).toBe(before);
  });

  it('열 폭이 바뀌면 마지막으로 잰 상자 폭으로 배율을 다시 낸다', () => {
    const { rerender } = render(<Harness />);
    const box = screen.getByTestId('box');
    resizeTo(box, 320);
    expect(box.style.getPropertyValue(FIT_SCALE_VAR)).toBe('1');

    rerender(
      <Harness
        columns={[
          { key: 'code', header: '코드', width: '400px' },
          { key: 'name', header: '이름' },
        ]}
      />,
    );

    expect(box.style.getPropertyValue(FIT_SCALE_VAR)).toBe('0.5');
  });
});
