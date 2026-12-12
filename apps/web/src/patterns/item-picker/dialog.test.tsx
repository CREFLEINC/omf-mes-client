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

import { ItemPickerDialog } from './dialog';
import { ITEM_PAGE_SIZE } from './queries';

const t = messages.itemPicker;

const ITEMS_PATH = '/mdm/items';
const CODE_VALUES_PATH = '/mdm/code-values';
const BALANCES_PATH = '/inventory/balances';

const pathOf = (request: Request): string => new URL(request.url).pathname;

const item = (itemId: number, itemCode: string, itemName: string) => ({
  itemId,
  itemCode,
  itemName,
  itemTypeCode: 'FINISHED',
  baseUomId: 8401,
  isActive: true,
});

const ITEMS = [
  item(8301, 'SYN-ITEM-01', '합성 품목 가'),
  item(8302, 'SYN-ITEM-02', '합성 품목 나'),
];

interface Options {
  searches?: URL[];
  total?: number;
  typeFails?: boolean;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (request) => pathOf(request) === CODE_VALUES_PATH,
    respond: () =>
      options.typeFails === true
        ? jsonResponse({ message: '실패' }, { status: 500 })
        : jsonResponse({
            items: [
              { code: 'FINISHED', codeName: '제품' },
              { code: 'RAW_MATERIAL', codeName: '원자재' },
            ],
            page: { page: 1, size: 100, total: 2 },
          }),
  },
  {
    match: (request) => pathOf(request) === ITEMS_PATH,
    respond: (request) => {
      options.searches?.push(new URL(request.url));

      return jsonResponse({
        items: ITEMS,
        page: { page: 1, size: ITEM_PAGE_SIZE, total: options.total ?? ITEMS.length },
      });
    },
  },
  {
    match: (request) => pathOf(request) === BALANCES_PATH,
    respond: () =>
      jsonResponse({
        items: [{ itemId: 8301, availableQty: 480, ownershipTypeCode: 'OWNED' }],
        page: { page: 1, size: 50, total: 1 },
      }),
  },
];

const renderDialog = (
  props: Partial<Parameters<typeof ItemPickerDialog>[0]> = {},
  options: Options = {},
) =>
  renderWithProviders(
    <ItemPickerDialog
      multiple
      onClose={props.onClose ?? vi.fn()}
      onConfirm={props.onConfirm ?? vi.fn()}
      {...props}
    />,
    { fetch: createStubFetch(routes(options)), route: '/' },
  );

const dialog = () => within(screen.getByRole('dialog'));

describe('ItemPickerDialog — 조회를 언제 보내는가', () => {
  it('열자마자 고른 유형의 첫 쪽을 보이되 검색어 축은 싣지 않는다', async () => {
    const searches: URL[] = [];
    renderDialog({}, { searches });

    expect(await dialog().findByRole('checkbox', { name: 'SYN-ITEM-01' })).toBeInTheDocument();
    expect(searches).toHaveLength(1);
    expect(searches[0]?.searchParams.has('q')).toBe(false);
  });

  it('치는 동안에는 부르지 않고 「찾기」에서 한 번 더 나간다', async () => {
    const user = userEvent.setup();
    const searches: URL[] = [];
    renderDialog({}, { searches });

    await waitFor(() => {
      expect(searches).toHaveLength(1);
    });

    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    expect(searches).toHaveLength(1);

    await user.click(dialog().getByRole('button', { name: t.search }));

    await waitFor(() => {
      expect(searches).toHaveLength(2);
    });
  });

  it('중지된 품목을 부르지 않고, 받은 기본 유형을 싣는다', async () => {
    const user = userEvent.setup();
    const searches: URL[] = [];
    renderDialog({ defaultItemTypeCode: 'FINISHED' }, { searches });

    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    await user.click(dialog().getByRole('button', { name: t.search }));

    await waitFor(() => {
      expect(searches).toHaveLength(2);
    });

    const sent = searches.at(-1);

    expect(sent?.searchParams.get('includeInactive')).toBeNull();
    expect(sent?.searchParams.get('itemTypeCode')).toBe('FINISHED');
    expect(sent?.searchParams.get('size')).toBe(String(ITEM_PAGE_SIZE));
  });

  it('「전체」면 유형을 싣지 않는다', async () => {
    const user = userEvent.setup();
    const searches: URL[] = [];
    renderDialog({}, { searches });

    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    await user.click(dialog().getByRole('button', { name: t.search }));

    await waitFor(() => {
      expect(searches).toHaveLength(2);
    });

    expect(searches.at(-1)?.searchParams.has('itemTypeCode')).toBe(false);
  });
});

