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

  it('별칭이 있는 위치를 고르면 칸에 별칭이 들어가고 검증에도 별칭을 보낸다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\t자재\tWH-RM\t\t10\r\n');
    await user.click(
      screen.getByRole('button', { name: b.suggest.find(1, b.columns.locationCode) }),
    );
    await user.click(await screen.findByRole('option', { name: /RM-B-01/ }));
    expect(cell(1, b.columns.locationCode)).toHaveValue('K-1-1-01');

    await user.click(within(entry).getByRole('button', { name: b.validate }));
    await waitFor(() => expect(summaryCount(b.summary.ok)).toBe('1'));
    const [checked] = (await bodiesSent(
      'POST',
      '/inventory/stock-direct-registration-batches:validate',
    )) as { lines: { locationCode?: string }[] }[];
    expect(checked?.lines[0]?.locationCode).toBe('K-1-1-01');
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
