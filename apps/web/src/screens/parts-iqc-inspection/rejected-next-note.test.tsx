import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { RejectedNextNote } from './rejected-next-note';

const note = messages.iqcInboundLot.detail.band.rejectedNext;

const renderNote = (respond: () => Response) => {
  let calls = 0;
  renderWithProviders(<RejectedNextNote nonconformanceId={7} />, {
    fetch: async () => {
      calls += 1;
      return respond();
    },
  });
  return () => calls;
};

const withRemaining = (remainingQty: number) => () =>
  jsonResponse({
    items: [],
    page: { page: 1, size: 50, total: 0 },
    summary: { remainingQty },
  });

describe('불합격 띠의 처분 안내', () => {
  it('처분할 수량이 남아 있으면 안내한다', async () => {
    renderNote(withRemaining(3));
    expect(await screen.findByText(note)).toBeInTheDocument();
  });

  it('전부 처분했으면 안내하지 않는다', async () => {
    const calls = renderNote(withRemaining(0));
    await waitFor(() => expect(calls()).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('처분 현황을 불러오지 못하면 안내를 남긴다', async () => {
    renderNote(() => jsonResponse({ message: 'x' }, { status: 403 }));
    expect(await screen.findByText(note)).toBeInTheDocument();
  });
});
