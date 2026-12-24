import { messages } from '@omf-mes/i18n';
import type { SelectOption } from '@crefle/web-ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type PagedOption, PagedSelect, type SelectPage } from './select';

describe('PagedSelect — 서버에서 쪽 단위로', () => {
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

  it('onSearchEnter 를 주면 검색창의 Enter 가 줄을 고르지 않고 친 글자를 넘기고 닫는다', async () => {
    const user = userEvent.setup();
    const onSearchEnter = vi.fn();
    render(<PagedHarness onSearchEnter={onSearchEnter} />);

    await user.click(screen.getByRole('combobox', { name: '품목 칸' }));
    await screen.findByRole('searchbox', { name: messages.common.selectSearch });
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
});
