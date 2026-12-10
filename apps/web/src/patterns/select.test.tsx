import { messages } from '@omf-mes/i18n';
import type { SelectOption } from '@crefle/web-ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { filterOptions, type PagedOption, PagedSelect, Select, type SelectPage } from './select';

const many = ['합성 가', '합성 나', '합성 다', 'SYN-A', 'SYN-B', 'SYN-C'].map((label, index) => ({
  value: `v${String(index)}`,
  label,
}));

const Harness = ({ options = many, initial = null as string | null, searchable = false }) => {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <label htmlFor="pick">합성 칸</label>
      <Select
        id="pick"
        options={options}
        value={value}
        onChange={setValue}
        placeholder="고르세요"
        searchable={searchable}
      />
      <output data-testid="value">{value ?? ''}</output>
    </>
  );
};

describe('Select — 선택지가 많으면 검색창', () => {
  it('5개 이하는 검색창 없이 디자인 시스템 그대로다', async () => {
    const user = userEvent.setup();
    render(<Harness options={many.slice(0, 5)} />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));

    expect(screen.getAllByRole('option')).toHaveLength(5);
    expect(
      screen.queryByRole('searchbox', { name: messages.common.selectSearch }),
    ).not.toBeInTheDocument();
  });

  it('searchable 이면 5개 이하여도 검색창을 둔다(불량 유형 칸 · 2026-11-02)', async () => {
    const user = userEvent.setup();
    render(<Harness options={many.slice(0, 2)} searchable />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    expect(
      await screen.findByRole('searchbox', { name: messages.common.selectSearch }),
    ).toBeInTheDocument();
  });

  it('검색창에 초점을 줄 때 화면을 굴리지 않는다 — 굴리면 움직임에 목록이 바로 닫힌다(omf-all-around#454)', async () => {
    const user = userEvent.setup();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<Harness />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    const search = await screen.findByRole('searchbox', { name: messages.common.selectSearch });

    expect(search).toHaveFocus();
    expect(focus.mock.contexts.filter((element) => element === search).length).toBeGreaterThan(0);
    focus.mock.calls.forEach((args, index) => {
      if (focus.mock.contexts[index] === search) expect(args[0]).toEqual({ preventScroll: true });
    });
    focus.mockRestore();
  });

  it('5개를 넘으면 목록 맨 위 검색창에 초점이 가고, 쳐서 거른 줄을 클릭해 고른다', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    const search = await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    expect(search).toHaveFocus();
    const listbox = screen.getByRole('listbox');
    expect(listbox.firstElementChild).toContainElement(search);

    await user.type(search, 'syn');
    /* 줄 글자 앞에는 디자인 시스템의 체크 아이콘 이름(`check`)이 붙어 있다. */
    expect(
      within(listbox)
        .getAllByRole('option')
        .map((o) => o.textContent?.replace(/^check/, '')),
    ).toEqual(['SYN-A', 'SYN-B', 'SYN-C']);

    await user.click(within(listbox).getByRole('option', { name: /SYN-B$/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('v4');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('검색창에서 ↓ · Enter 로 고르고, 다시 펼치면 검색어가 비어 있다', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    await user.keyboard('합성');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(screen.getByTestId('value')).toHaveTextContent('v1');
    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    expect(
      await screen.findByRole('searchbox', { name: messages.common.selectSearch }),
    ).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(6);
  });

  it('맞는 줄이 없으면 알리고, 고른 이름은 칸에 남는다', async () => {
    const user = userEvent.setup();
    render(<Harness initial="v0" />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    await user.keyboard('없는말');

    expect(screen.getByText(messages.common.selectNoMatch)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '합성 칸' })).toHaveTextContent('합성 가');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('v0');
  });
});

describe('filterOptions', () => {
  it('묶음 안을 거르고, 남은 줄이 없는 묶음은 뺀다', () => {
    const grouped = [
      { label: '묶음 1', options: many.slice(0, 3) },
      { label: '묶음 2', options: many.slice(3) },
    ];
    expect(filterOptions(grouped, ' syn-a ')).toEqual([{ label: '묶음 2', options: [many[3]] }]);
    expect(filterOptions(grouped, '')).toBe(grouped);
  });
});

describe('PagedSelect — 서버에서 쪽 단위로', () => {
  /** 120건 · 쪽마다 50건 — 검색어는 이름에 든 것만. */
  const all = Array.from({ length: 120 }, (_, index) => ({
    value: String(index + 1),
    label: `ITEM-${String(index + 1).padStart(3, '0')}`,
    data: { id: index + 1 },
  }));
  const fetchPage = vi.fn(async (query: string, page: number): Promise<SelectPage> => {
    const matched = all.filter((o) => o.label.includes(query.toUpperCase()));
    return { options: matched.slice((page - 1) * 50, page * 50), total: matched.length };
  });

  const PagedHarness = ({
    initial = null as string | null,
    selectedOption = null as SelectOption | null,
    onOptionChange = (() => {}) as (option: PagedOption) => void,
    onSearchEnter = undefined as ((query: string) => void) | undefined,
  }) => {
    const [value, setValue] = useState<string | null>(initial);
    return (
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <label htmlFor="paged">품목 칸</label>
        <PagedSelect
          id="paged"
          queryKey={['paged-test']}
          fetchPage={fetchPage}
          value={value}
          onChange={setValue}
          onOptionChange={onOptionChange}
          selectedOption={selectedOption}
          leadingOptions={[{ value: '', label: '전체' }]}
          placeholder="고르세요"
          {...(onSearchEnter !== undefined ? { onSearchEnter } : {})}
        />
        <output data-testid="value">{value ?? ''}</output>
      </QueryClientProvider>
    );
  };

  const optionTexts = () =>
    screen.getAllByRole('option').map((o) => o.textContent?.replace(/^check/, ''));

  /** jsdom 은 높이가 없다 — 바닥까지 내린 것처럼 꾸민다. */
  const scrollToEnd = (listbox: HTMLElement) => {
    Object.defineProperty(listbox, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(listbox, 'clientHeight', { configurable: true, value: 300 });
    listbox.scrollTop = 700;
    fireEvent.scroll(listbox);
  };

  beforeEach(() => {
    fetchPage.mockClear();
  });

  it('접힌 칸은 받지 않고 고른 이름만 보인다', () => {
    render(<PagedHarness initial="77" selectedOption={{ value: '77', label: 'ITEM-077' }} />);

    expect(screen.getByRole('combobox', { name: '품목 칸' })).toHaveTextContent('ITEM-077');
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('펼치면 첫 쪽만 받고, 목록 끝에 닿으면 다음 쪽을 잇는다', async () => {
    const user = userEvent.setup();
    render(<PagedHarness />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(51));
    expect(optionTexts()[0]).toBe('전체');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenLastCalledWith('', 1);

    scrollToEnd(screen.getByRole('listbox'));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(101));
    expect(fetchPage).toHaveBeenLastCalledWith('', 2);

    scrollToEnd(screen.getByRole('listbox'));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(121));
    /* 총계에 닿으면 더 부르지 않는다. */
    scrollToEnd(screen.getByRole('listbox'));
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('검색어는 서버로 묻고, 고른 줄의 원본 행을 돌려준다', async () => {
    const user = userEvent.setup();
    const onOptionChange = vi.fn();
    render(<PagedHarness onOptionChange={onOptionChange} />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    await user.keyboard('item-11');

    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith('item-11', 1));
    await waitFor(() =>
      expect(optionTexts()).toEqual(Array.from({ length: 10 }, (_, i) => `ITEM-11${String(i)}`)),
    );

    await user.click(screen.getByRole('option', { name: /ITEM-113$/ }));
    expect(screen.getByTestId('value')).toHaveTextContent('113');
    expect(onOptionChange).toHaveBeenCalledWith(expect.objectContaining({ data: { id: 113 } }));
    expect(screen.getByRole('combobox', { name: '품목 칸' })).toHaveTextContent('ITEM-113');
  });

  /* 조회 줄의 품목 검색 — 친 글자로 바로 찾는다(사용자 지시 2026-12-10 · 라우팅). */
  it('onSearchEnter 를 주면 검색창의 Enter 가 줄을 고르지 않고 친 글자를 넘기고 닫는다', async () => {
    const user = userEvent.setup();
    const onSearchEnter = vi.fn();
    render(<PagedHarness onSearchEnter={onSearchEnter} />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    /* 받기 전에 바로 Enter — 종전에는 「전체」를 골랐다. */
    await user.keyboard(' item-11 {Enter}');

    expect(onSearchEnter).toHaveBeenCalledWith('item-11');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('');
  });

  it('onSearchEnter 가 있어도 ↓ 로 줄을 옮긴 뒤의 Enter 는 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    const onSearchEnter = vi.fn();
    render(<PagedHarness onSearchEnter={onSearchEnter} />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    await user.keyboard('item-11');
    await waitFor(() => expect(optionTexts()[0]).toBe('ITEM-110'));
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onSearchEnter).not.toHaveBeenCalled();
    expect(screen.getByTestId('value')).toHaveTextContent('111');
  });

  it('맞는 것이 없으면 알린다', async () => {
    const user = userEvent.setup();
    render(<PagedHarness />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
    await user.keyboard('없는말');

    expect(await screen.findByText(messages.common.selectNoMatch)).toBeInTheDocument();
  });
});

/* 펼친 목록은 펼친 자리에 고정된다 — 화면을 굴리면 선택 칸에서 떨어져 떠 있었다(사용자 2026-11-02). */
describe('Select — 화면이 굴러 선택 칸이 움직이면 닫힌다', () => {
  it.each([
    ['5개 이하(디자인 시스템 그대로)', many.slice(0, 3)],
    ['5개 초과(검색창)', many],
  ])('%s', async (_name, options) => {
    const user = userEvent.setup();
    render(<Harness options={options} />);

    const trigger = screen.getByLabelText('합성 칸');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // 펼칠 때 나는 구르기 · 목록 안 구르기처럼 선택 칸이 그대로면 닫지 않는다.
    act(() => {
      screen.getByRole('listbox').dispatchEvent(new Event('scroll'));
      document.body.dispatchEvent(new Event('scroll'));
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // 화면이 굴러 선택 칸이 위로 40px 움직였다.
    trigger.getBoundingClientRect = () => new DOMRect(0, -40, 100, 40);
    act(() => {
      document.body.dispatchEvent(new Event('scroll'));
    });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  });
});

describe('Select — 화면 끝의 칸도 목록이 화면 안에 펼쳐진다(omf-all-around#454)', () => {
  it('목록이 오른쪽 · 아래로 넘치면 화면 안으로 당기고 칸 위로 펼친다 — 마우스를 올려도 표가 굴러 닫히지 않게', async () => {
    const user = userEvent.setup();
    const root = document.documentElement;
    const width = vi.spyOn(root, 'clientWidth', 'get').mockReturnValue(1000);
    const height = vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(800);
    const rect = (left: number, top: number, w: number, h: number) =>
      ({ left, top, width: w, height: h, right: left + w, bottom: top + h, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    let listHeight = 290;
    let resize: (() => void) | undefined;
    /* 시험 환경에는 ResizeObserver 가 없다 — 크기가 바뀐 것을 직접 알린다. */
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const boxes = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        /* 목록은 옮긴 자리(style)가 있으면 그 자리에 있다. */
        if (this.getAttribute('role') === 'listbox')
          return rect(
            this.style.left === '' ? 900 : parseFloat(this.style.left),
            this.style.top === '' ? 700 : parseFloat(this.style.top),
            210,
            listHeight,
          );
        if (this.getAttribute('role') === 'combobox') return rect(900, 660, 120, 32);
        return rect(0, 0, 0, 0);
      });
    render(<Harness />);

    await user.click(screen.getByRole('combobox', { name: '합성 칸' }));
    const listbox = await screen.findByRole('listbox');

    await waitFor(() => {
      expect(listbox.style.left).toBe('782px');
    });
    /* 칸(위 끝 660) 위로 펼쳐 아래 끝이 칸 바로 위에 온다 — 디자인 시스템이 먼저 뒤집어 둘 수도 있어 범위로 본다. */
    const bottomOf = () => parseFloat(listbox.style.top) + listHeight;
    expect(bottomOf()).toBeGreaterThanOrEqual(652);
    expect(bottomOf()).toBeLessThanOrEqual(660);

    /* 걸러서 목록이 줄면 칸 바로 위에 다시 붙인다(떨어져 뜨지 않게). */
    listHeight = 100;
    resize?.();
    expect(bottomOf()).toBeGreaterThanOrEqual(652);
    expect(bottomOf()).toBeLessThanOrEqual(660);
    boxes.mockRestore();
    vi.unstubAllGlobals();
    width.mockRestore();
    height.mockRestore();
  });
});

describe('PagedSelect — 화면 끝의 칸도 목록이 화면 안에 펼쳐진다(omf-all-around#461)', () => {
  it('목록이 오른쪽 · 아래로 넘치면 화면 안으로 당기고 칸 위로 펼친다', async () => {
    const user = userEvent.setup();
    const root = document.documentElement;
    const width = vi.spyOn(root, 'clientWidth', 'get').mockReturnValue(1000);
    const height = vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(800);
    const rect = (left: number, top: number, w: number, h: number) =>
      ({ left, top, width: w, height: h, right: left + w, bottom: top + h, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const boxes = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        /* 목록은 옮긴 자리(style)가 있으면 그 자리에 있다. */
        if (this.getAttribute('role') === 'listbox')
          return rect(
            this.style.left === '' ? 900 : parseFloat(this.style.left),
            this.style.top === '' ? 700 : parseFloat(this.style.top),
            210,
            290,
          );
        if (this.getAttribute('role') === 'combobox') return rect(900, 660, 120, 32);
        return rect(0, 0, 0, 0);
      });
    const fetchPage = async (): Promise<SelectPage> => ({
      options: [{ value: '1', label: 'ITEM-001' }],
      total: 1,
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <label htmlFor="edge">품목 칸</label>
        <PagedSelect id="edge" queryKey={['edge-test']} fetchPage={fetchPage} value={null} placeholder="고르세요" />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    const listbox = await screen.findByRole('listbox');

    await waitFor(() => {
      expect(listbox.style.left).toBe('782px');
    });
    /* 칸(위 끝 660) 바로 위 — 아래 끝이 652~660 사이. */
    const bottom = parseFloat(listbox.style.top) + 290;
    expect(bottom).toBeGreaterThanOrEqual(652);
    expect(bottom).toBeLessThanOrEqual(660);
    boxes.mockRestore();
    width.mockRestore();
    height.mockRestore();
  });
});