describe('ItemPickerDialog — 유형 선택지', () => {
  it('코드 그룹에서 받은 유형을 그대로 세운다', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(await dialog().findByRole('combobox', { name: t.typeLabel }));

    expect(await screen.findByRole('option', { name: '제품' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '원자재' })).toBeInTheDocument();
  });

  it('유형을 못 받으면 그 사실을 적되 검색은 막지 않는다', async () => {
    const user = userEvent.setup();
    const searches: URL[] = [];
    renderDialog({}, { searches, typeFails: true });

    expect(await dialog().findByText(t.typeFailed)).toBeInTheDocument();

    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    await user.click(dialog().getByRole('button', { name: t.search }));

    await waitFor(() => {
      expect(searches.length).toBeGreaterThan(1);
    });
  });
});

describe('ItemPickerDialog — 고르기', () => {
  const search = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    await user.click(dialog().getByRole('button', { name: t.search }));
    await dialog().findByRole('checkbox', { name: 'SYN-ITEM-01' });
  };

  it('고르지 않으면 확인을 누를 수 없고, 군더더기 안내를 두지 않는다', async () => {
    const user = userEvent.setup();
    renderDialog();

    await search(user);

    expect(dialog().getByRole('button', { name: t.add })).toBeDisabled();
    expect(dialog().queryByText(t.selectedCount(0))).not.toBeInTheDocument();
  });

  it('기본 창은 오른쪽 위 닫기를 그대로 두고, `compact` 창만 뺀다', async () => {
    const user = userEvent.setup();
    const { unmount } = renderDialog();

    await search(user);
    expect(dialog().getByRole('button', { name: '닫기' })).toBeInTheDocument();

    unmount();
    renderDialog({ compact: true });
    await search(user);

    expect(dialog().queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('여러 개를 골라 한 번에 넘긴다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderDialog({ onConfirm });

    await search(user);
    await user.click(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' }));
    await user.click(dialog().getByRole('checkbox', { name: 'SYN-ITEM-02' }));
    await user.click(dialog().getByRole('button', { name: t.add }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it('줄 아무 곳이나 누르면 그 품목을 고른다', async () => {
    const user = userEvent.setup();
    renderDialog({ multiple: false });

    await search(user);
    await user.click(dialog().getByText('합성 품목 가'));

    expect(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' })).toBeChecked();

    await user.click(dialog().getByText('합성 품목 가'));

    expect(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' })).not.toBeChecked();
  });

  it('단일 선택이면 앞의 고름을 밀어낸다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderDialog({ multiple: false, onConfirm });

    await search(user);
    await user.click(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' }));
    await user.click(dialog().getByRole('checkbox', { name: 'SYN-ITEM-02' }));

    expect(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' })).not.toBeChecked();

    await user.click(dialog().getByRole('button', { name: t.replace }));

    expect(onConfirm.mock.calls[0]?.[0]).toEqual([expect.objectContaining({ itemId: 8302 })]);
  });

  it('이미 담긴 품목에 표식만 달고 고를 수 있게 둔다', async () => {
    const user = userEvent.setup();
    renderDialog({ addedItemIds: [8301] });

    await search(user);

    expect(dialog().getByText(new RegExp(t.alreadyAdded, 'u'))).toBeInTheDocument();
    expect(dialog().getByRole('checkbox', { name: 'SYN-ITEM-01' })).toBeEnabled();
  });
});

describe('ItemPickerDialog — 쪽 이동', () => {
  it('전체 건수와 보이는 범위를 적고 다음 쪽으로 넘긴다', async () => {
    const user = userEvent.setup();
    const searches: URL[] = [];
    renderDialog({}, { searches, total: 37 });

    await user.type(dialog().getByLabelText(t.keywordLabel), 'SYN');
    await user.click(dialog().getByRole('button', { name: t.search }));

    expect(await dialog().findByText(t.page.range(1, ITEM_PAGE_SIZE, 37))).toBeInTheDocument();

    await user.click(dialog().getByRole('button', { name: t.page.next }));

    await waitFor(() => {
      expect(searches.at(-1)?.searchParams.get('page')).toBe('2');
    });
  });
});
