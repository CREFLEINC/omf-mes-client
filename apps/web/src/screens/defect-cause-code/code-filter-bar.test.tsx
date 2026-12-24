import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { defectCodeAdapter } from './adapters';
import { CodeFilterBar, type CodeFilterBarProps } from './code-filter-bar';
import type { CodeFilters } from './types';

const NO_FILTERS: CodeFilters = {
  q: '',
  includeInactive: false,
  inactiveOnly: false,
  processId: '',
  page: 1,
  size: 20,
};

const renderBar = (overrides: Partial<CodeFilterBarProps> = {}) => {
  const props: CodeFilterBarProps = {
    adapter: defectCodeAdapter,
    appliedFilters: NO_FILTERS,
    onApplyFilters: vi.fn(),
    processLabelOf: (processId) => (processId === 7001 ? 'P-10 · 조립' : null),
    ...overrides,
  };

  renderWithProviders(<CodeFilterBar {...props} />, {
    withSessionProvider: true,
    session: null,
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/processes',
        respond: () =>
          jsonResponse({
            items: [{ processId: 7001, processCode: 'P-10', processName: '조립' }],
            page: { page: 1, size: 20, total: 1 },
          }),
      },
    ]),
  });

  return { props, user: userEvent.setup() };
};

describe('CodeFilterBar — 조회 조건', () => {
  it('조회를 누르면 지금 조건이 적용된다', async () => {
    const { props, user } = renderBar();

    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(props.onApplyFilters).toHaveBeenCalledWith({
      q: '',
      includeInactive: false,
      inactiveOnly: false,
      processId: '',
      page: 1,
      size: 20,
    });
  });

  it('초기화는 조건을 모두 비운다', async () => {
    const { props, user } = renderBar({
      appliedFilters: {
        q: 'DF-1',
        includeInactive: true,
        inactiveOnly: false,
        processId: '',
        page: 1,
        size: 20,
      },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(props.onApplyFilters).toHaveBeenCalledWith({
      q: '',
      includeInactive: false,
      inactiveOnly: false,
      processId: '',
      page: 1,
      size: 20,
    });
  });

  it('공정 칸은 고른 공정 이름을 보이고, 칸에서 바로 검색해 고른다(#209 · #226)', async () => {
    const { props, user } = renderBar({
      appliedFilters: {
        q: '',
        includeInactive: false,
        inactiveOnly: false,
        processId: '7001',
        page: 1,
        size: 20,
      },
    });

    const field = screen.getByLabelText('공정 검색');
    expect(field).toHaveTextContent('P-10 · 조립');

    await user.click(field);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: '전체' }));
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(props.onApplyFilters).toHaveBeenCalledWith(expect.objectContaining({ processId: '' }));
  });
});
