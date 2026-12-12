import { LOCALES, setLocale } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { SessionProvider } from '../../patterns/session';

const viMessages = LOCALES.vi;

let LoginScreen: typeof import('./screen').LoginScreen;

beforeAll(async () => {
  setLocale('vi');
  ({ LoginScreen } = await import('./screen'));
});

afterAll(() => {
  setLocale('ko');
});

const renderScreen = (): void => {
  renderWithProviders(
    <SessionProvider>
      <LoginScreen />
    </SessionProvider>,
    { route: '/login', session: null },
  );
};

describe('로그인 화면 — 베트남어', () => {
  it('언어 칸의 이름이 베트남어로 선다', () => {
    renderScreen();

    expect(screen.getByRole('combobox', { name: 'Ngôn ngữ' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '언어' })).not.toBeInTheDocument();
  });

  it('고를 언어의 이름은 옮기지 않아 그대로 선다', () => {
    renderScreen();

    expect(screen.getByRole('combobox', { name: 'Ngôn ngữ' })).toHaveTextContent('Tiếng Việt');
  });

  it('표제와 입력 칸이 베트남어로 선다', () => {
    renderScreen();

    expect(
      screen.getByRole('heading', { level: 1, name: viMessages.login.title }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(viMessages.login.fields.loginId)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: LOCALES.ko.login.title })).toBeNull();
  });
});
