import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listUrls, renderScreen } from './screen-harness';

const t = messages.workStart;

const viewTabs = () => screen.getByRole('tablist', { name: t.list.kindLabel });

describe('P-02-01 작업지시 목록 — 전체 / 긴급 보기(#295)', () => {
  it('?type=emergency 로 열면 긴급 보기로 선다(옛 주소가 이리로 온다) — 없으면 옛 화면 빈 문구', async () => {
    const { recorded } = renderScreen({ route: '/pop/work-start?type=emergency' });

    expect(await screen.findByText(t.list.emergencyEmpty)).toBeInTheDocument();
    expect(screen.getByText(t.list.emergencyEmptyHint)).toBeInTheDocument();
    expect(within(viewTabs()).getByRole('tab', { name: /긴급/u })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(listUrls(recorded.urls)).toHaveLength(0);
  });
});
