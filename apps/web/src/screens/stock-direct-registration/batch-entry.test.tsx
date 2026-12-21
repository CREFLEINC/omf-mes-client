import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  PLANT_ID,
  bodiesSent,
  directRegistrationStub,
  registrationRows,
  requestsSent,
} from './fixtures';
import { StockDirectRegistrationScreen } from './screen';
import type { Registration } from './types';

const t = messages.stockDirectRegistration;
const b = t.batch;

type User = ReturnType<typeof userEvent.setup>;

const renderScreen = (options: Parameters<typeof directRegistrationStub>[0] = {}): User => {
  renderWithProviders(
    <SessionProvider>
      <StockDirectRegistrationScreen scope="material" />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: directRegistrationStub(options),
      route: '/logistics/stock-direct-registration',
    },
  );
  return userEvent.setup();
};

const openEntry = async (user: User): Promise<HTMLElement> => {
  await user.click(await screen.findByRole('button', { name: b.addTarget }));
  return screen.findByRole('region', { name: b.title });
};

const summaryCount = (label: string): string | null | undefined =>
  screen
    .getByText(label, { selector: '.sdr-batch-count-label' })
    .parentElement?.querySelector('strong')?.textContent;

const cell = (row: number, column: string): HTMLInputElement =>
  screen.getByLabelText(b.cellLabel(row, column));

