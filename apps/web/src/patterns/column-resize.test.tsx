import { type Column, Table } from '@crefle/web-ui';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useColumnWidths } from './column-resize';

interface Row {
  id: number;
  code: string;
  name: string;
  qty: number;
}

const COLUMNS: Column<Row>[] = [
  { key: 'code', header: '코드', width: '120px' },
  { key: 'name', header: '이름' },
  { key: 'qty', header: '수량', width: '88px', align: 'end' },
];

const STORAGE_KEY = 'test:columns';

const Harness = ({
  columns = COLUMNS,
  split,
  fitContent = false,
}: {
  columns?: Column<Row>[];
  split?: 'is-side' | 'is-stacked' | 'erp-data-list-only-split';
  fitContent?: boolean;
}) => {
  const resizable = useColumnWidths(STORAGE_KEY, columns, { fitContent });

  const box = (
    <div data-testid="box" style={resizable.style}>
      <Table
        columns={resizable.columns}
        rows={[{ id: 1, code: 'A-1', name: '품목', qty: 3 }]}
        getRowId={(row) => String(row.id)}
      />
    </div>
  );

  return split === undefined ? box : <div className={`po-board-split ${split}`}>{box}</div>;
};

const renderedColWidths = (): (string | undefined)[] =>
  Array.from(screen.getByRole('table').querySelectorAll('col')).map((col) => {
    const width = (col as HTMLElement).style.width;

    return width === '' ? undefined : width;
  });

const handleOf = (header: string): HTMLElement => {
  const handle = screen.getByRole('columnheader', { name: header }).querySelector('.col-resizer');
  if (!(handle instanceof HTMLElement)) throw new Error(`${header} 손잡이가 없다`);

  return handle;
};

const drag = (header: string, startWidth: number, dx: number): void => {
  const cell = screen.getByRole('columnheader', { name: header });
  vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue({ width: startWidth } as DOMRect);
  fireEvent(handleOf(header), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
  fireEvent(window, new MouseEvent('pointermove', { clientX: 500 + dx }));
  fireEvent(window, new MouseEvent('pointerup'));
};

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useColumnWidths', () => {
  it('손잡이를 끌면 그 열의 폭이 바뀌고 브라우저에 남는다', () => {
    render(<Harness />);

    drag('코드', 120, 60);

    expect(renderedColWidths()).toEqual(['180px', undefined, '88px']);
    expect(screen.getByTestId('box').style.getPropertyValue('--col-grow')).toBe('60px');
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ code: 180 });
  });

  it('끄는 동안은 화면의 열 폭만 옮기고, 놓을 때 한 번 저장한다(성능 점검 중-8)', () => {
    render(<Harness />);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const cell = screen.getByRole('columnheader', { name: '코드' });
    vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue({ width: 120 } as DOMRect);

    fireEvent(handleOf('코드'), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 530 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 560 }));

    expect(renderedColWidths()).toEqual(['180px', undefined, '88px']);
    expect(screen.getByTestId('box').style.getPropertyValue('--col-grow')).toBe('60px');
    expect(setItem).not.toHaveBeenCalled();

    fireEvent(window, new MouseEvent('pointerup'));

    expect(setItem).toHaveBeenCalledTimes(1);
    expect(renderedColWidths()).toEqual(['180px', undefined, '88px']);
  });

  it('손잡이를 두 번 누르면 그 열만 원래 폭으로 돌아간다', () => {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code: 180, qty: 60 }));
    render(<Harness />);

    expect(renderedColWidths()).toEqual(['180px', undefined, '60px']);

    fireEvent.doubleClick(handleOf('코드'));

    expect(renderedColWidths()).toEqual(['120px', undefined, '60px']);
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({ qty: 60 });
  });

  it('흡수하는 열을 끌면 흡수하는 채로 지킬 폭만 늘고, 놓으면 끌기 표시가 풀린다', () => {
    render(<Harness />);

    drag('이름', 200, 40);

    expect(renderedColWidths()).toEqual(['120px', undefined, '88px']);
    expect(screen.getByTestId('box').style.getPropertyValue('--col-floor')).toBe('448px');
    expect(document.body).not.toHaveClass('po-board-resizing');
  });
});
