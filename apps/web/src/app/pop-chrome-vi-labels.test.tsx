import { LOCALES, setLocale } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';

const viMessages = LOCALES.vi;

let PopSelect: typeof import('../patterns/pop-select').PopSelect;
let PopScreenNav: typeof import('../patterns/pop-screen-nav').PopScreenNav;
let toDurationLabel: typeof import('../screens/downtime-register/formatting').toDurationLabel;

beforeAll(async () => {
  setLocale('vi');
  ({ PopSelect } = await import('../patterns/pop-select'));
  ({ PopScreenNav } = await import('../patterns/pop-screen-nav'));
  ({ toDurationLabel } = await import('../screens/downtime-register/formatting'));
});

afterAll(() => {
  setLocale('ko');
});

const OPTIONS = Array.from({ length: 7 }, (_, index) => ({
  value: `v-${String(index + 1)}`,
  label: `Mục ${String(index + 1)}`,
}));

describe('POP 공통 조작 문구 — 베트남어', () => {
  it('공통 이동 메뉴(#291)의 홈·남은 작업·로그인이 베트남어로 선다', async () => {
    renderWithProviders(<PopScreenNav terminalCode="POP-01" />, {
      route: '/pop/work-start',
      fetch: createStubFetch([
        {
          match: (request: Request) => request.url.endsWith('/app/sessions/current'),
          respond: () => jsonResponse({ userId: 1, permissions: ['P-02-01', 'P-05-02'] }),
        },
      ]),
    });

    expect(
      await screen.findByRole('button', { name: viMessages.popChrome.nav.home }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: viMessages.popChrome.remaining.buttonLabel(0) }),
    ).toHaveTextContent(viMessages.popChrome.remaining.button);
    expect(
      screen.getByRole('button', { name: new RegExp(`^${viMessages.popChrome.login}`, 'u') }),
    ).toHaveTextContent(viMessages.popChrome.login);
    expect(screen.queryByText('홈')).not.toBeInTheDocument();
    expect(screen.queryByText('남은 작업')).not.toBeInTheDocument();
    expect(screen.queryByText('사용자 전환')).not.toBeInTheDocument();
  });

  it('선택 단추와 선택 팝업의 문구가 베트남어로 선다', async () => {
    const user = userEvent.setup();

    renderWithProviders(<PopSelect aria-label="Lý do" options={OPTIONS} value={null} />);

    const trigger = screen.getByRole('combobox', { name: 'Lý do' });
    expect(trigger).toHaveTextContent(viMessages.popChrome.select);

    await user.click(trigger);

    expect(
      screen.getByRole('searchbox', { name: viMessages.popChrome.selectDialog.searchLabel }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);

    await user.click(
      screen.getByRole('searchbox', { name: viMessages.popChrome.selectDialog.searchLabel }),
    );
    expect(
      screen.getByRole('button', { name: viMessages.popChrome.selectDialog.hideKeyboard }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '글자판 닫기' })).not.toBeInTheDocument();

    await user.type(
      screen.getByRole('searchbox', { name: viMessages.popChrome.selectDialog.searchLabel }),
      '1',
    );
    expect(
      screen.getByRole('button', { name: viMessages.popChrome.selectDialog.clearSearch }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '검색어 지우기' })).not.toBeInTheDocument();
  });

  it('비가동 시간 표시가 베트남어 단위로 선다', () => {
    expect(toDurationLabel(32)).toBe('32 phút');
    expect(toDurationLabel(95)).toBe('1 giờ 35 phút');
  });
});