describe('재고 직접 등록 표 입력', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('[+ 재고]를 누르면 목록 자리가 등록 표로 바뀌고, 처리 이력으로 돌아가도 입력한 줄은 남는다', async () => {
    const user = renderScreen();
    await openEntry(user);
    expect(screen.queryByRole('region', { name: t.panes.list })).toBeNull();

    await user.type(cell(1, b.columns.itemCode), 'RM-SYN-01');
    expect(cell(2, b.columns.itemCode)).toHaveValue('');

    await user.click(screen.getByRole('button', { name: b.backToHistory }));
    expect(await screen.findByRole('region', { name: t.panes.list })).toBeInTheDocument();

    await openEntry(user);
    expect(cell(1, b.columns.itemCode)).toHaveValue('RM-SYN-01');
  });

  it('공장마다 임시 보관이 따로라 다른 공장에 입력한 줄은 보이지 않는다', async () => {
    globalThis.localStorage.setItem(
      'omf-mes:stock-direct-registration:batch:v1:material:1',
      JSON.stringify({
        rows: [{ itemCode: 'OTHER-PLANT' }],
        reasonCode: 'OPENING_STOCK',
        remarks: '',
      }),
    );
    const user = renderScreen();
    await openEntry(user);
    expect(cell(1, b.columns.itemCode)).toHaveValue('');
  });

  it('임시 저장된 줄로 다시 열면 품목 정보를 불러와 품목명과 기준정보 없는 품목을 보인다', async () => {
    globalThis.localStorage.setItem(
      `omf-mes:stock-direct-registration:batch:v1:material:${String(PLANT_ID)}`,
      JSON.stringify({
        rows: [{ itemCode: 'RM-RAW-09' }, { itemCode: 'RM-SYN-01' }],
        reasonCode: 'OPENING_STOCK',
        remarks: '',
      }),
    );
    const user = renderScreen();
    await openEntry(user);

    expect(await screen.findByText('합성 원자재')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: b.defaults.title(1) })).toBeInTheDocument();
    expect(summaryCount(b.summary.missingDefaults)).toBe('1');
  });

  it('줄이 많으면 보이는 줄만 그리고, [+ 줄]은 끝 줄로 가서 포커스한다', async () => {
    globalThis.localStorage.setItem(
      `omf-mes:stock-direct-registration:batch:v1:material:${String(PLANT_ID)}`,
      JSON.stringify({
        rows: Array.from({ length: 300 }, (_, index) => ({
          itemCode: `RM-SYN-${String(index + 1)}`,
        })),
        reasonCode: 'OPENING_STOCK',
        remarks: '',
      }),
    );
    const user = renderScreen();
    const entry = await openEntry(user);

    expect(cell(1, b.columns.itemCode)).toHaveValue('RM-SYN-1');
    expect(screen.queryByLabelText(b.cellLabel(300, b.columns.itemCode))).toBeNull();

    await user.click(within(entry).getByRole('button', { name: b.addRow }));
    expect(cell(301, b.columns.itemCode)).toHaveFocus();
    expect(screen.queryByLabelText(b.cellLabel(1, b.columns.itemCode))).toBeNull();
  });

  it('검사 뒤 줄마다 LOT 수를 보이고 요약에 만들 LOT 합을 보인다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste(
      'RM-SYN-01\t자재\tWH-RM\tRM-A-01\t1,000\tBAG\t40\r\nRM-SYN-01\t자재\tWH-RM\tRM-A-01\t5\r\n',
    );
    await user.click(within(entry).getByRole('button', { name: b.validate }));

    await waitFor(() => expect(summaryCount(b.summary.lots)).toBe('41'));
    const lotCells = within(entry)
      .getAllByRole('row')
      .slice(1, 3)
      .map((row) => row.querySelectorAll('td')[12]?.textContent);
    expect(lotCells).toEqual(['40', '1']);
  });

  it('엑셀에서 복사한 줄을 붙여 넣고 검사하면 줄마다 결과가 나오고, 오류를 고쳐야 상신된다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);
    const submit = within(entry).getByRole('button', { name: t.actions.submit });

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\t자재\tWH-RM\tRM-A-01\t1,000\r\nNOPE\t\tWH-RM\tRM-A-01\t5\r\n');
    expect(cell(2, b.columns.itemCode)).toHaveValue('NOPE');
    expect(cell(1, b.columns.quantity)).toHaveValue('1,000');
    expect(cell(3, b.columns.itemCode)).toHaveValue('');

    await user.click(within(entry).getByRole('button', { name: b.validate }));
    const errors = await screen.findByRole('region', { name: b.errorsTitle(1) });
    expect(within(errors).getByText('품목 코드 NOPE를 찾지 못했습니다')).toBeInTheDocument();
    expect(summaryCount(b.summary.ok)).toBe('1');
    expect(summaryCount(b.summary.errors)).toBe('1');
    expect(screen.getByText('합성 원자재')).toBeInTheDocument();
    expect(submit).toBeDisabled();

    const [checked] = (await bodiesSent(
      'POST',
      '/inventory/stock-direct-registration-batches:validate',
    )) as {
      plantId: number;
      itemTypeCodes: string[];
      lines: { quantity: number; lotTypeCode?: string }[];
    }[];
    expect(checked?.plantId).toBe(PLANT_ID);
    expect(checked?.itemTypeCodes).toEqual([
      'RAW_MATERIAL',
      'SUBSIDIARY_MATERIAL',
      'SEMI_FINISHED',
    ]);
    expect(checked?.lines.map((line) => line.quantity)).toEqual([1000, 5]);
    expect(checked?.lines.map((line) => line.lotTypeCode)).toEqual(['MATERIAL', undefined]);

    await user.click(within(errors).getByRole('button', { name: '2' }));
    expect(cell(2, b.columns.itemCode)).toHaveFocus();
    await user.clear(cell(2, b.columns.itemCode));
    await user.type(cell(2, b.columns.itemCode), 'RM-SYN-01');
    expect(submit).toBeDisabled();

    await user.click(within(entry).getByRole('button', { name: b.validate }));
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    expect(await screen.findByRole('region', { name: t.panes.list })).toBeInTheDocument();
    const created = requestsSent().filter(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname === '/inventory/stock-direct-registration-batches',
    );
    expect(created).toHaveLength(1);
    expect(created[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    const [body] = (await bodiesSent('POST', '/inventory/stock-direct-registration-batches')) as {
      reasonCode: string;
      lines: { itemCode: string }[];
    }[];
    expect(body?.reasonCode).toBe('OPENING_STOCK');
    expect(body?.lines.map((line) => line.itemCode)).toEqual(['RM-SYN-01', 'RM-SYN-01']);

    await openEntry(user);
    expect(cell(1, b.columns.itemCode)).toHaveValue('');
  });

  it('붙여 넣은 줄은 검사 전에도 품목명이 보이고, 검사하면 빈 LOT 종류 · 포장을 기준정보로 채우고 기준 LOT 크기 묶음 한 줄과 잔량 한 줄로 싣는다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\t\tWH-RM\tRM-A-01\t2,500\r\n');
    expect(await screen.findByText('합성 원자재')).toBeInTheDocument();
    expect(cell(1, b.columns.packageUomCode)).toHaveValue('');
    expect(cell(2, b.columns.itemCode)).toHaveValue('');

    await user.click(within(entry).getByRole('button', { name: b.validate }));
    await waitFor(() => expect(cell(2, b.columns.quantity)).toHaveValue('500'));
    expect(cell(1, b.columns.quantity)).toHaveValue('2000');
    expect(cell(1, b.columns.lotTypeCode)).toHaveValue(b.lotTypeValues.MATERIAL);
    expect(cell(2, b.columns.lotTypeCode)).toHaveValue(b.lotTypeValues.MATERIAL);
    expect(cell(1, b.columns.packageUomCode)).toHaveValue('BAG');
    expect(cell(1, b.columns.packageCount)).toHaveValue('20');
    expect(cell(2, b.columns.packageCount)).toHaveValue('5');
    expect(cell(3, b.columns.itemCode)).toHaveValue('');
    const [checked] = (await bodiesSent(
      'POST',
      '/inventory/stock-direct-registration-batches:validate',
    )) as { lines: { quantity: number; packageUomCode?: string; packageCount?: number }[] }[];
    expect(
      checked?.lines.map((line) => [line.quantity, line.packageUomCode, line.packageCount]),
    ).toEqual([
      [2000, 'BAG', 20],
      [500, 'BAG', 5],
    ]);
  });

  it('기준정보 없는 품목은 붙여 넣자마자 요약에 세고 표 아래에 모으며, 채워 반영하면 품목에 저장하고 다시 나눈다', async () => {
    const user = renderScreen();
    await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-RAW-09\t\tWH-RM\tRM-A-01\t2,500\r\nRM-SYN-01\t\tWH-RM\tRM-A-01\t5\r\n');

    const panel = await screen.findByRole('region', { name: b.defaults.title(1) });
    expect(summaryCount(b.summary.missingDefaults)).toBe('1');
    expect(summaryCount(b.summary.pending)).toBe('2');
    expect(within(panel).getByText('RM-RAW-09')).toBeInTheDocument();
    expect(within(panel).queryByText('RM-SYN-01')).toBeNull();
    const apply = within(panel).getByRole('button', { name: b.defaults.apply });
    expect(apply).toBeDisabled();

    const label = (column: string) => b.defaults.cellLabel('RM-RAW-09', column);
    await user.type(within(panel).getByLabelText(label(b.defaults.columns.lotSize)), '1000');
    await user.type(within(panel).getByLabelText(label(b.defaults.columns.packageCount)), '3');
    expect(within(panel).getByText(b.defaults.issues.PAIR)).toBeInTheDocument();
    const packageUom = within(panel).getByLabelText(label(b.defaults.columns.packageUom));
    await user.type(packageUom, 'XX');
    expect(within(panel).getByText(b.defaults.issues.UOM)).toBeInTheDocument();
    await user.clear(packageUom);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(
      within(panel).getByRole('button', { name: b.defaults.openUomList('RM-RAW-09') }),
    );
    await user.click(await screen.findByRole('option', { name: /^BAG/ }));
    expect(packageUom).toHaveValue('BAG');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(within(panel).getByText(b.defaults.issues.INDIVISIBLE)).toBeInTheDocument();
    expect(apply).toBeDisabled();
    await user.clear(within(panel).getByLabelText(label(b.defaults.columns.packageCount)));
    await user.type(within(panel).getByLabelText(label(b.defaults.columns.packageCount)), '10');
    await user.click(apply);

    expect(await screen.findByText(b.defaults.saved(1))).toBeInTheDocument();
    expect(summaryCount(b.summary.missingDefaults)).toBe('0');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: b.defaults.title(1) })).toBeNull(),
    );
    const updates = requestsSent().filter(
      (request) => request.method === 'PUT' && new URL(request.url).pathname === '/mdm/items/9102',
    );
    expect(updates).toHaveLength(1);
    expect(updates[0]?.headers.get('If-Match')).toBe('"5"');
    const [update] = (await bodiesSent('PUT', '/mdm/items/9102')) as Record<string, unknown>[];
    expect(update).toMatchObject({
      defaultLotStorageUomId: 7101,
      defaultProductionLotSize: 1000,
      defaultPackageUomId: 7102,
      defaultPackageCount: 10,
      fifoPolicyCode: 'FIFO',
      shelfLifeDays: null,
    });
    expect(cell(1, b.columns.quantity)).toHaveValue('2000');
    expect(cell(1, b.columns.packageCount)).toHaveValue('20');
    expect(cell(2, b.columns.quantity)).toHaveValue('500');
    expect(cell(3, b.columns.itemCode)).toHaveValue('RM-SYN-01');
  });

  it('품목 정보 권한이 없으면 그 품목 줄에 저장하지 못한 까닭을 보인다', async () => {
    const user = renderScreen({
      itemUpdateResponse: () =>
        new Response(JSON.stringify({ code: 'FORBIDDEN', message: '권한이 없습니다' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-RAW-09\t\tWH-RM\tRM-A-01\t2,500\r\n');
    await user.click(within(entry).getByRole('button', { name: b.validate }));
    const panel = await screen.findByRole('region', { name: b.defaults.title(1) });
    await user.type(
      within(panel).getByLabelText(b.defaults.cellLabel('RM-RAW-09', b.defaults.columns.lotSize)),
      '1000',
    );
    await user.click(within(panel).getByRole('button', { name: b.defaults.apply }));

    expect(await within(panel).findByText(b.defaults.forbidden)).toBeInTheDocument();
    expect(cell(1, b.columns.quantity)).toHaveValue('2,500');
  });

  it('품목 코드 칸에 글자를 넣으면 후보가 나오고, 방향키와 Enter로 고르면 품목명이 채워진다', async () => {
    const user = renderScreen();
    await openEntry(user);

    const itemCell = cell(1, b.columns.itemCode);
    await user.click(itemCell);
    await user.keyboard('RM');
    const list = await screen.findByRole('listbox', { name: b.suggest.list(b.columns.itemCode) });
    expect(itemCell).toHaveAttribute('aria-expanded', 'true');
    await within(list).findByRole('option', { name: /RM-SYN-01/ });

    await user.keyboard('{ArrowDown}{Enter}');
    expect(itemCell).toHaveValue('RM-SYN-01');
    expect(itemCell).toHaveFocus();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(await screen.findByText('합성 원자재')).toBeInTheDocument();
  });

  it('창고는 돋보기로 목록을 열어 고르고, 위치 후보는 그 창고의 맨 아래 위치만 나온다', async () => {
    const user = renderScreen();
    await openEntry(user);

    await user.click(cell(1, b.columns.locationCode));
    await user.keyboard('RM');
    expect(await screen.findByText(b.suggest.needWarehouse)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.click(
      screen.getByRole('button', { name: b.suggest.find(1, b.columns.warehouseCode) }),
    );
    expect(cell(1, b.columns.warehouseCode)).toHaveFocus();
    await user.click(await screen.findByRole('option', { name: /WH-RM/ }));
    expect(cell(1, b.columns.warehouseCode)).toHaveValue('WH-RM');

    await user.click(cell(1, b.columns.locationCode));
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    const list = await screen.findByRole('listbox', {
      name: b.suggest.list(b.columns.locationCode),
    });
    await within(list).findByRole('option', { name: /RM-A-01/ });
    expect(within(list).queryByRole('option', { name: /RM-ZONE/ })).toBeNull();
    const searched = requestsSent()
      .map((request) => new URL(request.url))
      .filter((url) => url.pathname === '/mdm/locations' && url.searchParams.has('warehouseId'));
    expect(searched.at(-1)?.searchParams.get('warehouseId')).toBe('501');
  });

  it('형식이 틀린 칸은 빼고 서버에 보내며, 같은 칸 오류는 화면 문구 하나만 보인다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\t\tWH-RM\t\t열\n');
    await user.click(within(entry).getByRole('button', { name: b.validate }));

    const errors = await screen.findByRole('region', { name: b.errorsTitle(2) });
    expect(within(errors).getByText(b.issues.REQUIRED)).toBeInTheDocument();
    expect(within(errors).getByText(b.issues.NUMBER)).toBeInTheDocument();
    expect(within(errors).queryByText('위치를 넣으세요.')).toBeNull();
    expect(screen.getByText('합성 원자재')).toBeInTheDocument();
    const [checked] = (await bodiesSent(
      'POST',
      '/inventory/stock-direct-registration-batches:validate',
    )) as { lines: Record<string, unknown>[] }[];
    expect(checked?.lines).toEqual([
      { itemCode: 'RM-SYN-01', lotTypeCode: 'MATERIAL', warehouseCode: 'WH-RM' },
    ]);
  });
});

describe('재고 직접 등록 표 범위 입력', () => {
  afterEach(() => globalThis.localStorage.clear());

  const pasteItems = async (user: User): Promise<void> => {
    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\r\nRM-SYN-02\r\nRM-SYN-03\r\n');
  };

  const shiftClick = async (user: User, target: HTMLElement): Promise<void> => {
    await user.keyboard('{Shift>}');
    await user.click(target);
    await user.keyboard('{/Shift}');
  };

  it('여러 칸을 고르고 값 하나를 붙여 넣으면 고른 칸 모두에 들어간다', async () => {
    const user = renderScreen();
    await openEntry(user);
    await pasteItems(user);

    await user.click(cell(1, b.columns.warehouseCode));
    await shiftClick(user, cell(3, b.columns.warehouseCode));
    await user.paste('WH-RM\r\n');

    expect(cell(1, b.columns.warehouseCode)).toHaveValue('WH-RM');
    expect(cell(2, b.columns.warehouseCode)).toHaveValue('WH-RM');
    expect(cell(3, b.columns.warehouseCode)).toHaveValue('WH-RM');
    expect(cell(4, b.columns.warehouseCode)).toHaveValue('');
    expect(cell(1, b.columns.itemCode)).toHaveValue('RM-SYN-01');
  });

  it('Shift+방향키로 넓힌 칸에 Ctrl+Enter 를 누르면 입력한 값을 모두 채우고, Delete 는 모두 지운다', async () => {
    const user = renderScreen();
    await openEntry(user);
    await pasteItems(user);

    await user.click(cell(1, b.columns.quantity));
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
    expect(cell(3, b.columns.quantity)).toHaveFocus();
    await user.keyboard('100{Control>}{Enter}{/Control}');

    expect(cell(1, b.columns.quantity)).toHaveValue('100');
    expect(cell(2, b.columns.quantity)).toHaveValue('100');
    expect(cell(3, b.columns.quantity)).toHaveValue('100');
    expect(cell(3, b.columns.quantity)).toHaveFocus();

    await user.keyboard('{Delete}');
    expect(cell(1, b.columns.quantity)).toHaveValue('');
    expect(cell(3, b.columns.quantity)).toHaveValue('');
    expect(cell(1, b.columns.itemCode)).toHaveValue('RM-SYN-01');
  });

  it('Ctrl+D 는 고른 칸의 맨 윗줄 값을 아래로 채운다', async () => {
    const user = renderScreen();
    await openEntry(user);
    await pasteItems(user);

    await user.click(cell(1, b.columns.remarks));
    await user.keyboard('기초 재고');
    await shiftClick(user, cell(3, b.columns.remarks));
    await user.keyboard('{Control>}d{/Control}');

    expect(cell(2, b.columns.remarks)).toHaveValue('기초 재고');
    expect(cell(3, b.columns.remarks)).toHaveValue('기초 재고');
  });

  it('고른 칸을 복사하면 엑셀에 붙일 수 있는 글로 나가고, 잘라내면 칸이 비워진다', async () => {
    const user = renderScreen();
    await openEntry(user);
    await pasteItems(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    const copied = await user.copy();
    expect(copied?.getData('text/plain')).toBe('RM-SYN-01\nRM-SYN-02');
    expect(cell(1, b.columns.itemCode)).toHaveValue('RM-SYN-01');

    const cut = await user.cut();
    expect(cut?.getData('text/plain')).toBe('RM-SYN-01\nRM-SYN-02');
    expect(cell(1, b.columns.itemCode)).toHaveValue('');
    expect(cell(2, b.columns.itemCode)).toHaveValue('');
    expect(cell(3, b.columns.itemCode)).toHaveValue('RM-SYN-03');
  });

  it('한 칸만 고른 채 값 하나를 붙여 넣으면 그 칸 글자 사이에 들어간다', async () => {
    const user = renderScreen();
    await openEntry(user);

    const remarks = cell(1, b.columns.remarks);
    await user.click(remarks);
    await user.keyboard('기초');
    await user.paste(' 재고');
    expect(remarks).toHaveValue('기초 재고');
    expect(cell(2, b.columns.remarks)).toHaveValue('');
  });
});

describe('묶음 결재 창', () => {
  afterEach(() => globalThis.localStorage.clear());

  const batchRows: Registration[] = registrationRows.slice(0, 2).map((row) => ({
    ...row,
    statusCode: 'REGISTERED',
    approvalStatusCode: 'PENDING',
    canDecide: false,
    stockDirectRegistrationBatchId: 4401,
    batchNo: 'SDB-SYN-4401',
  }));

  it('묶음 번호를 누르면 묶음 정보 · 줄이 보이고, 승인하면 묶음 결재 요청을 승인한다', async () => {
    const user = renderScreen({ rows: batchRows });
    const [first] = await screen.findAllByRole('button', { name: 'SDB-SYN-4401' });
    if (first === undefined) throw new Error('묶음 번호 단추가 없다');
    await user.click(first);

    const dialog = await screen.findByRole('dialog', { name: b.dialog.decideTitle });
    expect(await within(dialog).findByText(b.dialog.lineCountValue(2))).toBeInTheDocument();
    expect(await within(dialog).findByText('합성 결재자 결재 대기')).toBeInTheDocument();
    const lines = within(dialog).getByRole('table', { name: b.dialog.lines });
    expect(within(lines).getAllByRole('row')).toHaveLength(3);

    await user.click(within(dialog).getByRole('button', { name: t.decision.approve }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      requestsSent().some(
        (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === '/app/approval-requests/902:approve',
      ),
    ).toBe(true);
  });
});
