import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CutHint } from './cut-hint';
import { TableCutHint } from './table-cut-hint';

const FULL = '아주 긴 품목 이름 칸 폭보다 길어 말줄임으로 잘린다';

const setWidths = (element: HTMLElement, client: number, scroll: number): void => {
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: client });
  Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scroll });
};

const hover = (element: HTMLElement): void => {
  fireEvent.pointerOver(element, { pointerType: 'mouse' });
  act(() => {
    vi.advanceTimersByTime(80);
  });
};

const renderTable = (cell = <td style={{ overflowX: 'hidden' }}>{FULL}</td>) =>
  render(
    <>
      <table>
        <tbody>
          <tr>{cell}</tr>
        </tbody>
      </table>
      <TableCutHint />
    </>,
  );

describe('TableCutHint — 표 칸 잘린 글 힌트', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('잘린 칸에 커서를 올리면 곧바로 전체 글을 띄운다', () => {
    renderTable();
    const cell = screen.getByText(FULL);
    setWidths(cell, 100, 240);

    hover(cell);

    expect(screen.getByRole('tooltip')).toHaveTextContent(FULL);
  });

  it('글이 다 보이면 띄우지 않는다', () => {
    renderTable();
    const cell = screen.getByText(FULL);
    setWidths(cell, 240, 240);

    hover(cell);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('칸 안 단추 글이 잘려도 띄운다', () => {
    renderTable(
      <td>
        <button type="button" style={{ overflowX: 'hidden' }}>
          {FULL}
        </button>
      </td>,
    );
    const button = screen.getByRole('button');
    setWidths(button, 100, 240);

    hover(button);

    expect(screen.getByRole('tooltip')).toHaveTextContent(FULL);
  });

  it('커서가 칸을 떠나면 닫는다', () => {
    renderTable();
    const cell = screen.getByText(FULL);
    setWidths(cell, 100, 240);
    hover(cell);

    fireEvent.pointerOut(cell, { relatedTarget: document.body });

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('표 밖의 잘린 글에는 띄우지 않는다', () => {
    render(
      <>
        <p style={{ overflowX: 'hidden' }}>{FULL}</p>
        <TableCutHint />
      </>,
    );
    const text = screen.getByText(FULL);
    setWidths(text, 100, 240);

    hover(text);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('칸에 자체 힌트가 있으면 겹쳐 띄우지 않는다', () => {
    renderTable(
      <td>
        <CutHint text={FULL}>
          <span data-cut-text style={{ overflowX: 'hidden' }}>
            {FULL}
          </span>
        </CutHint>
      </td>,
    );
    const text = screen.getByText(FULL);
    setWidths(text, 100, 240);

    hover(text);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
