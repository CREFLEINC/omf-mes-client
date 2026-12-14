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

const cell = (row: number, column: string): HTMLInputElement =>
  screen.getByRole('textbox', { name: b.cellLabel(row, column) });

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

  it('엑셀에서 복사한 줄을 붙여 넣고 검사하면 줄마다 결과가 나오고, 오류를 고쳐야 상신된다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);
    const submit = within(entry).getByRole('button', { name: t.actions.submit });

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\tWH-RM\tRM-A-01\t1,000\r\nNOPE\tWH-RM\tRM-A-01\t5\r\n');
    expect(cell(2, b.columns.itemCode)).toHaveValue('NOPE');
    expect(cell(1, b.columns.quantity)).toHaveValue('1,000');
    expect(cell(3, b.columns.itemCode)).toHaveValue('');

    await user.click(within(entry).getByRole('button', { name: b.validate }));
    const errors = await screen.findByRole('region', { name: b.errorsTitle(1) });
    expect(within(errors).getByText('품목 코드 NOPE를 찾지 못했습니다')).toBeInTheDocument();
    expect(screen.getByText(b.result.ok)).toBeInTheDocument();
    expect(screen.getByText('합성 원자재')).toBeInTheDocument();
    expect(submit).toBeDisabled();

    const [checked] = (await bodiesSent(
      'POST',
      '/inventory/stock-direct-registration-batches:validate',
    )) as { plantId: number; itemTypeCodes: string[]; lines: { quantity: number }[] }[];
    expect(checked?.plantId).toBe(PLANT_ID);
    expect(checked?.itemTypeCodes).toEqual([
      'RAW_MATERIAL',
      'SUBSIDIARY_MATERIAL',
      'SEMI_FINISHED',
    ]);
    expect(checked?.lines.map((line) => line.quantity)).toEqual([1000, 5]);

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

  it('칸 형식이 틀린 줄은 서버에 보내지 않고 화면에서 바로 알린다', async () => {
    const user = renderScreen();
    const entry = await openEntry(user);

    await user.click(cell(1, b.columns.itemCode));
    await user.paste('RM-SYN-01\tWH-RM\t\t0\n');
    await user.click(within(entry).getByRole('button', { name: b.validate }));

    const errors = await screen.findByRole('region', { name: b.errorsTitle(2) });
    expect(within(errors).getByText(b.issues.REQUIRED)).toBeInTheDocument();
    expect(within(errors).getByText(b.issues.NUMBER)).toBeInTheDocument();
    expect(
      await bodiesSent('POST', '/inventory/stock-direct-registration-batches:validate'),
    ).toEqual([]);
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
