import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PopToolLabelScreen } from './screen';

const t = messages.popToolLabel;
const nav = messages.screenPatterns.pageNav;

afterEach(() => {
  delete window.pop;
});

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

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

const equipment = (equipmentId: number, equipmentCode: string, statusCode = 'IN_SERVICE') => ({
  equipmentId,
  plantId: 7701,
  equipmentCode,
  equipmentName: `${equipmentCode} NAME`,
  equipmentTypeCode: 'INJECTION',
  statusCode,
  calibrationRequired: false,
  isActive: true,
});

const NEW_EQUIPMENT = equipment(71, 'SYN-EQ-0001');
const DISPOSED_EQUIPMENT = equipment(72, 'SYN-EQ-0002', 'DISPOSED');

const SUMMARIES: Record<number, { issueCount: number; lastPrintOutcome: string }> = {
  33: { issueCount: 1, lastPrintOutcome: 'FAILED' },
  34: { issueCount: 2, lastPrintOutcome: 'SUCCEEDED' },
};

const targetOf = (id: number, code: string, name: string, typeCode: string) => {
  const issue = SUMMARIES[id];

  return {
    targetId: id,
    code,
    name,
    typeCode,
    cavityCount: typeCode === 'INJECTION' ? null : 4,
    labelState:
      issue === undefined || issue.lastPrintOutcome === 'FAILED' ? 'UNPRINTED' : 'PRINTED',
    issueCount: issue?.issueCount ?? 0,
    lastIssuedAt: issue === undefined ? null : '2026-12-10T01:00:00Z',
    lastPrintOutcome: issue?.lastPrintOutcome ?? null,
  };
};

