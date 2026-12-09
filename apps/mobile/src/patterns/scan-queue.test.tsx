import { act, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { useScanQueue } from './scan-queue';

interface Gate {
  value: string;
  open: () => void;
}

/** 처리기가 스캔을 받을 때마다 문 하나를 세운다. 문을 열어야 그 스캔이 끝난다. */
const Probe = ({
  gates,
  take,
  failOn,
}: {
  gates: Gate[];
  take: { current: ((value: string) => void) | null };
  failOn?: string;
}) => {
  const [seen, setSeen] = useState<string[]>([]);

  take.current = useScanQueue(async (value) => {
    await new Promise<void>((resolve) => {
      gates.push({ value, open: resolve });
    });

    if (value === failOn) {
      throw new Error('처리 실패');
    }

    /* 방금 그린 상태를 본다 - 앞 스캔이 목록에 있으면 「이미 스캔」으로 적는다. */
    setSeen([...seen, seen.includes(value) ? `${value}(이미 스캔)` : value]);
  });

  return <p>{seen.length === 0 ? '없음' : seen.join(', ')}</p>;
};

const setup = (failOn?: string) => {
  const gates: Gate[] = [];
  const take: { current: ((value: string) => void) | null } = { current: null };

  render(<Probe gates={gates} take={take} failOn={failOn} />);

  const scan = (value: string) => {
    act(() => {
      take.current?.(value);
    });
  };
  const open = async (at: number) => {
    await waitFor(() => {
      expect(gates[at]).toBeDefined();
    });
    await act(async () => {
      gates[at]?.open();
      await Promise.resolve();
    });
  };

  return { gates, scan, open };
};

describe('useScanQueue', () => {
  it('앞 스캔을 처리하는 동안 들어온 스캔을 버리지 않고 차례로 처리한다', async () => {
    const { gates, scan, open } = setup();

    scan('LOT-1');
    scan('LOT-2');
    scan('LOT-3');

    /* 앞 것이 끝나기 전에는 다음 것을 시작하지 않는다. */
    expect(gates.map((gate) => gate.value)).toEqual(['LOT-1']);

    await open(0);
    await open(1);
    await open(2);

    expect(await screen.findByText('LOT-1, LOT-2, LOT-3')).toBeInTheDocument();
  });

  it('처리하고 있거나 기다리는 것과 같은 값은 한 번만 처리한다', async () => {
    const { gates, scan, open } = setup();

    scan('LOT-1');
    scan('LOT-1');
    scan('LOT-2');
    scan('LOT-2');

    await open(0);
    await open(1);

    expect(await screen.findByText('LOT-1, LOT-2')).toBeInTheDocument();
    expect(gates).toHaveLength(2);
  });

  it('앞 처리가 끝난 뒤 다시 읽은 같은 값은 처리한다', async () => {
    const { scan, open } = setup();

    scan('LOT-1');
    await open(0);
    expect(await screen.findByText('LOT-1')).toBeInTheDocument();

    scan('LOT-1');
    await open(1);

    expect(await screen.findByText('LOT-1, LOT-1(이미 스캔)')).toBeInTheDocument();
  });

  it('처리기가 실패해도 뒤에 기다리는 스캔을 이어 처리한다', async () => {
    const { scan, open } = setup('LOT-1');

    scan('LOT-1');
    scan('LOT-2');

    await open(0);
    await open(1);

    expect(await screen.findByText('LOT-2')).toBeInTheDocument();
  });
});
