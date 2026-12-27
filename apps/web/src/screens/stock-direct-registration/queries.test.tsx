import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { useDetailFetcher, useRegistrationLots } from './queries';

const rejectedOnAbort = (request: Request): Promise<never> =>
  new Promise<never>((_, reject) => {
    request.signal.addEventListener('abort', () => {
      reject(request.signal.reason as Error);
    });
  });

const detailServer = (): { fetch: StubFetch; seen: Request[]; holdNext: () => void } => {
  const seen: Request[] = [];
  let isHolding = false;

  return {
    seen,
    holdNext: () => {
      isHolding = true;
    },
    fetch: async (request) => {
      seen.push(request);
      const shouldHold = isHolding;
      isHolding = false;
      if (shouldHold) await rejectedOnAbort(request);

      return jsonResponse({
        stockDirectRegistrationId: Number(new URL(request.url).pathname.split('/').pop()),
        lots: [{ lotId: 1, lotNo: 'LOT-1' }],
      });
    },
  };
};

const idsAsked = (seen: readonly Request[]): (string | undefined)[] =>
  seen.map((request) => new URL(request.url).pathname.split('/').pop());

const Lots = ({ id }: { id: number }): ReactNode => {
  const lots = useRegistrationLots(id, true);

  return (
    <output aria-label="lots">{lots.data === undefined ? 'loading' : lots.data.length}</output>
  );
};

const DetailFlow = (): ReactNode => {
  const fetchDetail = useDetailFetcher();
  const [isShowingLots, setShowingLots] = useState(true);
  const [id, setId] = useState(7);
  const [outcome, setOutcome] = useState('idle');

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setShowingLots(false);
        }}
      >
        close
      </button>
      <button
        type="button"
        onClick={() => {
          setId(8);
        }}
      >
        next
      </button>
      <button
        type="button"
        onClick={() => {
          setOutcome('asking');
          fetchDetail(7).then(
            (detail) => {
              setOutcome(`got ${String(detail.stockDirectRegistrationId)}`);
            },
            () => {
              setOutcome('failed');
            },
          );
        }}
      >
        ask
      </button>
      {isShowingLots ? <Lots id={id} /> : null}
      <output aria-label="outcome">{outcome}</output>
    </>
  );
};

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('재고 직접 등록 상세 조회 — 화면 조회를 끊어도 저장 흐름은 답을 받는다', () => {
  it('상세 목록이 닫혀 화면 조회가 끊겨도, 같은 건을 묻던 흐름은 다시 물어 답을 받는다', async () => {
    const server = detailServer();
    server.holdNext();
    renderWithProviders(<DetailFlow />, { fetch: server.fetch });

    await waitFor(() => {
      expect(server.seen).toHaveLength(1);
    });
    press('ask');
    press('close');

    await waitFor(() => {
      expect(screen.getByLabelText('outcome')).toHaveTextContent('got 7');
    });
    expect(server.seen[0]?.signal.aborted).toBe(true);
    expect(idsAsked(server.seen)).toEqual(['7', '7']);
  });

  it('다른 건을 고르면 앞선 건의 요청을 끊고 새 건만 받는다', async () => {
    const server = detailServer();
    server.holdNext();
    renderWithProviders(<DetailFlow />, { fetch: server.fetch });

    await waitFor(() => {
      expect(server.seen).toHaveLength(1);
    });
    press('next');

    await waitFor(() => {
      expect(screen.getByLabelText('lots')).toHaveTextContent('1');
    });
    expect(server.seen[0]?.signal.aborted).toBe(true);
    expect(idsAsked(server.seen)).toEqual(['7', '8']);
  });
});
