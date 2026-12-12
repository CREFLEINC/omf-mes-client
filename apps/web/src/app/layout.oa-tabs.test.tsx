import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OaAccess } from '../patterns/oa-access';
import { SessionProvider } from '../patterns/session';
import { renderWithProviders } from '../test/api-harness';
import { SYNTHETIC_SESSION } from '../test/session-harness';

const oa = vi.hoisted(() => ({ access: 'checking' as OaAccess }));
vi.mock('../patterns/oa-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../patterns/oa-access')>()),
  useOaAccess: () => oa.access,
}));

const { AppLayout } = await import('./layout');

const HISTORY_HUB = '검사 실적·결과';

const renderAt = (route: string) =>
  renderWithProviders(
    <SessionProvider>
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    { session: { ...SYNTHETIC_SESSION, permissions: ['W-03-05', 'W-03-13'] }, route },
  );

const hubTabHrefs = (): string[] =>
  within(screen.getByRole('navigation', { name: HISTORY_HUB }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href') ?? '');

describe('AppLayout — 검사 이력 조회 묶음의 OA 전용 탭', () => {
  beforeEach(() => {
    oa.access = 'checking';
  });

  it('OA 공장이 있으면 검사 결과 → 불량 분석 → 제품 검사표 탭이 선다', () => {
    oa.access = 'oa';
    renderAt('/quality/inspection-results');

    expect(hubTabHrefs()).toEqual([
      '/quality/inspection-results',
      '/quality/defect-analysis',
      '/quality/inspection-sheets',
    ]);
  });

  it('OA 공장이 없으면 제품 검사표 탭이 없고, 탭 막대에는 검사 결과 · 불량 분석만 선다', () => {
    oa.access = 'not-oa';
    renderAt('/quality/inspection-results');

    expect(hubTabHrefs()).toEqual(['/quality/inspection-results', '/quality/defect-analysis']);
    expect(
      within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
        name: HISTORY_HUB,
      }),
    ).toHaveAttribute('href', '/quality/inspection-results');
  });
});
