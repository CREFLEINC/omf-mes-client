import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { ItemPicker } from './item-picker';
import type { SelectedItem } from './types';

const t = messages.emergencyWorkOrder.itemPicker;
const dialogText = messages.itemPicker;

const SELECTED: SelectedItem = {
  itemId: 5001,
  itemCode: 'SYN-ITEM-0001',
  itemName: '합성 품목',
  baseUomId: 11,
};

const pathOf = (request: Request): string => new URL(request.url).pathname;

const routes = (searches: URL[], calls: URL[], items?: unknown[]): StubRoute[] => [
  {
    match: (request) => {
      calls.push(new URL(request.url));

      return false;
    },
    respond: () => jsonResponse({}),
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [{ code: 'FINISHED', codeName: '제품' }],
        page: { page: 1, size: 100, total: 1 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/items',
    respond: (request) => {
      searches.push(new URL(request.url));

      const rows = items ?? [
        {
          itemId: 5001,
          itemCode: 'SYN-ITEM-0001',
          itemName: '합성 품목',
          itemTypeCode: 'FINISHED',
          baseUomId: 11,
          isActive: true,
        },
      ];

      return jsonResponse({ items: rows, page: { page: 1, size: 20, total: rows.length } });
    },
  },
];

const renderPicker = (
  selected: SelectedItem | null = null,
  options: { items?: unknown[] } = {},
) => {
  const onSelect = vi.fn();
  const searches: URL[] = [];
  const calls: URL[] = [];

  renderWithProviders(<ItemPicker selected={selected} onSelect={onSelect} />, {
    fetch: createStubFetch(routes(searches, calls, options.items)),
    route: '/',
  });

  return { onSelect, searches, calls, user: userEvent.setup() };
};

const openDialog = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByLabelText(t.label));
  await screen.findByRole('dialog');
};

describe('ItemPicker', () => {
  it('고르기 전에는 칸이 비어 있고 무엇을 할지 자리표시로 말한다', () => {
    renderPicker();

    const field = screen.getByLabelText(t.label);
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', t.placeholder);
  });

  it('만들 수 없는 품목을 빼려고 Routing 보유를 싣는다', async () => {
    const { searches, user } = renderPicker();

    await openDialog(user);

    await waitFor(() => {
      expect(searches.length).toBeGreaterThan(0);
    });
    expect(searches[0]?.searchParams.get('hasRouting')).toBe('true');
  });

  it('가용 재고를 부르지 않는다', async () => {
    const { calls, user } = renderPicker();

    await openDialog(user);
    await waitFor(() => {
      expect(calls.some((url) => url.pathname === '/mdm/items')).toBe(true);
    });

    expect(calls.some((url) => url.pathname === '/inventory/balances')).toBe(false);
  });

  it('⛔ 고른 품목의 기준 단위를 함께 들고 간다 — 수량이 어느 단위인지가 사실이다', async () => {
    const { onSelect, user } = renderPicker();

    await openDialog(user);
    const dialog = within(screen.getByRole('dialog'));
    await user.click(await dialog.findByRole('checkbox', { name: 'SYN-ITEM-0001' }));
    await user.click(dialog.getByRole('button', { name: t.confirm }));

    expect(onSelect).toHaveBeenCalledWith(SELECTED);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('고른 뒤에는 그 품목이 칸의 값으로 선다', () => {
    renderPicker(SELECTED);

    expect(screen.getByLabelText(t.label)).toHaveValue(
      `${SELECTED.itemCode} · ${SELECTED.itemName}`,
    );
  });

  it('0건일 때 만들 수 있는 품목만 보인다는 사실을 말한다', async () => {
    const { user } = renderPicker(null, { items: [] });

    await openDialog(user);

    expect(await screen.findByText(t.empty)).toBeInTheDocument();
  });

  it('고른 품목을 지울 수 있다', async () => {
    const { onSelect, user } = renderPicker(SELECTED);

    await user.click(screen.getByRole('button', { name: t.clear }));

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('창을 닫기만 하면 고른 값을 건드리지 않는다', async () => {
    const { onSelect, user } = renderPicker(SELECTED);

    await openDialog(user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: dialogText.cancel }),
    );

    expect(onSelect).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
