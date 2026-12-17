import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { FAILED_ISSUE, PRINTED_ISSUE, splitLot } from './split-fixtures';
import { useSplitLabelPrint, type SplitPrintResult } from './split-print';

afterEach(() => {
  delete window.pop;
});

const WORKER = '900028';
const OPTIONS = { printerName: null, shellPrinterName: null, reissueReasonCode: 'DAMAGED' };

interface Sent {
  issues: unknown[];
  reports: { id: string; body: unknown }[];
}

const mount = (options: { issueStatus?: number } = {}) => {
  const sent: Sent = { issues: [], reports: [] };
  let seq = 0;
  const view = renderHookWithProviders(() => useSplitLabelPrint(WORKER), {
    fetch: async (request: Request) => {
      const { pathname } = new URL(request.url);

      if (pathname === '/app/document-issues') {
        sent.issues.push(await request.json());

        if (options.issueStatus !== undefined) {
          return jsonResponse(
            { code: 'X', message: '합성 거절', errors: [] },
            { status: options.issueStatus },
          );
        }

        seq += 1;

        return jsonResponse(
          {
            items: [
              { documentIssueLogId: 8000 + seq, issueSeq: 1, lotNo: null, printOutcome: 'PENDING' },
            ],
          },
          { status: 201 },
        );
      }

      const report = /^\/app\/document-issues\/(\d+):report-print$/u.exec(pathname);

      if (report !== null) {
        sent.reports.push({ id: report[1] ?? '', body: await request.json() });

        return jsonResponse({}, { status: 200 });
      }

      throw new Error(`스텁에 없는 요청: ${pathname}`);
    },
  });

  return { ...view, sent };
};

const withShell = (
  save: (bytes: Uint8Array) => Promise<string>,
  paper?: { widthMm: number; heightMm: number },
) => {
  const calls: Uint8Array[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        calls.push(bytes);

        return save(bytes);
      },
    },
    ...(paper === undefined
      ? {}
      : {
          labelMedia: {
            read: () => Promise.resolve({ media: paper }),
            save: () => Promise.resolve({ media: paper }),
            calibrate: () => Promise.resolve(),
          },
        }),
  } as unknown as typeof window.pop;

  return calls;
};

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

