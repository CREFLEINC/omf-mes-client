import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PuToastHost } from '../../patterns/pop-uniform';
import { PopLocationLabelScreen } from './screen';

const t = messages.popLocationLabel;

const ENTRY_ROUTE = '/pop/location-label?workerNo=3391';

const pathOf = (request: Request): string => new URL(request.url).pathname;

const WAREHOUSE = {
  warehouseId: 7,
  plantId: 1,
  warehouseCode: 'S230',
  warehouseName: '자재창고',
  warehouseTypeCode: 'MATERIAL',
  isExternal: false,
  isDefect: false,
  isActive: true,
};

const location = (
  locationId: number,
  locationCode: string,
  isActive = true,
  isLeaf = true,
  parentLocationId: number | null = null,
  locationLevelCode?: string,
) => ({
  locationId,
  warehouseId: 7,
  parentLocationId,
  locationCode,
  locationName: `${locationCode} NAME`,
  isActive,
  isLeaf,
  ...(locationLevelCode === undefined ? {} : { locationLevelCode }),
  aliasName: locationCode === 'S230-01' ? '입구 선반' : null,
});

const LOCATIONS = [
  location(41, 'S230-01'),
  location(42, 'S230-02'),
  location(43, 'S230-03', false),
];

const issuedRecord = (documentIssueLogId: number, targetId: number, issueSeq: number) => ({
  documentIssueLogId,
  documentTypeCode: 'LOCATION_LABEL',
  target: { targetTypeCode: 'LOCATION', targetId },
  issueSeq,
  issuedBy: 1,
  issuedByName: '샘플 작업자',
  issuedAt: '2026-09-16T01:00:00Z',
  printOutcome: 'PENDING',
});

