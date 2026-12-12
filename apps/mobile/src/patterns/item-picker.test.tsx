import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { itemRoutes } from '../test/master-routes';
import { ItemPicker } from './item-picker';

const manyItems = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    itemId: 9000 + index + 1,
    itemCode: `MANY-${String(index + 1)}`,
    itemName: `품목${String(index + 1)}`,
    fifoPolicyCode: 'FIFO',
  }));

const page = { page: 1, size: 50, total: 0 };

const mount = (fetch = createStubFetch(itemRoutes(manyItems(120)))) =>
  renderWithProviders(<ItemPicker onPick={vi.fn()} onCancel={vi.fn()} />, { fetch });

describe('품목 찾기', () => {
  it('찾는 말을 이어 적는 동안에는 묻지 않는다', async () => {
    const asked: string[] = [];
    const user = userEvent.setup();
    mount(
      createStubFetch([
        {
          match: (req) => new URL(req.url).pathname === '/mdm/items',
          respond: (req) => {
            asked.push(new URL(req.url).searchParams.get('q') ?? '');
            return jsonResponse({ items: [], page });
          },
        },
      ]),
    );
    await screen.findByLabelText('품목 검색');

    await waitFor(() => {
      expect(asked.length).toBeGreaterThan(0);
    });
    const opened = asked.length;
    await user.type(screen.getByLabelText('품목 검색'), 'ABC');

    await waitFor(() => {
      expect(asked).toContain('ABC');
    });

    expect(asked.slice(opened)).toEqual(['ABC']);
  });

  it('더보기로 다음 쪽을 이어 붙인다', async () => {
    const user = userEvent.setup();
    mount();

    expect(await screen.findByRole('button', { name: 'MANY-1 품목1' })).toBeTruthy();
    const more = await screen.findByRole('button', { name: '더보기 (+70)' });
    expect(screen.queryByRole('button', { name: 'MANY-51 품목51' })).toBeNull();

    await user.click(more);

    expect(await screen.findByRole('button', { name: 'MANY-51 품목51' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'MANY-1 품목1' })).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: '더보기 (+20)' }));

    expect(await screen.findByRole('button', { name: 'MANY-120 품목120' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /더보기/ })).toBeNull();
  });

  it('찾은 결과도 쪽으로 나뉘고 말을 지우면 다시 센다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('button', { name: '더보기 (+70)' });

    await user.type(screen.getByLabelText('품목 검색'), 'MANY-1');

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /더보기/ })).toBeNull();
    });
    expect(screen.queryByRole('button', { name: 'MANY-2 품목2' })).toBeNull();

    await user.clear(screen.getByLabelText('품목 검색'));

    expect(await screen.findByRole('button', { name: '더보기 (+70)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'MANY-2 품목2' })).toBeTruthy();
  });

  it('찾는 말을 지우면 펼친 것이 첫 쪽으로 접힌다', async () => {
    const user = userEvent.setup();
    mount();

    await user.click(await screen.findByRole('button', { name: '더보기 (+70)' }));
    expect(await screen.findByRole('button', { name: 'MANY-51 품목51' })).toBeTruthy();

    await user.type(screen.getByLabelText('품목 검색'), 'MANY-1');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'MANY-2 품목2' })).toBeNull();
    });

    await user.clear(screen.getByLabelText('품목 검색'));

    expect(await screen.findByRole('button', { name: '더보기 (+70)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'MANY-51 품목51' })).toBeNull();
  });

  it('지우기를 누르면 칸에서 포커스를 거둔다', async () => {
    const user = userEvent.setup();
    mount();

    const field = await screen.findByLabelText('품목 검색');
    await user.type(field, 'MANY-1');
    expect(field).toHaveFocus();

    await user.click(screen.getByRole('button', { name: '지우기' }));

    expect(field).not.toHaveFocus();
  });

  it('맨 위로 단추가 목록을 처음으로 되돌린다', async () => {
    const user = userEvent.setup();
    const scrolled: string[] = [];
    mount();
    await screen.findByRole('button', { name: '더보기 (+70)' });

    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        scrolled.push(this.textContent?.slice(0, 12) ?? '');
      },
    });

    try {
      await user.click(screen.getByRole('button', { name: '맨 위로' }));

      expect(scrolled).toEqual(['품목 선택']);
    } finally {
      if (original === undefined) {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      } else {
        Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      }
    }
  });
});
