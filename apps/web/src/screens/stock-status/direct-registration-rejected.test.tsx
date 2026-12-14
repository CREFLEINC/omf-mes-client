import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { directRegistrationStub, requestsSent } from '../stock-direct-registration/fixtures';
import { StockStatusScreen } from './screen';

const sdr = messages.stockDirectRegistration;
const stockWork = messages.stockStatus.actions.stockWork;
const rejected = messages.stockStatus.rejected;

const fetchFor = (): StubFetch => {
  const direct = directRegistrationStub();
  return async (request) => {
    try {
      return await direct(request);
    } catch {
      return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
    }
  };
};

const renderStatus = (canDirectRegistration: boolean, search = '') => {
  renderWithProviders(
    <SessionProvider>
      <StockStatusScreen scope="material" canDirectRegistration={canDirectRegistration} />
    </SessionProvider>,
    { session: SYNTHETIC_SESSION, fetch: fetchFor(), route: `/logistics/stock-status${search}` },
  );
  return userEvent.setup();
};

describe('현황 관리 「재고 작업」의 재고 직접 등록 반려 건', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('「재고 작업」에 재고 직접 등록 항목이 없다 — 등록은 별도 탭에서 한다', async () => {
    const user = renderStatus(true, '?wh=9101');

    await user.click(screen.getByRole('button', { name: stockWork }));
    expect(screen.queryByRole('button', { name: sdr.title })).toBeNull();
    expect(screen.getByRole('button', { name: sdr.actions.resubmitRejected })).toBeInTheDocument();
  });

  it('권한이 없으면 등록 · 폐기 항목과 탭은 없고, [반려 건 재상신]은 재고조정 탭만 연다', async () => {
    const user = renderStatus(false);

    await user.click(screen.getByRole('button', { name: stockWork }));
    expect(screen.queryByRole('button', { name: sdr.title })).toBeNull();
    await user.click(screen.getByRole('button', { name: sdr.actions.resubmitRejected }));
    const dialog = await screen.findByRole('dialog', { name: rejected.title });

    expect(
      within(dialog)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual([rejected.tabs.adjust]);
    expect(await within(dialog).findByText(rejected.adjust.empty)).toBeInTheDocument();
    const list = requestsSent().find(
      (request) => new URL(request.url).pathname === '/inventory/adjustments',
    );
    const params = new URL(list?.url ?? 'http://api.test').searchParams;
    expect(params.get('statusCode')).toBe('REGISTERED');
    expect(params.getAll('itemTypeCode').length).toBeGreaterThan(0);
  });

  it('[반려 건 재상신] — 반려 건만 조회하고, 줄의 [재상신]이 그 등록의 재상신 창을 연다', async () => {
    const user = renderStatus(true);

    await user.click(screen.getByRole('button', { name: stockWork }));
    await user.click(screen.getByRole('button', { name: sdr.actions.resubmitRejected }));
    const dialog = await screen.findByRole('dialog', { name: rejected.title });
    const cell = await within(dialog).findByText('SDR-SYN-0004');

    const list = requestsSent().find(
      (request) => new URL(request.url).pathname === '/inventory/stock-direct-registrations',
    );
    expect(new URL(list?.url ?? 'http://api.test').searchParams.get('statusCode')).toBe('REJECTED');

    const row = cell.closest('tr');
    if (row === null) throw new Error('줄을 찾지 못했다');
    await user.click(within(row).getByRole('button', { name: sdr.actions.resubmit }));
    expect(await screen.findByRole('dialog', { name: sdr.dialog.editTitle })).toBeInTheDocument();
  });
});