interface Options {
  issueCounts?: Record<number, number>;
  printers?: unknown[];
  writes?: Request[];
  reports?: Request[];
  renditionCalls?: string[];
  renditionFails?: boolean;
  summaryFails?: boolean;
  locations?: ReturnType<typeof location>[];
  locationCalls?: URLSearchParams[];
  countsGrowOnWrite?: boolean;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/mdm/warehouses',
    respond: () => jsonResponse({ items: [WAREHOUSE], page: { total: 1 } }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/locations',
    respond: (request) => {
      const search = new URL(request.url).searchParams;
      const all = (options.locations ?? LOCATIONS).filter(
        (each) => search.get('includeInactive') === 'true' || each.isActive,
      );
      const page = Number(search.get('page') ?? '1');
      const size = Number(search.get('size') ?? '50');

      options.locationCalls?.push(search);

      return jsonResponse({
        items: all.slice((page - 1) * size, page * size),
        page: { total: all.length },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: options.printers ?? [
          {
            printerName: 'label-a',
            displayName: '샘플 라벨 프린터 A',
            status: 'READY',
            statusMessage: '대기 중',
            isDefault: true,
            supportedDocumentTypeCodes: ['LOCATION_LABEL'],
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          {
            codeValueId: 1,
            code: 'DAMAGED',
            codeName: '라벨 훼손',
            displayOrder: 1,
            isActive: true,
          },
          { codeValueId: 2, code: 'LOST', codeName: '라벨 분실', displayOrder: 2, isActive: true },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues/summary',
    respond: (request) => {
      if (options.summaryFails === true) {
        return jsonResponse({ message: '조회 실패' }, { status: 500 });
      }

      const targetIds = new URL(request.url).searchParams
        .getAll('targetIds')
        .flatMap((each) => each.split(','))
        .map(Number);

      return jsonResponse({
        items: targetIds.map((targetId) => ({
          targetTypeCode: 'LOCATION',
          targetId,
          issueCount: options.issueCounts?.[targetId] ?? 0,
          lastIssueSeq: options.issueCounts?.[targetId] ?? 0,
        })),
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      options.writes?.push(request.clone());
      const body = (await request.clone().json()) as { targets: { targetId: number }[] };
      const items = body.targets.map((target, index) =>
        issuedRecord(
          7000 + index,
          target.targetId,
          (options.issueCounts?.[target.targetId] ?? 0) + 1,
        ),
      );

      if (options.countsGrowOnWrite === true) {
        const counts = (options.issueCounts ??= {});
        for (const target of body.targets) {
          counts[target.targetId] = (counts[target.targetId] ?? 0) + 1;
        }
      }

      return jsonResponse({ items, issuedCount: body.targets.length }, { status: 201 });
    },
  },
  {
    match: (request) => /\/app\/document-issues\/\d+\/rendition$/u.test(pathOf(request)),
    respond: (request) => {
      options.renditionCalls?.push(request.url);

      if (options.renditionFails === true) {
        return jsonResponse({ message: '그리지 못했습니다' }, { status: 500 });
      }

      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    },
  },
  {
    match: (request) => pathOf(request).endsWith(':report-print'),
    respond: (request) => {
      options.reports?.push(request.clone());

      return jsonResponse({ ok: true });
    },
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <>
      <PopLocationLabelScreen />
      <PuToastHost />
    </>,
    {
      route: ENTRY_ROUTE,
      fetch: createStubFetch(routes(options)),
    },
  );

const installPrintBridge = (save: (...args: unknown[]) => Promise<string>) => {
  (globalThis as { pop?: unknown }).pop = { rendition: { save } };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
  vi.restoreAllMocks();
});

const chooseWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: t.warehouse.label }));
  await user.click(await screen.findByRole('option', { name: /S230/u }));
};

const chooseLocation = async (user: ReturnType<typeof userEvent.setup>, locationCode: string) => {
  await user.click(await screen.findByRole('checkbox', { name: t.location.choose(locationCode) }));
};

const searchFor = async (user: ReturnType<typeof userEvent.setup>, query: string) => {
  await user.click(await screen.findByRole('searchbox', { name: t.location.search }));
  const dialog = await screen.findByRole('dialog');
  const input = within(dialog).getByRole('textbox', { name: t.location.search });
  await user.clear(input);
  await user.type(input, `${query}{Enter}`);
};

const clickIssue = async (user: ReturnType<typeof userEvent.setup>) => {
  const button = await screen.findByRole('button', { name: /^라벨 \d+장 발행$/u });

  await waitFor(() => {
    expect(button).toBeEnabled();
  });

  await user.click(button);
};

describe('P-06-01 창고 적재 위치 라벨 발행', () => {
  it('처음 찍는 자리는 사유를 묻지 않고 발행하고, 셸로 라벨을 보낸 뒤 결과를 보고한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const reports: Request[] = [];
    const renditionCalls: string[] = [];
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ writes, reports, renditionCalls });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    await expect(writes[0]?.clone().json()).resolves.toEqual({
      documentTypeCode: 'LOCATION_LABEL',
      targets: [{ targetTypeCode: 'LOCATION', targetId: 41 }],
      printerName: 'label-a',
    });

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
    expect(renditionCalls).toHaveLength(0);
    await waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    await expect(reports[0]?.clone().json()).resolves.toEqual({ outcome: 'SUCCEEDED' });
    expect(await screen.findByText(t.print.printed(1))).toBeInTheDocument();
  });

  it('목록에 위치마다 출력 횟수를 보이고, 방금 찍은 줄은 표시를 달고 선택을 푼다', async () => {
    const user = userEvent.setup();
    installPrintBridge(vi.fn().mockResolvedValue('/tmp/label.tspl'));

    renderScreen({ issueCounts: { 42: 2 }, countsGrowOnWrite: true });

    await chooseWarehouse(user);

    await screen.findByRole('checkbox', { name: t.location.choose('S230-01') });
    const rowOf = (locationCode: string) =>
      screen.getByRole('checkbox', { name: t.location.choose(locationCode) });

    await waitFor(() => {
      expect(within(rowOf('S230-02')).getByText(t.location.printCount(2))).toBeInTheDocument();
    });
    expect(within(rowOf('S230-01')).getByText(t.location.neverPrinted)).toBeInTheDocument();
    expect(screen.queryByText(t.location.justPrinted)).not.toBeInTheDocument();

    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    expect(await screen.findByText(t.print.printed(1))).toBeInTheDocument();
    await waitFor(() => {
      expect(within(rowOf('S230-01')).getByText(t.location.printCount(1))).toBeInTheDocument();
    });
    expect(within(rowOf('S230-01')).getByText(t.location.justPrinted)).toBeInTheDocument();
    expect(rowOf('S230-01')).toHaveClass('ll-just-printed');
    expect(within(rowOf('S230-02')).queryByText(t.location.justPrinted)).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: t.location.choose('S230-01') })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    await chooseLocation(user, 'S230-02');

    expect(within(rowOf('S230-01')).getByText(t.location.justPrinted)).toBeInTheDocument();
  });

  it('위치명으로 여러 번 검색하며 고른 위치를 한 번에 발행하고, 창고를 바꾸면 검색어를 비운다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes });

    await chooseWarehouse(user);
    await searchFor(user, '입구');

    await waitFor(() => {
      expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    });
    await chooseLocation(user, 'S230-01');

    await searchFor(user, '02 name');
    await chooseLocation(user, 'S230-02');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);

    await clickIssue(user);
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(writes[0]?.clone().json()).resolves.toMatchObject({
      targets: [{ targetId: 41 }, { targetId: 42 }],
    });

    await searchFor(user, '없는 위치');
    expect(await screen.findByText(t.location.emptySearch)).toBeInTheDocument();

    await chooseWarehouse(user);
    expect(await screen.findByRole('searchbox', { name: t.location.search })).toHaveValue('');
    expect(await screen.findAllByRole('checkbox')).toHaveLength(2);
  });

  it('인쇄에 실패한 줄은 실패 표시를 달고 선택을 남긴다', async () => {
    const user = userEvent.setup();
    installPrintBridge(vi.fn().mockRejectedValue(new Error('프린터를 찾을 수 없습니다')));

    renderScreen();

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    const row = (await screen.findByText(t.location.justFailed)).closest('[role="checkbox"]');

    expect(row).toHaveClass('ll-just-failed');
    expect(row).toHaveAccessibleName(t.location.choose('S230-01'));
    expect(row).toHaveAttribute('aria-checked', 'true');
  });

  it('이미 찍은 자리가 섞이면 사유를 받은 뒤에야 발행한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    installPrintBridge(vi.fn().mockResolvedValue('/tmp/label.tspl'));

    renderScreen({ writes, issueCounts: { 42: 2 } });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    expect(await screen.findByText(t.reissue.notice(1))).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    await user.click(await screen.findByRole('radio', { name: '라벨 훼손' }));
    await user.click(await screen.findByRole('button', { name: t.reissue.confirm }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(writes[0]?.clone().json()).resolves.toMatchObject({
      reissueReasonCode: 'DAMAGED',
    });
  });

  it('한 건이 인쇄에 실패해도 나머지를 계속 찍고, 실패한 자리를 위치 코드로 짚는다', async () => {
    const user = userEvent.setup();
    const reports: Request[] = [];
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('프린터를 찾을 수 없습니다'))
      .mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ reports });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2);
    });

    expect(await screen.findByText(t.print.summary(1, 1))).toBeInTheDocument();
    expect(
      await screen.findByText(t.print.failedAt('S230-01', '프린터를 찾을 수 없습니다')),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(reports).toHaveLength(2);
    });
    await expect(reports[0]?.clone().json()).resolves.toMatchObject({ outcome: 'FAILED' });
  });

  it('인쇄 통로가 없으면 발행만 하고, 인쇄했다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const reports: Request[] = [];
    const renditionCalls: string[] = [];

    renderScreen({ writes, reports, renditionCalls });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    expect(renditionCalls).toHaveLength(0);
    expect(reports).toHaveLength(0);
    expect(await screen.findByText(t.print.noBridge)).toBeInTheDocument();
  });

  it('작은 용지 50 × 30 mm TSPL 을 tspl 형식으로 보내고, QR 에는 위치 코드만 싣는다', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({});

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-02');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });

    const [bytes, , , format] = save.mock.calls[0] as [Uint8Array, string, string, string];
    const command = new TextDecoder().decode(bytes);

    expect(format).toBe('tspl');
    expect(command).toContain('SIZE 50 mm,30 mm');
    expect(command).toContain('"S230-02"');
    expect(command).toContain('"WH S230"');
    expect(command).toContain('"#1"');
    expect(command).not.toContain('NAME');
    expect(command).toMatch(/QRCODE [^\r\n]*,"S230-02"\r\n/u);
  });

  it('별칭이 있으면 별칭과 창고를 같은 크기로 찍고 위치 코드 글은 싣지 않는다', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({});

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });

    const [bytes] = save.mock.calls[0] as [Uint8Array];
    const lines = [
      ...new TextDecoder().decode(bytes).matchAll(/^TEXT \d+,\d+,"0",0,(\d+),\d+,"([^"]*)"\r$/gmu),
    ].map((match) => ({ point: Number(match[1]), content: match[2] }));

    const alias = lines.find((line) => line.content === '?? ??');
    const warehouse = lines.find((line) => line.content === 'WH S230');

    expect(lines.map((line) => line.content)).toEqual(
      expect.arrayContaining(['LOCATION', '?? ??', 'WH S230', '#1']),
    );
    expect(lines.map((line) => line.content)).not.toContain('S230-01');
    expect(alias?.point).toBe(warehouse?.point);
  });

  it('발행 이력을 못 물으면 사유와 다시 시도를 보이고, 발행을 열지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen({ summaryFails: true });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');

    expect(await screen.findByText(t.issue.summaryFailed)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: t.issue.retrySummary })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.actionCount(1) })).toBeDisabled();
  });

  it('서버 렌디션이 실패해도 라벨은 찍힌다 — 렌디션을 부르지 않는다', async () => {
    const user = userEvent.setup();
    const reports: Request[] = [];
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);

    renderScreen({ reports, renditionFails: true });

    await chooseWarehouse(user);
    await chooseLocation(user, 'S230-01');
    await clickIssue(user);

    await waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    expect(save).toHaveBeenCalledTimes(1);
    await expect(reports[0]?.clone().json()).resolves.toEqual({ outcome: 'SUCCEEDED' });
    expect(await screen.findByText(t.print.printed(1))).toBeInTheDocument();
  });

  it('창고를 고르기 전에는 고르라고 안내하고, 고르면 위치를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();

    expect(await screen.findByText(t.location.awaitingWarehouse)).toBeInTheDocument();
    await chooseWarehouse(user);
    expect(await screen.findByText('S230-01')).toBeInTheDocument();
    expect(screen.queryByText(t.location.awaitingWarehouse)).toBeNull();
  });

  it('미사용 위치에만 「미사용」 표시를 단다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await chooseWarehouse(user);
    await user.click(await screen.findByRole('tab', { name: t.location.usage.all }));

    const tileOf = async (locationCode: string) =>
      screen.findByRole('checkbox', { name: t.location.choose(locationCode) });

    expect(within(await tileOf('S230-03')).getByText(t.location.inactive)).toBeInTheDocument();
    expect(within(await tileOf('S230-01')).queryByText(t.location.inactive)).toBeNull();
    expect(within(await tileOf('S230-02')).queryByText(t.location.inactive)).toBeNull();
  });

  it('사용 여부 구분 단추로 미사용 위치를 숨기거나 따로 본다', async () => {
    const user = userEvent.setup();
    const locationCalls: URLSearchParams[] = [];
    renderScreen({ locationCalls });

    await chooseWarehouse(user);
    await screen.findByText('S230-01');

    expect(screen.getByRole('tab', { name: t.location.usage.active })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(locationCalls[0]?.get('includeInactive')).toBe('false');
    expect(screen.getByText('S230-02')).toBeInTheDocument();
    expect(screen.queryByText('S230-03')).not.toBeInTheDocument();

    await chooseLocation(user, 'S230-01');
    await user.click(screen.getByRole('tab', { name: t.location.usage.inactive }));

    await screen.findByText('S230-03');
    expect(screen.queryByText('S230-01')).not.toBeInTheDocument();
    expect(screen.queryByText('S230-02')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: t.location.choose('S230-03') })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('button', { name: t.issue.action })).toBeDisabled();

    await user.click(screen.getByRole('tab', { name: t.location.usage.all }));

    await screen.findByText('S230-01');
    expect(screen.getByText('S230-02')).toBeInTheDocument();
    expect(screen.getByText('S230-03')).toBeInTheDocument();
    expect(locationCalls.at(-1)?.get('includeInactive')).toBe('true');
  });

  it('미사용 위치가 없으면 미사용 보기에서 그렇다고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen({ locations: [location(41, 'S230-01'), location(42, 'S230-02')] });

    await chooseWarehouse(user);
    await screen.findByText('S230-01');
    await user.click(screen.getByRole('tab', { name: t.location.usage.inactive }));

    expect(await screen.findByText(t.location.emptyInactive)).toBeInTheDocument();
  });

  it('별칭이 있으면 별칭을, 없으면 코드와 다른 위치명을 코드와 함께 적는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await chooseWarehouse(user);

    const first = await screen.findByRole('checkbox', { name: t.location.choose('S230-01') });
    const second = screen.getByRole('checkbox', { name: t.location.choose('S230-02') });

    expect(within(first).getByText('입구 선반')).toBeInTheDocument();
    expect(within(first).getByText('S230-01')).toBeInTheDocument();
    expect(within(second).getByText('S230-02 NAME')).toBeInTheDocument();
  });

  it('구역 · 랙 · 층으로 나눠 보이고, 구역을 누르면 그 구역만 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({
      locations: [
        location(1, 'S230-Z01', true, false, null, 'ZONE'),
        location(2, 'S230-Z01-R001', true, false, 1, 'RACK'),
        location(3, 'S230-Z01-R001-L01', true, false, 2, 'LEVEL'),
        location(4, 'S230-Z01-R001-L01-C01', true, true, 3, 'CELL'),
        location(5, 'S230-Z01-R001-L01-C02', true, true, 3, 'CELL'),
        location(6, 'S230-Z02', true, false, null, 'ZONE'),
        location(7, 'S230-Z02-R001', true, false, 6, 'RACK'),
        location(8, 'S230-Z02-R001-C01', true, true, 7, 'CELL'),
      ],
    });

    await chooseWarehouse(user);
    expect(await screen.findAllByRole('checkbox')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: /S230-Z01 NAME/u }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);

    const rack = screen.getByRole('region', { name: t.rack.name('S230-Z01-R001 NAME') });

    expect(within(rack).getByText(t.rack.level('1'))).toBeInTheDocument();
    await user.click(within(rack).getByRole('button'));
    expect(screen.getByRole('button', { name: t.issue.actionCount(2) })).toBeInTheDocument();
  });

  it('프린터가 없으면 맨 위 줄 프린터 칩이 미연결이라 말하고, 본문에 프린터 칸은 없다', async () => {
    renderScreen({ printers: [] });

    expect(
      await screen.findByTitle(messages.productionResult.flow.work.printerNone),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: messages.popLocationLabel.printer.label }),
    ).toBeNull();
    expect(screen.queryByText(/등록된 프린터가 없습니다/u)).not.toBeInTheDocument();
  });

  it('사번이 없으면 발행을 열지 않는다', async () => {
    renderWithProviders(<PopLocationLabelScreen />, {
      route: '/pop/location-label',
      fetch: createStubFetch(routes({})),
    });

    expect(await screen.findByText(messages.popChrome.workerMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.issue.action })).toBeDisabled();
  });

  it('위치가 50곳을 넘어도 모두 보이고 한 번에 고른다', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 60 }, (_, index) =>
      location(1000 + index, `S230-${String(index + 1).padStart(3, '0')}`),
    );
    renderScreen({ locations: many });

    await chooseWarehouse(user);
    await screen.findByRole('checkbox', { name: t.location.choose('S230-060') });
    expect(screen.getAllByRole('checkbox')).toHaveLength(60);

    await user.click(screen.getByRole('button', { name: t.location.selectAll(60) }));
    expect(screen.getByRole('button', { name: t.issue.actionCount(60) })).toBeInTheDocument();
  });

  it('하위 위치가 있는 구역·랙·층은 빼고 맨 끝 위치만 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({
      locations: [
        location(51, 'S230-Z01', true, false),
        location(52, 'S230-Z01-R001', true, false),
        location(53, 'S230-Z01-R001-L01-C01'),
      ],
    });

    await chooseWarehouse(user);

    expect(
      await screen.findByRole('checkbox', { name: t.location.choose('S230-Z01-R001-L01-C01') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: t.location.choose('S230-Z01') })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: t.location.choose('S230-Z01-R001') })).toBeNull();
  });

  it('미사용 탭에서 꺼진 하위 위치만 둔 꺼진 구역은 빼고 맨 끝 위치만 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({
      locations: [
        location(61, 'S230-Z09', false, true),
        location(62, 'S230-Z09-C01', false, true, 61),
      ],
    });

    await chooseWarehouse(user);
    await user.click(screen.getByRole('tab', { name: t.location.usage.inactive }));

    expect(
      await screen.findByRole('checkbox', { name: t.location.choose('S230-Z09-C01') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: t.location.choose('S230-Z09') })).toBeNull();
  });
});
