import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../test/api-harness';
import { ItemName, ItemNameSpec, ItemSpec, itemSpecColumn } from './item-spec';

const item = (itemId: number, itemCode: string, erpSpec: string | null) => ({
  itemId,
  itemCode,
  itemName: `합성 품목 ${String(itemId)}`,
  erpSpec,
});

const setup = (children: React.ReactNode) => {
  const requested: string[] = [];
  const pathOf = (request: Request): string => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/mdm/items/1',
      respond: (request) => {
        requested.push(request.url);
        return jsonResponse({ item: item(1, 'SYN-1', ' 12x30 BLACK ') });
      },
    },
    {
      match: (request) => pathOf(request) === '/mdm/items/2',
      respond: () => jsonResponse({ item: item(2, 'SYN-2', null) }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/items/3',
      respond: () => jsonResponse({ message: '실패' }, { status: 404 }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/items',
      respond: () =>
        jsonResponse({
          items: [item(11, 'SYN-10', '앞부분만 같은 품목'), item(10, 'SYN-1', '정확히 같은 품목')],
          page: { page: 1, size: 100, total: 2 },
        }),
    },
  ];
  renderWithProviders(<>{children}</>, { fetch: createStubFetch(routes) });
  return { requested };
};

describe('품목 규격 표시', () => {
  it('품목 식별자로 품목명과 규격을 보이고 같은 품목은 한 번만 조회한다', async () => {
    const { requested } = setup(
      <>
        <ItemName of={{ itemId: 1 }} />
        <ItemSpec of={{ itemId: 1 }} />
      </>,
    );

    expect(await screen.findByText('합성 품목 1')).toBeInTheDocument();
    expect(screen.getByText('12x30 BLACK')).toBeInTheDocument();
    expect(requested).toHaveLength(1);
  });

  it('품목코드로 찾을 때 코드가 정확히 같은 품목의 규격만 쓴다', async () => {
    setup(<ItemSpec of={{ itemCode: 'SYN-1' }} />);

    expect(await screen.findByText('정확히 같은 품목')).toBeInTheDocument();
  });

  it.each([
    ['규격이 비어 있으면', { itemId: 2 }],
    ['품목이 없으면', { itemId: null }],
    ['조회하지 못하면', { itemId: 3 }],
  ])('%s 「—」를 보인다', async (_name, ref) => {
    setup(<ItemSpec of={ref} />);

    await waitFor(() => expect(screen.getByText('—')).toBeInTheDocument(), { timeout: 4000 });
  });

  it('한 줄 표기는 규격이 있을 때만 뒤에 붙인다', async () => {
    setup(
      <>
        <ItemNameSpec name="이름 가" of={{ itemSpec: '규격 가' }} />
        <ItemNameSpec name="이름 나" of={{ itemSpec: null }} />
      </>,
    );

    expect(screen.getByText('이름 가 · 규격 가')).toBeInTheDocument();
    expect(screen.getByText('이름 나')).toBeInTheDocument();
  });

  it('품목이 없는 줄은 규격 칸을 비운다', () => {
    const column = itemSpecColumn<number>(() => null);

    expect(column.header).toBe(messages.common.itemSpec);
    expect(column.render?.(0, 0)).toBeNull();
  });
});
