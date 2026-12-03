import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { directRegistrationStub } from '../stock-direct-registration/fixtures';
import { StockStatusScreen } from './screen';

const sdr = messages.stockDirectRegistration;

/** 직접 등록 스텁이 모르는 현황 관리 요청(창고 · 잔액 등)은 빈 목록으로 답한다. */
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

const SearchProbe = () => <output data-testid="search">{useLocation().search}</output>;

const renderStatus = (canDirectRegistration: boolean, search = '') => {
  renderWithProviders(
    <SessionProvider>
      <StockStatusScreen scope="material" canDirectRegistration={canDirectRegistration} />
      <SearchProbe />
    </SessionProvider>,
    { session: SYNTHETIC_SESSION, fetch: fetchFor(), route: `/logistics/stock-status${search}` },
  );
  return userEvent.setup();
};

describe('현황 관리 [재고 직접 등록] 창(omf-all-around#400)', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('권한이 있으면 단추가 서고, 누르면 등록 창이 바로 열린다 — 처리 이력 목록은 없다', async () => {
    const user = renderStatus(true, '?wh=9101');

    await user.click(screen.getByRole('button', { name: sdr.title }));
    const dialog = await screen.findByRole('dialog', { name: sdr.dialog.createTitle });
    expect(within(dialog).getByRole('button', { name: sdr.actions.submit })).toBeInTheDocument();
    expect(screen.queryByText(sdr.panes.list)).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: sdr.actions.cancel }));
    expect(screen.queryByRole('dialog', { name: sdr.dialog.createTitle })).toBeNull();
    expect(screen.getByTestId('search')).toHaveTextContent(/^\?wh=9101$/);
  });

  it('권한이 없으면 단추를 세우지 않는다', () => {
    renderStatus(false);

    expect(screen.queryByRole('button', { name: sdr.title })).toBeNull();
  });

  it('옛 주소가 넘긴 ?direct=open 이면 등록 창을 바로 띄우고 주소에서 지운다', async () => {
    renderStatus(true, '?direct=open');

    expect(await screen.findByRole('dialog', { name: sdr.dialog.createTitle })).toBeInTheDocument();
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/);
  });
});