const render = (
  options: {
    workerNo?: string | null;
    molds?: ReturnType<typeof mold>[];
    warehouseId?: number;
  } = {},
) => {
  const sent: Sent[] = [];
  let seq = 0;
  const molds = options.molds ?? [NEW_MOLD, NEW_JIG, FAILED_MOLD, DONE_MOLD, DISPOSED_MOLD];
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/app/tool-label-targets',
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        const q = search.get('q');
        const code = search.get('code');
        const state = search.get('labelState');
        const page = Number(search.get('page'));
        const size = Number(search.get('size'));
        const all =
          search.get('targetTypeCode') === 'MOLD'
            ? molds
                .filter((each) => each.statusCode !== 'DISPOSED')
                .map((each) =>
                  targetOf(each.moldId, each.moldCode, each.moldName, each.toolTypeCode),
                )
            : [
                targetOf(
                  NEW_EQUIPMENT.equipmentId,
                  NEW_EQUIPMENT.equipmentCode,
                  NEW_EQUIPMENT.equipmentName,
                  NEW_EQUIPMENT.equipmentTypeCode,
                ),
              ];
        const found = all.filter(
          (each) =>
            (state === null || each.labelState === state) &&
            (code === null || each.code === code) &&
            (q === null || each.code.includes(q)),
        );

        sent.push({ path: 'targets', search, body: null });

        return jsonResponse({
          items: found.slice((page - 1) * size, page * size),
          page: { page, size, total: found.length },
          unprintedCount: all.filter((each) => each.labelState === 'UNPRINTED').length,
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/molds',
      respond: (request) => {
        const search = new URL(request.url).searchParams;

        sent.push({ path: '/mdm/molds', search, body: null });

        return jsonResponse({ items: molds, page: { page: 1, size: 200, total: molds.length } });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/terminals/7/accessible-screens',
      respond: () => jsonResponse({ screenCodes: ['P-05-03', 'P-06-04'] }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/equipments',
      respond: () =>
        jsonResponse({
          items: [NEW_EQUIPMENT, DISPOSED_EQUIPMENT],
          page: { page: 1, size: 200, total: 2 },
        }),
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
    warehouseId: options.warehouseId ?? null,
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
const issues = (sent: Sent[]) =>
  sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body);

describe('P-05-03 금형/설비 QR 라벨 발행', () => {
  it('대상을 설비로 바꾸면 설비 QR 라벨로 발행하고, QR 에 설비코드만 실어 찍는다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render();

    await loaded();
    await user.click(screen.getByRole('tab', { name: t.target.EQUIPMENT }));
    await user.click(
      await screen.findByRole('checkbox', { name: t.table.choose(NEW_EQUIPMENT.equipmentCode) }),
    );
    expect(
      screen.queryByRole('checkbox', { name: t.table.choose(DISPOSED_EQUIPMENT.equipmentCode) }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: t.bar.print(1) }));

    expect(await screen.findByText(t.equipment.result.printed(1))).toBeTruthy();
    const summary = sent.filter((each) => each.path === 'summary').at(-1)?.search;
    expect(summary?.get('targetTypeCode')).toBe('EQUIPMENT');
    expect(summary?.get('documentTypeCode')).toBe('EQUIPMENT_LABEL');
    expect(issues(sent)).toEqual([
      {
        documentTypeCode: 'EQUIPMENT_LABEL',
        targets: [{ targetTypeCode: 'EQUIPMENT', targetId: NEW_EQUIPMENT.equipmentId }],
        printerName: 'syn-label-printer',
      },
    ]);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatch(/QRCODE \d+,\d+,M,\d+,A,0,M2,"SYN-EQ-0001"/u);
    expect(printed[0]).toContain('"EQUIPMENT"');
    expect(printed[0]).not.toContain('"TOOL"');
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

  it('PC 모드에서는 라벨 출력 보기에 금형/설비가 서고, 설비를 골라 같은 요청으로 발행한다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = render({ warehouseId: 7 });

    await screen.findByRole('checkbox', { name: t.table.choose(NEW_MOLD.moldCode) });
    expect(
      await screen.findByRole('button', { name: messages.popLabelPrint.views.tool, pressed: true }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.target.EQUIPMENT }));
    await user.click(
      await screen.findByRole('checkbox', { name: t.table.choose(NEW_EQUIPMENT.equipmentCode) }),
    );
    await user.click(screen.getByRole('button', { name: new RegExp(t.bar.print(1), 'u') }));

    expect(await screen.findByText(t.equipment.result.printed(1))).toBeTruthy();
    expect(issues(sent)).toEqual([
      {
        documentTypeCode: 'EQUIPMENT_LABEL',
        targets: [{ targetTypeCode: 'EQUIPMENT', targetId: NEW_EQUIPMENT.equipmentId }],
        printerName: 'syn-label-printer',
      },
    ]);
    expect(printed[0]).toMatch(/QRCODE \d+,\d+,M,\d+,A,0,M2,"SYN-EQ-0001"/u);
  });

  it('PC 모드는 100건씩 받고, 다른 쪽에서 고른 것까지 코드순으로 함께 발행한다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const codeOf = (index: number) => `SYN-MD-${String(index).padStart(4, '0')}`;
    const { sent } = render({
      warehouseId: 7,
      molds: Array.from({ length: 201 }, (_each, index) => mold(1001 + index, codeOf(index + 1))),
    });
    const pick = async (index: number) => {
      await user.click(
        await screen.findByRole('checkbox', { name: t.table.choose(codeOf(index)) }),
      );
    };

    await screen.findByRole('checkbox', { name: t.table.choose(codeOf(100)) });
    expect(screen.getByText(t.pc.rows(201))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: nav.last }));
    await pick(201);
    expect(screen.getByRole('cell', { name: '201' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: nav.first }));
    await pick(1);
    await user.click(screen.getByRole('checkbox', { name: t.pc.pickAll }));
    await user.click(screen.getByRole('checkbox', { name: t.pc.pickAll }));
    expect(screen.getByText(t.pc.picked(1))).toBeInTheDocument();
    await pick(1);
    await user.keyboard('{F9}');

    await waitFor(() => {
      expect(issues(sent)).toEqual([
        expect.objectContaining({ targets: [{ targetTypeCode: 'MOLD', targetId: 1001 }] }),
        expect.objectContaining({ targets: [{ targetTypeCode: 'MOLD', targetId: 1201 }] }),
      ]);
    });
    expect(
      sent
        .filter((each) => each.path === 'targets')
        .slice(0, 2)
        .map((each) => each.search.toString()),
    ).toEqual(['targetTypeCode=MOLD&page=1&size=100', 'targetTypeCode=MOLD&page=3&size=100']);
    expect(sent.some((each) => each.path === '/mdm/molds' || each.path === 'summary')).toBe(false);
  });

  it('PC 모드는 스캔한 코드를 서버에서 찾아 고르고, 발행 상태와 검색을 서버에 보낸다', async () => {
    shellPrints();
    const user = userEvent.setup();
    const { sent } = render({ warehouseId: 7 });
    const calls = () =>
      sent.filter((each) => each.path === 'targets').map((each) => each.search.toString());

    await loaded();
    await user.selectOptions(screen.getByRole('combobox', { name: t.pc.state }), 'UNPRINTED');
    await waitFor(() => {
      expect(calls()).toContain('targetTypeCode=MOLD&labelState=UNPRINTED&page=1&size=100');
    });

    await user.type(
      screen.getByRole('textbox', { name: messages.popStockInquiry.search.label }),
      `${DONE_MOLD.moldCode}{Enter}`,
    );
    expect(
      await screen.findByRole('checkbox', { name: t.table.choose(DONE_MOLD.moldCode) }),
    ).toBeChecked();
    expect(calls()).toContain(`targetTypeCode=MOLD&code=${DONE_MOLD.moldCode}&page=1&size=1`);
    await waitFor(() => {
      expect(calls()).toContain(`targetTypeCode=MOLD&q=${DONE_MOLD.moldCode}&page=1&size=100`);
    });

    await user.keyboard('{F9}');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: '훼손' }));
    await user.click(within(dialog).getByRole('button', { name: t.reasons.confirm(1) }));
    await waitFor(() => {
      expect(issues(sent)).toEqual([
        expect.objectContaining({
          targets: [{ targetTypeCode: 'MOLD', targetId: DONE_MOLD.moldId }],
          reissueReasonCode: 'DAMAGED',
        }),
      ]);
    });
  });
});
