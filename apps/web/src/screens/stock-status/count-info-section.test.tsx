import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { countDetailBody, countLineResponse } from '../stocktaking/fixtures';
import { toCountDetailView } from '../stocktaking/types';
import { CountInfoSection, type CountInfoActions } from './count-info-section';

const ts = messages.stocktaking.inStatus;

const actions = (): CountInfoActions => ({
  guard: (action) => {
    action();
  },
  onAdjust: vi.fn(),
  onClosed: vi.fn(),
  onReload: vi.fn(),
});

const renderSection = (
  summary: Parameters<typeof countDetailBody>[1],
  options: {
    withActions?: boolean;
    isActive?: boolean;
    blindCount?: boolean;
    given?: CountInfoActions;
    adjustableLines?: number;
  } = {},
) => {
  const {
    withActions = true,
    isActive = true,
    blindCount = false,
    given = actions(),
    adjustableLines = 1,
  } = options;
  const detail = toCountDetailView(countDetailBody({ blindCount }, summary));

  renderWithProviders(
    <CountInfoSection
      detail={detail}
      isActive={isActive}
      isClosed={false}
      warehouseLabel="SAMPLE-WH-01"
      isStacked={false}
      {...(withActions ? { actions: given } : {})}
    />,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).searchParams.get('varianceOnly') === 'true',
          respond: () =>
            jsonResponse({
              items: Array.from({ length: adjustableLines }, (_, index) =>
                countLineResponse({ inventoryCountLineId: 9900 + index }),
              ),
              page: { page: 1, size: 200, total: adjustableLines },
            }),
        },
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
        },
      ]),
    },
  );
};

describe('CountInfoSection — [마감] · 막힌 까닭', () => {
  it('블라인드 실사에서도 [재고 조정]을 내고, 창에 블라인드임을 넘긴다(omf-all-around#405)', async () => {
    const given = actions();
    renderSection(
      { closable: false, closeBlockedReasonCode: 'VARIANCE_UNADJUSTED', uncountedCount: 0 },
      { blindCount: true, given },
    );

    await userEvent.setup().click(await screen.findByRole('button', { name: ts.adjustVariance }));

    expect(given.onAdjust).toHaveBeenCalledWith(expect.objectContaining({ isBlind: true }));
  });
});