describe('useSplitLabelPrint', () => {
  it('US2-2 자재 LOT 라벨로 발행하고(MATERIAL_LOT_LABEL · LOT) QR 에 분할 번호, 수량은 분할 수량 — 패키징 줄 없음', async () => {
    const shell = withShell(() => Promise.resolve('/tmp/x.tspl'));
    const { result, sent } = mount();
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run([splitLot()], OPTIONS);
    });

    expect(results).toEqual([{ lotId: 7101, outcome: 'printed', message: null }]);
    expect(sent.issues).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 7101, lotId: 7101 }],
      },
    ]);
    const text = latin1(shell[0] ?? new Uint8Array());
    expect(text).toContain('"SYN-ITEM-A|300|261117|100330|0001-S1"');
    expect(text).toContain('"300 EA"');
    expect(text).not.toContain('×');
    expect(sent.reports).toEqual([{ id: '8001', body: { outcome: 'SUCCEEDED' } }]);
  });

  it('US2-4 발행 기록이 있는 LOT 에만 재발행 사유를 싣는다 — 첫 발행에는 싣지 않는다', async () => {
    withShell(() => Promise.resolve('/tmp/x.tspl'));
    const { result, sent } = mount();

    await act(async () => {
      await result.current.run(
        [
          splitLot({ lotId: 1, labelIssue: FAILED_ISSUE }),
          splitLot({ lotId: 2 }),
          splitLot({ lotId: 3, labelIssue: PRINTED_ISSUE }),
        ],
        OPTIONS,
      );
    });

    expect(
      sent.issues.map((body) => (body as { reissueReasonCode?: string }).reissueReasonCode),
    ).toEqual(['DAMAGED', undefined, 'DAMAGED']);
  });

  it('US2-3 인쇄가 실패하면 실패로 보고하고 남은 장은 보내지 않는다', async () => {
    withShell(() => Promise.reject(new Error('프린터가 응답하지 않습니다.')));
    const { result, sent } = mount();
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run([splitLot({ lotId: 1 }), splitLot({ lotId: 2 })], OPTIONS);
    });

    expect(results.map((each) => each.outcome)).toEqual(['printFailed', 'notSent']);
    expect(sent.issues).toHaveLength(1);
    expect(sent.reports).toEqual([
      { id: '8001', body: { outcome: 'FAILED', failureReason: '프린터가 응답하지 않습니다.' } },
    ]);
  });

  it('셸 통로가 없으면 인쇄 실패로 보고한다 — 나오지 않은 라벨을 나온 것으로 남기지 않는다', async () => {
    const { result, sent } = mount();
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run([splitLot()], OPTIONS);
    });

    expect(results[0]?.outcome).toBe('printFailed');
    expect(sent.reports[0]?.body).toMatchObject({ outcome: 'FAILED' });
  });

  it('발행 권한이 없으면(403) 남은 장을 보내지 않는다', async () => {
    withShell(() => Promise.resolve('/tmp/x.tspl'));
    const { result, sent } = mount({ issueStatus: 403 });
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run([splitLot({ lotId: 1 }), splitLot({ lotId: 2 })], OPTIONS);
    });

    expect(results.map((each) => each.outcome)).toEqual(['issueForbidden', 'notSent']);
    expect(sent.issues).toHaveLength(1);
  });

  it('50×30 라벨지에서 남은 원래 LOT 은 QR 없는 잔량 판으로, 분할 LOT 은 QR 있는 출고 판으로 찍는다', async () => {
    const shell = withShell(() => Promise.resolve('/tmp/x.tspl'), { widthMm: 50, heightMm: 30 });
    const { result } = mount();
    const remain = splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: 7100,
      lotNo: 'SYN-ITEM-A|1000|261117|100330|0001',
      qty: 700,
      parentLot: null,
    });
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run([splitLot(), remain], OPTIONS);
    });

    expect(results).toEqual([
      { lotId: 7101, outcome: 'printed', message: null },
      { lotId: 7100, outcome: 'printed', message: null, isRemainingSheet: true },
    ]);
    const issue = latin1(shell[0] ?? new Uint8Array());
    expect(issue).toContain('SIZE 50 mm,30 mm');
    expect(issue).toContain('"MATERIAL ISSUE"');
    expect(issue).toContain('"300 EA"');
    expect(issue).toContain('"2026-11-17"');
    expect(issue).toMatch(/QRCODE \d+,\d+,M,4,A,0,M2,"SYN-ITEM-A\|300\|261117\|100330\|0001-S1"/u);
    const remaining = latin1(shell[1] ?? new Uint8Array());
    expect(remaining).toContain('SIZE 50 mm,30 mm');
    expect(remaining).toContain('"REMAINING QTY"');
    expect(remaining).toContain('"700"');
    expect(remaining).toContain('"SYN-ITEM-A|1000|261117|100330|0001"');
    expect(remaining).not.toContain('QRCODE');
  });

  it('50×30 라벨지에서 분할 LOT 번호가 길어 QR 이 안 들면 인쇄하지 않고 까닭을 남긴다', async () => {
    const shell = withShell(() => Promise.resolve('/tmp/x.tspl'), { widthMm: 50, heightMm: 30 });
    const { result, sent } = mount();
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run(
        [splitLot({ lotNo: 'SYN-ITEM-A0001|125000|261117|100330|0001-S10-S1' })],
        OPTIONS,
      );
    });

    expect(results[0]?.outcome).toBe('printFailed');
    expect(results[0]?.message).toContain('QR');
    expect(shell).toHaveLength(0);
    expect(sent.reports[0]?.body).toMatchObject({ outcome: 'FAILED' });
  });

  it('100×50 라벨지에서는 남은 원래 LOT 도 자재 LOT 판으로 찍는다', async () => {
    const shell = withShell(() => Promise.resolve('/tmp/x.tspl'), { widthMm: 100, heightMm: 50 });
    const { result } = mount();
    let results: SplitPrintResult[] = [];

    await act(async () => {
      results = await result.current.run(
        [splitLot({ rowKind: 'REMAINING_PARENT', lotId: 7100, qty: 700, parentLot: null })],
        OPTIONS,
      );
    });

    expect(results).toEqual([{ lotId: 7100, outcome: 'printed', message: null }]);
    const text = latin1(shell[0] ?? new Uint8Array());
    expect(text).toContain('SIZE 100 mm,50 mm');
    expect(text).toContain('QRCODE');
    expect(text).not.toContain('REMAINING QTY');
  });

  it('⛔ 사번을 모르면 아무것도 부르지 않는다', async () => {
    const fetch = vi.fn();
    const { result } = renderHookWithProviders(() => useSplitLabelPrint(null), { fetch });

    await act(async () => {
      await result.current.run([splitLot()], OPTIONS);
    });

    expect(fetch).not.toHaveBeenCalled();
  });
});
