import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PopToolLabelScreen } from './screen';

/* P-05-03 금형 QR 라벨 발행. 합성값만 쓴다. */

const t = messages.popToolLabel;

afterEach(() => {
  delete window.pop;
});

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

/*
 * ⚠ `moldId` 와 `moldCode` 를 닮지 않게 둔다 — 코드에서 식별자를 유추하는 잘못을 시험이 잡아야 한다.
 */
const mold = (moldId: number, moldCode: string, overrides: Record<string, unknown> = {}) => ({
  moldId,
  plantId: 7701,
  moldCode,
  moldName: `${moldCode} NAME`,
  toolTypeCode: 'MOLD',
  cavityCount: 4,
  activeCavityCount: 4,
  activeCavityReason: null,
  currentShotCount: 0,
  statusCode: 'IN_SERVICE',
  isActive: true,
  ...overrides,
});

const NEW_MOLD = mold(31, 'SYN-MD-0001');
const NEW_JIG = mold(32, 'SYN-JG-0001', { toolTypeCode: 'JIG', cavityCount: 1 });
const FAILED_MOLD = mold(33, 'SYN-MD-0002');
const DONE_MOLD = mold(34, 'SYN-MD-0003');
const DISPOSED_MOLD = mold(35, 'SYN-MD-0004', { statusCode: 'DISPOSED' });

const SUMMARIES: Record<number, { issueCount: number; lastPrintOutcome: string }> = {
  33: { issueCount: 1, lastPrintOutcome: 'FAILED' },
  34: { issueCount: 2, lastPrintOutcome: 'SUCCEEDED' },
};

const render = (options: { workerNo?: string | null; molds?: unknown[] } = {}) => {
  const sent: Sent[] = [];
  let seq = 0;
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/mdm/molds',
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        const items = options.molds ?? [NEW_MOLD, NEW_JIG, FAILED_MOLD, DONE_MOLD, DISPOSED_MOLD];

        sent.push({ path: '/mdm/molds', search, body: null });

        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/app/document-issues/summary',
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        const targetIds = search
          .getAll('targetIds')
          .flatMap((value) => value.split(','))
          .map(Number);

        sent.push({ path: 'summary', search, body: null });

        return jsonResponse({
          items: targetIds.map((targetId) => ({
            targetTypeCode: 'MOLD',
            targetId,
            issueCount: SUMMARIES[targetId]?.issueCount ?? 0,
            lastIssueSeq: SUMMARIES[targetId]?.issueCount ?? null,
            lastIssuedAt: SUMMARIES[targetId] === undefined ? null : '2026-12-10T01:00:00Z',
            lastPrintOutcome: SUMMARIES[targetId]?.lastPrintOutcome ?? null,
          })),
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/app/printers',
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
              supportedDocumentTypeCodes: ['TOOL_LABEL'],
            },
          ],
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/code-values',
      respond: (request) => {
        const group = new URL(request.url).searchParams.get('codeGroupCode');

        return jsonResponse({
          items:
            group === 'TOOL_TYPE'
              ? [
                  {
                    codeValueId: 1,
                    codeGroupId: 3,
                    code: 'MOLD',
                    codeName: '금형',
                    isActive: true,
                  },
                  { codeValueId: 2, codeGroupId: 3, code: 'JIG', codeName: '지그', isActive: true },
                ]
              : [
                  {
                    codeValueId: 9,
                    codeGroupId: 9,
                    code: 'DAMAGED',
                    codeName: '훼손',
                    displayOrder: 1,
                    isActive: true,
                  },
                ],
          page: { page: 1, size: 50, total: 2 },
        });
      },
    },
    {
      match: (request) =>
        new URL(request.url).pathname === '/app/document-issues' && request.method === 'POST',
      respond: async (request) => {
        sent.push({
          path: '/app/document-issues',
          search: new URLSearchParams(),
          body: await request.json(),
        });
        seq += 1;

        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 9000 + seq,
                documentTypeCode: 'TOOL_LABEL',
                target: { targetTypeCode: 'MOLD', targetId: 0 },
                issueSeq: 3,
                printOutcome: 'PENDING',
              },
            ],
            issuedCount: 1,
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        sent.push({ path: 'report', search: new URLSearchParams(), body: await request.json() });

        return jsonResponse({});
      },
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: null,
    equipment: null,
    workerNo: options.workerNo === undefined ? '900028' : options.workerNo,
    plantId: 7701,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopToolLabelScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const shellPrints = () => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

const loaded = () => screen.findByRole('checkbox', { name: t.table.choose(NEW_MOLD.moldCode) });
const unprintedTab = () => screen.getByRole('tab', { name: new RegExp(t.tabs.unprinted, 'u') });
const issues = (sent: Sent[]) =>
  sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body);

