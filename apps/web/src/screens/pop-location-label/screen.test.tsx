import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PuToastHost } from '../../patterns/pop-uniform';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import { calendarWeek } from '../pop-work-history/period';
import { PopLocationLabelScreen } from './screen';

const t = messages.popLocationLabel;
const nav = messages.screenPatterns.pageNav;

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
  targetCalls?: string[];
  zoneCalls?: string[];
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
    match: (request) => pathOf(request) === '/app/location-label-targets',
    respond: (request) => {
      const search = new URL(request.url).searchParams;
      const page = Number(search.get('page'));
      const size = Number(search.get('size'));
      const all = (options.locations ?? LOCATIONS).filter((each) => each.isActive);

      options.targetCalls?.push(search.toString());

      return jsonResponse({
        items: all.slice((page - 1) * size, page * size).map((each) => {
          const issueCount = options.issueCounts?.[each.locationId] ?? 0;

          return {
            location: {
              locationId: each.locationId,
              locationCode: each.locationCode,
              locationName: each.locationName,
              aliasName: each.aliasName,
              isActive: each.isActive,
            },
            zone: null,
            rack: null,
            level: null,
            issueCount,
            lastIssuedAt: issueCount === 0 ? null : '2026-12-10T01:00:00Z',
            lastPrintOutcome: issueCount === 0 ? null : 'SUCCEEDED',
          };
        }),
        page: { page, size, total: all.length },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/location-label-zones',
    respond: (request) => {
      options.zoneCalls?.push(new URL(request.url).searchParams.toString());

      return jsonResponse({
        locationCount: 5,
        unzonedCount: 2,
        items: [
          {
            zone: { locationId: 11, locationCode: 'Z01', locationName: 'Z01', aliasName: null },
            locationCount: 3,
            racks: [],
          },
        ],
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
        page: { page: 1, size: 200, total: 2 },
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

const NAMES: Readonly<Record<string, string>> = {
  'S230-01': '입구 선반',
  'S230-02': 'S230-02 NAME',
};

const chooseLocation = async (user: ReturnType<typeof userEvent.setup>, locationCode: string) => {
  await user.click(
    await screen.findByRole('checkbox', {
      name: t.location.choose(NAMES[locationCode] ?? locationCode),
    }),
  );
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

const clickIssuePc = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /발행/u })).toBeEnabled();
  });
  await user.keyboard('{F9}');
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

  it('한 건이 인쇄에 실패해도 나머지를 계속 찍고, 실패한 자리를 위치명으로 짚는다', async () => {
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
      await screen.findByText(t.print.failedAt('입구 선반', '프린터를 찾을 수 없습니다')),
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
});

describe('P-06-01 창고 적재 위치 라벨 PC 모드', () => {
  beforeEach(() => {
    rememberPopViewMode('pc');
  });

  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('선택한 위치를 F9 로 발행하고, 선택이 없으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    installPrintBridge(vi.fn().mockResolvedValue('/tmp/label.tspl'));
    renderScreen({ writes });

    const option = await screen.findByRole('option', { name: 'S230 자재창고' });
    await user.selectOptions(screen.getByRole('combobox', { name: t.warehouse.label }), option);
    const box = await screen.findByRole('checkbox', { name: t.location.choose('입구 선반') });
    await user.keyboard('{F9}');
    expect(writes).toHaveLength(0);

    await user.click(box);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /발행/u })).toBeEnabled();
    });
    await user.keyboard('{F9}');

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(writes[0]?.clone().json()).resolves.toMatchObject({
      documentTypeCode: 'LOCATION_LABEL',
      targets: [{ targetTypeCode: 'LOCATION', targetId: 41 }],
    });
  });

  const choosePcWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
    const option = await screen.findByRole('option', { name: 'S230 자재창고' });
    await user.selectOptions(screen.getByRole('combobox', { name: t.warehouse.label }), option);
  };

  it('100건씩 받고, 다른 쪽에서 고른 위치까지 함께 발행한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const targetCalls: string[] = [];
    const locationCalls: URLSearchParams[] = [];
    const save = vi.fn().mockResolvedValue('/tmp/label.tspl');
    installPrintBridge(save);
    renderScreen({
      writes,
      targetCalls,
      locationCalls,
      issueCounts: Object.fromEntries(
        Array.from({ length: 98 }, (_each, index) => [1003 + index, 1]),
      ),
      locations: Array.from({ length: 201 }, (_each, index) =>
        location(1001 + index, `S230-A${String(index + 1)}`),
      ),
    });
    const boxOf = (index: number) =>
      screen.findByRole('checkbox', {
        name: t.location.choose(`S230-A${String(index)} NAME`),
      });

    await choosePcWarehouse(user);
    await boxOf(1);
    expect(screen.getByText(t.pc.rows(201))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: nav.last }));
    await user.click(await boxOf(201));
    await user.click(screen.getByRole('button', { name: nav.first }));
    await user.click(await boxOf(3));
    await user.click(screen.getByRole('button', { name: t.pc.pickUnprinted }));
    expect(await boxOf(3)).not.toBeChecked();
    expect(screen.getByText(t.pc.picked(3))).toBeInTheDocument();
    await clickIssuePc(user);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    await expect(writes[0]?.clone().json()).resolves.toMatchObject({
      targets: [{ targetId: 1201 }, { targetId: 1001 }, { targetId: 1002 }],
    });
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(3);
    });
    const [bytes] = save.mock.calls[0] as [Uint8Array];
    expect(new TextDecoder().decode(bytes)).toContain('S230-A201');
    expect(targetCalls.slice(0, 2)).toEqual([
      'warehouseId=7&usage=ACTIVE&page=1&size=100',
      'warehouseId=7&usage=ACTIVE&page=3&size=100',
    ]);
    expect(locationCalls).toHaveLength(0);
  });

  it('고른 조건을 서버에 보내고 첫 쪽부터 다시 받는다', async () => {
    const user = userEvent.setup();
    const targetCalls: string[] = [];
    const zoneCalls: string[] = [];
    renderScreen({
      targetCalls,
      zoneCalls,
      locations: Array.from({ length: 101 }, (_each, index) =>
        location(1001 + index, `S230-A${String(index + 1)}`),
      ),
    });
    const { from, to } = calendarWeek();
    const lastIs = async (query: string) => {
      await waitFor(() => {
        expect(targetCalls.at(-1)).toBe(query);
      });
    };

    await choosePcWarehouse(user);
    await user.click(await screen.findByRole('button', { name: nav.next }));
    await lastIs('warehouseId=7&usage=ACTIVE&page=2&size=100');

    await user.click(screen.getByRole('button', { name: new RegExp(t.zone.none, 'u') }));
    await lastIs('warehouseId=7&usage=ACTIVE&unzoned=true&page=1&size=100');
    await user.click(screen.getByRole('button', { name: new RegExp(t.zone.name('Z01'), 'u') }));
    await lastIs('warehouseId=7&usage=ACTIVE&scopeLocationId=11&page=1&size=100');

    await user.selectOptions(screen.getByRole('combobox', { name: t.pc.usage }), 'all');
    await lastIs('warehouseId=7&usage=ALL&page=1&size=100');
    await user.selectOptions(screen.getByRole('combobox', { name: t.pc.output }), 'printed');
    await lastIs('warehouseId=7&usage=ALL&labelState=PRINTED&page=1&size=100');
    await user.click(
      screen.getByRole('button', { name: messages.popWorkHistory.period.units.week }),
    );
    await lastIs(
      `warehouseId=7&usage=ALL&labelState=PRINTED&lastIssuedDateFrom=${from}&lastIssuedDateTo=${to}&page=1&size=100`,
    );

    const before = targetCalls.length;
    await user.type(
      screen.getByRole('textbox', { name: messages.popStockInquiry.search.label }),
      'A12',
    );
    await lastIs(
      `warehouseId=7&usage=ALL&q=A12&labelState=PRINTED&lastIssuedDateFrom=${from}&lastIssuedDateTo=${to}&page=1&size=100`,
    );
    expect(targetCalls).toHaveLength(before + 1);
    expect(zoneCalls.at(-1)).toBe('warehouseId=7&usage=ALL&q=A12');
  });
});
