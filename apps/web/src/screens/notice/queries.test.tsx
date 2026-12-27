import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useAcknowledgements } from './queries';

const SERVER_DEFAULT_SIZE = 50;
const RECIPIENT_COUNT = 230;
const DONE_COUNT = 120;

const RECIPIENTS = Array.from({ length: RECIPIENT_COUNT }, (_, index) => ({
  userId: 7000 + index,
  userName: `합성 사용자 ${String(index)}`,
  acknowledged: index < DONE_COUNT,
  acknowledgedAt: index < DONE_COUNT ? '2026-12-01T00:00:00Z' : null,
}));

const pagedRecipients: StubFetch = async (request) => {
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page') ?? '1');
  const size = Number(params.get('size') ?? String(SERVER_DEFAULT_SIZE));
  const start = (page - 1) * size;

  return jsonResponse({
    items: RECIPIENTS.slice(start, start + size),
    page: { page, size, total: RECIPIENT_COUNT },
  });
};

describe('useAcknowledgements — 수신자가 한 쪽을 넘는 공지', () => {
  it('다음 쪽까지 읽어 확인한 사람을 수신자 전체에서 센다', async () => {
    const { result } = renderHookWithProviders(() => useAcknowledgements(31, true, false), {
      fetch: pagedRecipients,
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    const rows = result.current.data?.items ?? [];
    expect(rows).toHaveLength(RECIPIENT_COUNT);
    expect(rows.filter((row) => row.state === 'done')).toHaveLength(DONE_COUNT);
    expect(rows.filter((row) => row.state === 'pending')).toHaveLength(
      RECIPIENT_COUNT - DONE_COUNT,
    );
  });
});
