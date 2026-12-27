import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../test/api-harness';
import { useAllPartners } from './all-partners';

const TOTAL = 450;

const pageOf = (request: Request): object => {
  const query = new URL(request.url).searchParams;
  const page = Number(query.get('page'));
  const size = Number(query.get('size'));
  const from = (page - 1) * size;

  return {
    items: Array.from({ length: Math.max(0, Math.min(size, TOTAL - from)) }, (_, index) => ({
      partnerId: from + index + 1,
    })),
    page: { page, size, total: TOTAL },
  };
};

const rejectedOnAbort = (request: Request): Promise<never> =>
  new Promise<never>((_, reject) => {
    request.signal.addEventListener('abort', () => {
      reject(request.signal.reason as Error);
    });
  });

const partnerServer = (): {
  fetch: StubFetch;
  seen: Request[];
  holdNext: () => () => void;
} => {
  const seen: Request[] = [];
  let held: Promise<void> | null = null;

  return {
    seen,
    holdNext: () => {
      let release: () => void = () => undefined;
      held = new Promise<void>((resolve) => {
        release = resolve;
      });

      return release;
    },
    fetch: async (request) => {
      seen.push(request);
      const waiting = held;
      held = null;
      if (waiting !== null) await Promise.race([waiting, rejectedOnAbort(request)]);

      return jsonResponse(pageOf(request));
    },
  };
};

const PartnerCount = (): ReactNode => {
  const partners = useAllPartners();

  if (partners.isError) return <output>error</output>;

  return <output>{partners.data === undefined ? 'loading' : partners.data.items.length}</output>;
};

const LeavableScreen = (): ReactNode => {
  const [isOpen, setOpen] = useState(true);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen((open) => !open);
        }}
      >
        toggle
      </button>
      {isOpen ? <PartnerCount /> : null}
    </>
  );
};

const toggle = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
};

const pagesAsked = (seen: readonly Request[]): (string | null)[] =>
  seen.map((request) => new URL(request.url).searchParams.get('page'));

describe('useAllPartners — 화면을 떠나면 이어 받기를 멈춘다', () => {
  it('첫 쪽을 기다리는 중에 화면이 사라지면 그 요청을 끊고 다음 쪽을 묻지 않는다', async () => {
    const server = partnerServer();
    const release = server.holdNext();
    renderWithProviders(<LeavableScreen />, { fetch: server.fetch });

    await waitFor(() => {
      expect(server.seen).toHaveLength(1);
    });
    expect(server.seen[0]?.signal.aborted).toBe(false);

    toggle();

    await waitFor(() => {
      expect(server.seen[0]?.signal.aborted).toBe(true);
    });

    release();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(pagesAsked(server.seen)).toEqual(['1']);
  });

  it('끊긴 조회는 오류로 남지 않고, 다시 들어오면 처음부터 끝까지 받는다', async () => {
    const server = partnerServer();
    server.holdNext();
    renderWithProviders(<LeavableScreen />, { fetch: server.fetch });

    await waitFor(() => {
      expect(server.seen).toHaveLength(1);
    });
    toggle();
    await waitFor(() => {
      expect(server.seen[0]?.signal.aborted).toBe(true);
    });

    toggle();

    expect(screen.getByRole('status')).toHaveTextContent('loading');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(String(TOTAL));
    });
    expect(pagesAsked(server.seen)).toEqual(['1', '1', '2', '3']);
  });

  it('화면이 살아 있으면 끝까지 받고 아무 요청도 끊지 않는다', async () => {
    const server = partnerServer();
    renderWithProviders(<LeavableScreen />, { fetch: server.fetch });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(String(TOTAL));
    });
    expect(pagesAsked(server.seen)).toEqual(['1', '2', '3']);
    expect(server.seen.every((request) => !request.signal.aborted)).toBe(true);
  });
});
