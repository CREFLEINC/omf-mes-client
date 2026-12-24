import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { ErpBomScreen } from './screen';
import type { Bom, ErpBomComponent } from './types';

const t = messages.erpBom;
const ROUTE = '/system/erp-data/boms';
const BOMS_PATH = '/planning/boms';

const bom = (overrides: Partial<Bom> = {}): Bom => ({
  bomId: 501,
  parentItemId: 7001,
  bomCode: 'SYN-BOM',
  bomVersion: 2,
  statusCode: 'CONFIRMED',
  isDefault: true,
  effectiveFrom: '2026-10-01',
  effectiveTo: null,
  baseQty: 1,
  baseUomId: 8101,
  ...overrides,
});

const component = (overrides: Partial<ErpBomComponent> = {}): ErpBomComponent => ({
  bomComponentId: 9001,
  bomId: 501,
  componentItemId: 7101,
  routingOperationId: 4444,
  actualUseProcessId: null,
  requiredQty: 2.5,
  uomId: 8101,
  scrapRate: 0.05,
  isMandatory: true,
  lotTraceRequired: true,
  backflushAllowed: false,
  sequenceNo: 1,
  erpChildItemSeq: 0,
  ...overrides,
});

const ITEMS: Record<string, { itemCode: string; itemName: string }> = {
  '7001': { itemCode: 'SYN-PARENT', itemName: '합성 모품목' },
  '7101': { itemCode: 'SYN-CHILD-1', itemName: '합성 자품목 1' },
  '7102': { itemCode: 'SYN-CHILD-2', itemName: '합성 자품목 2' },
  '7201': { itemCode: 'SYN-GRAND-1', itemName: '합성 손품목 1' },
  '7301': { itemCode: 'SYN-GREAT-1', itemName: '합성 증손품목 1' },
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const page = (items: unknown[]) => ({ items, page: { page: 1, size: 100, total: items.length } });

const references: StubRoute[] = [
  {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: (request) => {
      const group = new URL(request.url).searchParams.get('codeGroupCode');
      return jsonResponse(
        page(
          group === 'ITEM_TYPE'
            ? [
                { codeValueId: 1, code: 'RAW_MATERIAL', codeName: '원자재', displayOrder: 1 },
                { codeValueId: 2, code: 'FINISHED', codeName: '제품', displayOrder: 2 },
                { codeValueId: 3, code: 'MERCHANDISE', codeName: '상품', displayOrder: 3 },
                {
                  codeValueId: 4,
                  code: 'SUBSIDIARY_MATERIAL',
                  codeName: '부자재',
                  displayOrder: 4,
                },
                { codeValueId: 5, code: 'SEMI_FINISHED', codeName: '반제품', displayOrder: 5 },
              ]
            : [],
        ),
      );
    },
  },
  {
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () => jsonResponse(page([{ uomId: 8101, uomCode: 'SYN-EA', isActive: true }])),
  },
  {
    match: (request) =>
      request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
    respond: (request) => {
      const id = new URL(request.url).pathname.split('/').at(-1) ?? '';
      const found = ITEMS[id];
      return found === undefined
        ? jsonResponse({ message: 'not found' }, { status: 404 })
        : jsonResponse({ item: { itemId: Number(id), ...found } });
    },
  },
  {
    match: (request) => isGet(request, '/mdm/items'),
    respond: () =>
      jsonResponse({
        items: [
          {
            itemId: 7001,
            itemCode: 'SYN-PARENT',
            itemName: '합성 모품목',
            itemTypeCode: 'FINISHED',
            baseUomId: 8101,
            erpSpec: 'SYN-SPEC',
            isActive: true,
          },
        ],
        page: { page: 1, size: 50, total: 1 },
      }),
  },
];

const bomsRoute = (items: Bom[] = [bom()], sub: Record<string, Bom[]> = {}): StubRoute => ({
  match: (request) => isGet(request, BOMS_PATH),
  respond: (request) => {
    const parent = new URL(request.url).searchParams.get('parentItemId') ?? '';
    return jsonResponse({ items: parent === '7001' ? items : (sub[parent] ?? []) });
  },
});

const componentsOf = (bomId: number, items: ErpBomComponent[]): StubRoute => ({
  match: (request) => isGet(request, `${BOMS_PATH}/${String(bomId)}/components`),
  respond: () => jsonResponse({ items }),
});

const componentsRoute = componentsOf(501, [
  component({
    bomComponentId: 9002,
    componentItemId: 7102,
    sequenceNo: 2,
    requiredQty: 1000,
    erpChildItemSeq: null,
    isMandatory: false,
    scrapRate: 0,
  }),
  component(),
]);

const headerText = (header: HTMLElement) => header.textContent?.replace(/drag_indicator$/, '');

const tree = () => within(screen.getByRole('region', { name: t.panes.components }));

const renderScreen = (routes: StubRoute[], search = '') => {
  const requests: Request[] = [];
  const stub = createStubFetch([...references, ...routes]);

  renderWithProviders(<ErpBomScreen />, {
    fetch: (request) => {
      requests.push(request);
      return stub(request);
    },
    route: `${ROUTE}${search}`,
  });

  const urls = () => requests.map((request) => new URL(request.url));
  return { requests, urls, user: userEvent.setup() };
};

describe('ErpBomScreen', () => {
  it('왼쪽에 전체 유형의 모품목 목록을 내고, 고르기 전에는 BOM 을 부르지 않는다', async () => {
    const { urls } = renderScreen([]);

    const list = screen.getByRole('region', { name: t.panes.parents });
    expect(await within(list).findByText('SYN-PARENT')).toHaveClass('bom-tree-code');
    const search = urls().find((url) => url.pathname === '/mdm/items');
    expect(search?.searchParams.has('itemTypeCode')).toBe(false);
    expect(screen.getByRole('combobox', { name: t.fields.itemType })).toHaveTextContent(
      t.fields.itemTypeAll,
    );
    expect(search?.searchParams.get('includeInactive')).toBe('true');
    expect(search?.searchParams.get('hasBom')).toBe('true');
    expect(screen.getByRole('checkbox', { name: t.fields.hasBom })).toBeChecked();
    expect(screen.getByText(t.empty.noParentTitle)).toBeInTheDocument();
    expect(urls().some((url) => url.pathname === BOMS_PATH)).toBe(false);
    expect(screen.queryByText(/고칠 수 없습니다/)).not.toBeInTheDocument();
  });

  it('품목코드 · 품목명 검색어를 목록 조건으로 싣는다', async () => {
    const { urls, user } = renderScreen([]);
    await screen.findByText('SYN-PARENT');
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN');
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      const last = urls()
        .filter((url) => url.pathname === '/mdm/items')
        .at(-1);
      expect(last?.searchParams.get('q')).toBe('SYN');
      expect(last?.searchParams.has('itemTypeCode')).toBe(false);
    });
  });

  it('유형을 고르면 그 유형으로 부르고, 「전체」로 돌리거나 초기화하면 유형 조건 없이 부른다', async () => {
    const { urls, user } = renderScreen([]);
    await screen.findByText('SYN-PARENT');
    const lastSearch = () =>
      urls()
        .filter((url) => url.pathname === '/mdm/items')
        .at(-1);

    await user.click(screen.getByRole('combobox', { name: t.fields.itemType }));
    await user.click(await screen.findByRole('option', { name: '반제품' }));
    await waitFor(() => {
      expect(lastSearch()?.searchParams.get('itemTypeCode')).toBe('SEMI_FINISHED');
    });
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: t.fields.itemType }));
    await user.click(await screen.findByRole('option', { name: t.fields.itemTypeAll }));
    await waitFor(() => {
      expect(lastSearch()?.searchParams.has('itemTypeCode')).toBe(false);
    });
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.click(screen.getByRole('combobox', { name: t.fields.itemType }));
    await user.click(await screen.findByRole('option', { name: '제품' }));
    await waitFor(() => {
      expect(lastSearch()?.searchParams.get('itemTypeCode')).toBe('FINISHED');
    });
    await user.click(screen.getByRole('button', { name: messages.common.reset }));
    await waitFor(() => {
      expect(lastSearch()?.searchParams.has('itemTypeCode')).toBe(false);
    });
    expect(screen.getByRole('combobox', { name: t.fields.itemType })).toHaveTextContent(
      t.fields.itemTypeAll,
    );
  });

  it('주소에 유형이 있으면(지난 링크 `type=FINISHED`) 그 유형으로 부른다', async () => {
    const { urls } = renderScreen([], '?type=FINISHED');
    await screen.findByText('SYN-PARENT');

    const search = urls().find((url) => url.pathname === '/mdm/items');
    expect(search?.searchParams.get('itemTypeCode')).toBe('FINISHED');
    expect(screen.getByRole('combobox', { name: t.fields.itemType })).toHaveTextContent('제품');
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });

  it('「BOM이 있는 품목」을 끄면 그 조건 없이 부른다', async () => {
    const { urls, user } = renderScreen([]);
    await screen.findByText('SYN-PARENT');

    await user.click(screen.getByRole('checkbox', { name: t.fields.hasBom }));

    await waitFor(() => {
      const last = urls()
        .filter((url) => url.pathname === '/mdm/items')
        .at(-1);
      expect(last?.searchParams.has('hasBom')).toBe(false);
    });
    expect(screen.getByRole('checkbox', { name: t.fields.hasBom })).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: messages.common.reset }));
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: t.fields.hasBom })).toBeChecked();
    });
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();
  });

  it('모품목 줄을 누르면 오른쪽에 그 품목의 BOM 하이라키를 연다', async () => {
    const { urls, user } = renderScreen([bomsRoute(), componentsRoute]);

    const list = screen.getByRole('region', { name: t.panes.parents });
    await user.click(await within(list).findByRole('button', { name: 'SYN-PARENT' }));

    expect(await tree().findByText('SYN-CHILD-1')).toBeInTheDocument();
    const boms = urls().find((url) => url.pathname === BOMS_PATH);
    expect(boms?.searchParams.get('parentItemId')).toBe('7001');
    expect(within(list).getByRole('button', { name: 'SYN-PARENT' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('기본 BOM 의 하이라키를 연다 — 모품목 아래로 자품목을 순번대로, ERP 원본 열만', async () => {
    const { requests } = renderScreen([bomsRoute(), componentsRoute], '?item=7001');

    expect(await tree().findByText('SYN-CHILD-1')).toBeInTheDocument();
    const facts = screen
      .getByRole('region', { name: t.parent.label })
      .querySelector<HTMLElement>('.detail-head') as HTMLElement;
    expect(within(facts).getByText('SYN-BOM')).toBeInTheDocument();
    expect(within(facts).getByText('1 SYN-EA')).toBeInTheDocument();
    expect(await within(facts).findByText('SYN-PARENT')).toHaveClass('bom-tree-code');
    expect(
      Array.from(facts.querySelectorAll('dt'), (term) => term.textContent).slice(0, 3),
    ).toEqual([t.parent.itemName, t.parent.itemCode, t.parent.itemType]);
    expect(tree().getByText('SYN-CHILD-1')).toHaveClass('bom-tree-code');
    expect(await tree().findByText('2.5 SYN-EA')).toBeInTheDocument();
    expect(tree().getByText('1,000 SYN-EA')).toBeInTheDocument();
    expect(tree().getByText('5%')).toBeInTheDocument();

    expect(tree().getAllByRole('columnheader').map(headerText)).toEqual([
      t.tree.item,
      messages.common.itemSpec,
      t.componentTable.requiredQty,
      t.componentTable.scrapRate,
      t.componentTable.isMandatory,
    ]);
    const rows = tree().getAllByRole('row').slice(1);
    const itemCell = rows[1]?.querySelectorAll('td')[0] as HTMLElement;
    expect(itemCell.querySelector('.bom-tree-code')?.textContent).toBe('SYN-CHILD-1');
    expect(within(itemCell).getByText('· 합성 자품목 1')).toBeVisible();
    expect(rows[0]).toHaveTextContent('SYN-PARENT');
    expect(rows[1]).toHaveTextContent('SYN-CHILD-1');
    expect(rows[2]).toHaveTextContent('SYN-CHILD-2');
    const mandatoryOf = (row: HTMLElement | undefined) =>
      Array.from(row?.querySelectorAll('td') ?? []).at(-1)?.textContent;
    expect(mandatoryOf(rows[1])).toBe(t.values.mandatory);
    expect(mandatoryOf(rows[2])).toBe(t.values.optional);
    expect(tree().getByRole('button', { name: 'SYN-PARENT · 합성 모품목 접기' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      tree().queryByRole('button', { name: /SYN-CHILD-1 · 합성 자품목 1 (접기|펼치기)/ }),
    ).toBeNull();
    expect(tree().queryByText('4444')).not.toBeInTheDocument();

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
    expect(screen.queryByRole('button', { name: /저장|수정|등록|삭제/ })).not.toBeInTheDocument();
  });
});
