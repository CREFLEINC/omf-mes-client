import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { CountPane } from './count-pane';

/* [실사 이력] 창 조회 조건 — 기간 두 칸을 다 골라야 [조회](사용자 지시 · omf-all-around#405). */
const ts = messages.stocktaking.inStatus;
const SEARCH = messages.common.search;

const renderPane = () => {
  const fetch = createStubFetch([
    {
      match: () => true,
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 10, total: 0 } }),
    },
  ]);
  renderWithProviders(<CountPane warehouseId={10} warehouseLabel="WH10 · 시험 창고" />, { fetch });
};

describe('CountPane — 기간을 다 골라야 [조회]', () => {
  it('열 때는 기간이 비어 [조회]가 잠긴다(까닭 문구 없음) · 목록은 그대로 부른다', async () => {
    renderPane();

    const search = screen.getByRole('button', { name: SEARCH });
    expect(search).toBeDisabled();
    expect(search).not.toHaveAccessibleDescription(/.+/);
    await waitFor(() => {
      expect(screen.getByText(ts.listTitle)).toBeInTheDocument();
    });
  });

  it('한 칸만 고르면 잠긴 채, 두 칸을 다 고르면 켜진다', async () => {
    const user = userEvent.setup();
    renderPane();

    await pickDate(user, screen.getByLabelText(ts.plannedFromLabel), '2026-12-01');
    expect(screen.getByRole('button', { name: SEARCH })).toBeDisabled();

    await pickDate(user, screen.getByLabelText(ts.plannedToLabel), '2026-12-03');
    expect(screen.getByRole('button', { name: SEARCH })).toBeEnabled();
  });
});
