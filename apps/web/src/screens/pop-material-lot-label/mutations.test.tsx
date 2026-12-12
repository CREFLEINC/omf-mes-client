import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { toIssueFailure } from './failure';
import { useBatchIssue, type IssueCommand } from './mutations';
import { labelLot } from './test-lots';

const command: IssueCommand = {
  lot: labelLot(9001),
  printerName: null,
  reissueReasonCode: null,
};

describe('useBatchIssue — 사번을 모를 때', () => {
  it('⛔ 요청을 한 건도 내보내지 않는다 — 빈 사번을 대신 싣지 않는다', () => {
    let calls = 0;

    const { result } = renderHookWithProviders(() => useBatchIssue({ workerNo: null }), {
      fetch: async () => {
        calls += 1;

        throw new Error('사번을 모르는데 요청이 나갔습니다.');
      },
    });

    act(() => {
      result.current.run([command]);
    });

    expect(calls).toBe(0);
    expect(result.current.isRunning).toBe(false);
  });
});

describe('useBatchIssue — 두 번 눌렸을 때', () => {
  it('⛔ 같은 렌더에서 두 번 들어와도 발행 기록은 한 번만 나간다', async () => {
    const posts: string[] = [];

    const { result } = renderHookWithProviders(() => useBatchIssue({ workerNo: '900028' }), {
      fetch: async (request: Request) => {
        const { pathname } = new URL(request.url);

        if (request.method === 'POST') posts.push(pathname);

        return jsonResponse({ items: [] }, { status: 201 });
      },
    });

    act(() => {
      result.current.run([command]);
      result.current.run([command]);
    });

    await waitFor(() => {
      expect(result.current.isRunning).toBe(false);
    });

    expect(posts.filter((path) => path === '/app/document-issues')).toHaveLength(1);
  });
});

describe('useBatchIssue — 걸린 라벨지에 들지 않을 때', () => {
  const installSmallPaper = (): { saved: unknown[] } => {
    const saved: unknown[] = [];
    window.pop = {
      rendition: {
        save: async (...args: unknown[]) => {
          saved.push(args);
          return '/tmp/label.prn';
        },
      },
      labelMedia: {
        read: async () => ({ media: { widthMm: 50, heightMm: 30 } }),
        save: async () => undefined,
        calibrate: async () => undefined,
      },
    } as unknown as typeof window.pop;

    return { saved };
  };

  const longLot = labelLot(9101, {
    itemCode: 'SYN-ITEM-77',
    itemName: 'SYNTHETIC CONNECTOR TERMINAL 【 00000-000000 】',
    supplierName: 'SYNTHETIC SUPPLIER',
    createdAt: '2026-11-11T01:00:00Z',
    lotQty: 50000,
    labelQty: 50000,
    package: { uomId: 8402, uomCode: 'BAG', uomName: '봉지', count: 10, qtyPerPackage: 5000 },
  });

  afterEach(() => {
    delete window.pop;
  });

  it('⛔ 발행 기록을 만들지 않고 「라벨지에 안 들어감」으로 남긴다 — 종이가 안 나온 LOT 이 출력됨으로 남지 않게', async () => {
    const { saved } = installSmallPaper();
    const posts: string[] = [];

    const { result } = renderHookWithProviders(() => useBatchIssue({ workerNo: '900028' }), {
      fetch: async (request: Request) => {
        if (request.method === 'POST') posts.push(new URL(request.url).pathname);

        return jsonResponse({ items: [] }, { status: 201 });
      },
    });

    act(() => {
      result.current.run([{ ...command, lot: longLot }]);
    });

    await waitFor(() => {
      expect(result.current.results.get(9101)).toBeDefined();
    });

    const outcome = result.current.results.get(9101);

    expect(outcome?.labelOverflow).toBe(true);
    expect(outcome && toIssueFailure(outcome)).toBe('labelOverflow');
    expect(posts.filter((path) => path === '/app/document-issues')).toHaveLength(0);
    expect(saved).toHaveLength(0);
  });
});
