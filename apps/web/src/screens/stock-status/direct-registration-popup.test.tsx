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

describe('현황 관리 [재고 직접 등록] 팝업(omf-all-around#400)', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('권한이 있으면 단추가 서고, 누르면 처리 이력 팝업이 열린다 — 팝업 조회는 현황 관리 주소를 바꾸지 않는다', async () => {
    const user = renderStatus(true, '?wh=9101');

    await user.click(screen.getByRole('button', { name: sdr.title }));
    const dialog = await screen.findByRole('dialog', { name: sdr.title });
    expect(await within(dialog).findByText('SDR-SYN-0001')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: sdr.actions.register })).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(sdr.filters.registrationNo), 'SDR-SYN-0004');
    await user.click(within(dialog).getByRole('button', { name: messages.common.search }));
    expect(screen.getByTestId('search')).toHaveTextContent(/^\?wh=9101$/);

    /* 제목 줄 X 와 아래 [닫기] 가 같은 이름이다 — 아래 단추로 닫는다. */
    const closeButtons = within(dialog).getAllByRole('button', { name: messages.common.close });
    await user.click(closeButtons[closeButtons.length - 1] as HTMLElement);
    expect(screen.queryByRole('dialog', { name: sdr.title })).toBeNull();
  });

  it('권한이 없으면 단추를 세우지 않는다', () => {
    renderStatus(false);

    expect(screen.queryByRole('button', { name: sdr.title })).toBeNull();
  });

  it('옛 주소가 넘긴 ?direct=open 이면 팝업을 바로 띄우고 주소에서 지운다', async () => {
    renderStatus(true, '?direct=open');

    expect(await screen.findByRole('dialog', { name: sdr.title })).toBeInTheDocument();
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/);
  });
});
