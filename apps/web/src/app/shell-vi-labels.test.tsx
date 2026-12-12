import { LOCALES, setLocale } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '../patterns/session';
import { renderWithProviders } from '../test/api-harness';

const viMessages = LOCALES.vi;

let AppLayout: typeof import('./layout').AppLayout;

beforeAll(async () => {
  setLocale('vi');
  ({ AppLayout } = await import('./layout'));
});

afterAll(() => {
  setLocale('ko');
});

const renderShell = (): void => {
  renderWithProviders(
    <SessionProvider>
      <AppLayout>{'Nội dung thử'}</AppLayout>
    </SessionProvider>,
    { session: null },
  );
};

describe('셸 뼈대의 이름 — 베트남어', () => {
  it('본문 랜드마크의 이름이 베트남어로 선다', () => {
    renderShell();

    expect(screen.getByRole('main', { name: viMessages.common.shell.main })).toBeInTheDocument();
    expect(
      screen.queryByRole('main', { name: LOCALES.ko.common.shell.main }),
    ).not.toBeInTheDocument();
  });

  it('본문으로 건너뛰기 링크가 베트남어로 선다', () => {
    renderShell();

    expect(
      screen.getByRole('link', { name: viMessages.common.shell.skipToMain }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: LOCALES.ko.common.shell.skipToMain }),
    ).not.toBeInTheDocument();
  });

  it('사이드바의 이름이 베트남어로 선다', () => {
    renderShell();

    expect(
      screen.getByRole('navigation', { name: viMessages.common.shell.mainMenu }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '주 메뉴' })).not.toBeInTheDocument();
  });

  it('사이드바 검색칸의 지우기 단추 이름이 베트남어로 선다', async () => {
    const user = userEvent.setup();

    renderShell();

    const sidebar = screen.getByRole('navigation', { name: viMessages.common.shell.mainMenu });

    await user.type(
      within(sidebar).getByRole('searchbox', { name: viMessages.shellNav.search.label }),
      'kho',
    );

    expect(
      within(sidebar).getByRole('button', { name: viMessages.common.clear }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('button', { name: LOCALES.ko.common.clear }),
    ).not.toBeInTheDocument();
  });
});

describe('사이드바 버전 표기 — 베트남어', () => {
  it('릴리스 태그가 없는 빌드의 표기가 베트남어로 선다', () => {
    vi.stubEnv('VITE_APP_VERSION', '');

    try {
      renderShell();

      expect(screen.getByText(viMessages.shellNav.version.dev)).toBeInTheDocument();
      expect(screen.queryByText(LOCALES.ko.shellNav.version.dev)).not.toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