describe('P-05-03 금형 QR 라벨 발행', () => {
  it('발행 대기에 아직 안 찍은 툴과 인쇄가 실패한 툴을 건수와 함께 보이고, 폐기된 툴은 뺀다', async () => {
    const { sent } = render();

    await loaded();
    expect(within(unprintedTab()).getByText('3')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual([
      t.table.choose(NEW_MOLD.moldCode),
      t.table.choose(NEW_JIG.moldCode),
      t.table.choose(FAILED_MOLD.moldCode),
    ]);
    expect(screen.getAllByText('금형')).toHaveLength(2);
    expect(screen.getByText('지그')).toBeTruthy();
    const failedRow = screen
      .getByRole('checkbox', { name: t.table.choose(FAILED_MOLD.moldCode) })
      .closest('tr') as HTMLElement;
    expect(within(failedRow).getByText(t.table.printFailed)).toBeTruthy();
    expect(screen.queryByText(DISPOSED_MOLD.moldCode)).toBeNull();

    const list = sent.find((each) => each.path === '/mdm/molds');
    expect(list?.search.get('includeInactive')).toBe('false');
    const summary = sent.find((each) => each.path === 'summary');
    expect(summary?.search.get('targetTypeCode')).toBe('MOLD');
    expect(summary?.search.get('documentTypeCode')).toBe('TOOL_LABEL');
  });

  it('재발행으로 바꾸면 발행 횟수와 최근 발행을 보인다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.tabs.printed }));

    expect(
      await screen.findByRole('checkbox', { name: t.table.choose(DONE_MOLD.moldCode) }),
    ).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: t.table.issueCount })).toBeTruthy();
    expect(screen.getByText(t.table.issueCountValue(2))).toBeTruthy();
  });

  it('처음 찍는 툴은 사유 없이 툴 QR 라벨로 발행하고, QR 에 툴코드만 실어 찍은 뒤 결과를 보고한다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await loaded());
    await user.click(screen.getByRole('checkbox', { name: t.table.choose(NEW_JIG.moldCode) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));

    expect(await screen.findByText(t.result.printed(2))).toBeTruthy();
    expect(issues(sent)).toEqual([
      {
        documentTypeCode: 'TOOL_LABEL',
        targets: [{ targetTypeCode: 'MOLD', targetId: NEW_MOLD.moldId }],
        printerName: 'syn-label-printer',
      },
      {
        documentTypeCode: 'TOOL_LABEL',
        targets: [{ targetTypeCode: 'MOLD', targetId: NEW_JIG.moldId }],
        printerName: 'syn-label-printer',
      },
    ]);
    expect(printed).toHaveLength(2);
    expect(printed[0]).toMatch(/QRCODE \d+,\d+,M,\d+,A,0,M2,"SYN-MD-0001"/u);
    expect(printed[0]).toContain('#3');
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
  });

  it('발행한 적 있는 툴이 섞이면 사유를 고른 뒤에만 찍고, 처음 찍는 툴에는 사유를 싣지 않는다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await user.click(await loaded());
    await user.click(screen.getByRole('checkbox', { name: t.table.choose(FAILED_MOLD.moldCode) }));
    await user.click(screen.getByRole('button', { name: t.bar.print(2) }));

    const dialog = await screen.findByRole('dialog');
    expect(issues(sent)).toHaveLength(0);
    await user.click(within(dialog).getByRole('radio', { name: '훼손' }));
    await user.click(within(dialog).getByRole('button', { name: t.reasons.confirm(2) }));

    await waitFor(() => {
      expect(issues(sent)).toHaveLength(2);
    });
    expect(issues(sent)).toEqual([
      expect.not.objectContaining({ reissueReasonCode: expect.anything() as unknown }),
      expect.objectContaining({
        targets: [{ targetTypeCode: 'MOLD', targetId: FAILED_MOLD.moldId }],
        reissueReasonCode: 'DAMAGED',
      }),
    ]);
  });

  it('툴코드를 스캔하면 그 툴을 고르고, 다른 보기에 있으면 그 보기로 옮긴다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    const field = screen.getByRole('textbox', { name: t.search.label });
    await user.type(field, 'syn-md-0003{Enter}');

    expect(await screen.findByRole('tab', { name: t.tabs.printed, selected: true })).toBeTruthy();
    expect(
      screen.getByRole('checkbox', { name: t.table.choose(DONE_MOLD.moldCode) }),
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('등록되지 않은 툴코드를 스캔하면 칸 아래에 알린다', async () => {
    const user = userEvent.setup();
    render();

    await loaded();
    await user.type(screen.getByRole('textbox', { name: t.search.label }), 'NO-SUCH{Enter}');

    expect(await screen.findByText(t.search.notFound)).toBeTruthy();
  });

  it('사번이 없으면 발행을 열지 않는다', async () => {
    const user = userEvent.setup();
    render({ workerNo: null });

    await user.click(await loaded());

    expect(screen.getByRole('button', { name: t.bar.print(1) })).toBeDisabled();
  });

  it('발행할 툴이 없으면 건수 0 과 빈 안내를 보인다', async () => {
    render({ molds: [DONE_MOLD] });

    expect(await screen.findByText(t.empty.unprintedTitle)).toBeTruthy();
    expect(within(unprintedTab()).getByText('0')).toBeTruthy();
  });
});
