import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaneLayoutToggle, PaneSplitter, usePaneLayout, usePaneSplit } from './po-board';
import { ROW_PICK_CLASS } from './row-pick';
import { PaneHeightSplitter, useSplitOrientation } from './split-orientation';

const STORAGE_KEY = 'test:pane-layout';
const LABELS = { group: '목록·상세 배치', side: '좌우', stack: '상하' };

const Harness = () => {
  const layout = usePaneLayout(STORAGE_KEY);

  return (
    <>
      <PaneLayoutToggle layout={layout.layout} onChange={layout.change} labels={LABELS} />
      <div data-testid="split" className={layout.className} />
    </>
  );
};

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe('usePaneLayout · PaneLayoutToggle(#186)', () => {
  it('처음에는 좌우 배치이고, 고른 배치가 눌린 상태로 보이며 다시 열어도 그 배치다', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);

    expect(screen.queryByRole('button', { name: '더보기' })).toBeNull();
    expect(screen.getByRole('group', { name: LABELS.group })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: LABELS.side })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: LABELS.stack })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByTestId('split')).toHaveClass('po-board-split');
    expect(screen.getByTestId('split')).not.toHaveClass('is-stacked');

    await user.click(screen.getByRole('button', { name: LABELS.stack }));
    expect(screen.getByRole('button', { name: LABELS.stack })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    expect(screen.getByTestId('split')).toHaveClass('is-stacked');
    expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBe('stack');

    unmount();
    render(<Harness />);

    expect(screen.getByTestId('split')).toHaveClass('is-stacked');
    await user.click(screen.getByRole('button', { name: LABELS.side }));
    expect(screen.getByTestId('split')).not.toHaveClass('is-stacked');
    expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBe('side');
  });

  it('저장값이 낯설면 나란히 둔다', () => {
    globalThis.localStorage.setItem(STORAGE_KEY, 'diagonal');
    render(<Harness />);

    expect(screen.getByTestId('split')).not.toHaveClass('is-stacked');
  });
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

const SPLIT_KEY = 'test:pane-split';

const SplitHarness = () => {
  const split = usePaneSplit(SPLIT_KEY, 0.4);

  return (
    <div>
      <PaneSplitter
        label="막대"
        ratio={split.ratio}
        onChange={split.commit}
        onReset={split.reset}
      />
    </div>
  );
};

describe('PaneSplitter — 손잡이 B안', () => {
  it('막대를 두 번 누르면 화면의 기본 비율로 돌아가고 저장값도 바뀐다', () => {
    globalThis.localStorage.setItem(`${SPLIT_KEY}:ratio`, '0.7');
    render(<SplitHarness />);
    const bar = screen.getByRole('separator', { name: '막대' });

    expect(bar).toHaveAttribute('aria-valuenow', '70');
    fireEvent.doubleClick(bar);
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(globalThis.localStorage.getItem(`${SPLIT_KEY}:ratio`)).toBe('0.4');
  });

  it('3:2 기본값 전에 저장한 비율은 지우고 화면의 기본 비율로 연다', () => {
    globalThis.localStorage.setItem(SPLIT_KEY, '0.3');
    render(<SplitHarness />);

    expect(screen.getByRole('separator', { name: '막대' })).toHaveAttribute('aria-valuenow', '40');
    expect(globalThis.localStorage.getItem(SPLIT_KEY)).toBeNull();
  });

  it('끄는 동안만 막대에 is-dragging 이 붙는다 — 커서가 막대를 벗어나도 강조가 남는다', () => {
    render(<SplitHarness />);
    const bar = screen.getByRole('separator', { name: '막대' });

    expect(bar).not.toHaveClass('is-dragging');
    fireEvent.pointerDown(bar, { button: 0, clientX: 10 });
    expect(bar).toHaveClass('is-dragging');
    fireEvent.pointerUp(window);
    expect(bar).not.toHaveClass('is-dragging');
  });
});

describe('PaneHeightSplitter — 손잡이 B안', () => {
  const HeightHarness = () => {
    const layout = useSplitOrientation('test:height');

    return (
      <div>
        <div>목록</div>
        <PaneHeightSplitter
          label="높이 막대"
          height={layout.listHeight}
          onChange={layout.changeListHeight}
          onReset={layout.resetListHeight}
        />
        <output data-testid="height">{String(layout.listHeight)}</output>
      </div>
    );
  };

  it('두 번 누르면 정한 높이를 지워 기본 높이로 돌아간다', () => {
    globalThis.localStorage.setItem('test:height:list-height', '320');
    render(<HeightHarness />);

    expect(screen.getByTestId('height')).toHaveTextContent('320');
    fireEvent.doubleClick(screen.getByRole('separator', { name: '높이 막대' }));
    expect(screen.getByTestId('height')).toHaveTextContent('null');
    expect(globalThis.localStorage.getItem('test:height:list-height')).toBeNull();
  });
});

describe('접힌 목록 줄 이동 [▲ | 위치 | ▼](시안 B · 2026-12-09)', () => {
  const ROWS = ['PO-1', 'PO-2', 'PO-3'];

  const Folded = () => {
    const [picked, setPicked] = useState<string | null>(null);
    const collapse = {
      collapsed: true,
      onToggle: vi.fn(),
      collapseLabel: '목록 접기',
      expandLabel: '목록 펼치기',
      count: ROWS.length,
    };

    return (
      <div className="po-board-split" data-left-collapsed="true">
        <section>
          <div className="po-board-list-head" />
          <table>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row}>
                  <td>
                    <button
                      type="button"
                      className={ROW_PICK_CLASS}
                      aria-current={picked === row ? 'true' : undefined}
                      onClick={() => setPicked(row)}
                    >
                      {row}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <PaneSplitter label="목록 폭" ratio={0.4} onChange={vi.fn()} collapse={collapse} />
        <section data-testid="detail">{picked ?? '없음'}</section>
      </div>
    );
  };

  const paneList = messages.common.paneList;

  it('고른 줄이 없으면 ▲ 는 잠기고 ▼ 가 첫 줄을 고른다 — 이어서 앞뒤 줄로 옮기고 끝에서 잠긴다', async () => {
    const user = userEvent.setup();
    render(<Folded />);

    const group = await screen.findByRole('group', { name: paneList.stepGroup });
    const prev = within(group).getByRole('button', { name: paneList.stepPrev });
    const next = within(group).getByRole('button', { name: paneList.stepNext });
    expect(prev).toBeDisabled();
    expect(group).toHaveTextContent('—/3');

    await user.click(next);
    expect(screen.getByTestId('detail')).toHaveTextContent('PO-1');
    await waitFor(() => expect(group).toHaveTextContent('1/3'));

    await user.click(next);
    await user.click(next);
    expect(screen.getByTestId('detail')).toHaveTextContent('PO-3');
    await waitFor(() => expect(next).toBeDisabled());

    await user.click(prev);
    expect(screen.getByTestId('detail')).toHaveTextContent('PO-2');
    await waitFor(() => expect(group).toHaveTextContent('2/3'));
  });
});
