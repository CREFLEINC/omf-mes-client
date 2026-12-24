import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PC_PRINTER_KEY } from '../../patterns/pop-printer-choice';
import { ISSUE_UNIT_STORAGE_KEY } from './issue-unit';
import { PRINTER_STORAGE_KEY } from './printer-choice';
import {
  HARNESS_NOW,
  WORKER_NO,
  group,
  lot,
  renderLabelScreen,
  sentTo,
  type HarnessOptions,
  type Sent,
} from './screen-harness';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HARNESS_NOW);
});

afterEach(() => {
  vi.useRealTimers();
  delete window.pop;
  try {
    window.localStorage.removeItem(PRINTER_STORAGE_KEY);
    window.localStorage.removeItem(PC_PRINTER_KEY);
    window.localStorage.removeItem(ISSUE_UNIT_STORAGE_KEY);
  } catch {}
});

type SaveFn = (...args: unknown[]) => Promise<string>;

const installShell = (save: SaveFn = vi.fn(async () => 'C:/syn/label.prn')) => {
  window.pop = { rendition: { save } } as unknown as typeof window.pop;

  return save;
};

const waitingOnly = (count: number, over: Partial<Parameters<typeof group>[1]> = {}) =>
  ({
    groups: [
      group(
        Array.from({ length: count }, (_, index) => lot(9001 + index)),
        over,
      ),
    ],
  }) satisfies HarnessOptions;

const rows = (): HTMLElement[] => screen.queryAllByRole('checkbox', { name: /SYN-ITEM-01\|/u });

const pickFirst = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const suppliers = await screen.findByRole('list', { name: tp.threeCols.suppliers });
  await user.click(within(suppliers).getAllByRole('button')[0] as HTMLElement);
  const items = await screen.findByRole('group', { name: tp.threeCols.items });
  await user.click((await within(items).findAllByRole('button'))[0] as HTMLElement);
};

const checkVisible = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  for (const row of rows()) {
    if (row.getAttribute('aria-checked') !== 'true') await user.click(row);
  }
};

const issueAll = async (user: ReturnType<typeof userEvent.setup>, count: number): Promise<void> => {
  await pickFirst(user);
  await waitFor(() => expect(rows().length).toBeGreaterThan(0));
  await checkVisible(user);
  await user.click(screen.getByRole('button', { name: t.bar.issue(count) }));
  const dialog = await screen.findByRole('dialog', { name: t.preview.title });
  await user.click(within(dialog).getByRole('button', { name: t.preview.print(count) }));
};

const posts = (sent: readonly Sent[]): string[] =>
  sent
    .filter((entry) => entry.method === 'POST')
    .map((entry) => entry.path.replace(/\d+:report-print$/u, 'REPORT'));

const docTypes = (sent: readonly Sent[]): string[] =>
  sentTo(sent, '/app/document-issues').map(
    (entry) => (entry.body as { documentTypeCode: string }).documentTypeCode,
  );

describe('US1-4 라벨 발행 — 차례로 보낸다', () => {
  it('US1-4 미리 보기를 거쳐 고른 LOT 마다 발행 기록 → 한 인쇄 작업 → 장마다 보고, 쓰기마다 사번과 멱등 키를 싣는다 — LOT 등록은 부르지 않는다', async () => {
    const user = userEvent.setup();
    const save = installShell();
    const { sent } = renderLabelScreen(waitingOnly(3));

    await issueAll(user, 3);

    await waitFor(() => expect(screen.getAllByText(t.bar.done(3)).length).toBeGreaterThan(0));
    expect(posts(sent)).toEqual([
      '/app/document-issues',
      '/app/document-issues',
      '/app/document-issues',
      '/app/document-issues/REPORT',
      '/app/document-issues/REPORT',
      '/app/document-issues/REPORT',
    ]);
    expect(
      sentTo(sent, '/app/document-issues').map(
        (entry) => (entry.body as { targets: { lotId: number }[] }).targets[0]?.lotId,
      ),
    ).toEqual([9001, 9002, 9003]);
    expect(save).toHaveBeenCalledTimes(1);
    const [bytes] = (save as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    const commands = new TextDecoder('latin1').decode(bytes as Uint8Array);
    expect(commands.match(/PRINT 1,1/gu)).toHaveLength(3);

    for (const entry of sent.filter((each) => each.method === 'POST')) {
      expect(entry.headers.get('X-Worker-No')).toBe(WORKER_NO);
      expect(entry.headers.get('Idempotency-Key')).not.toBeNull();
    }
  });

  it('US1-4 셸에 TSPL 라벨(라벨지를 모르면 100 × 50 판)을 넘기고 QR 에는 LOT 번호만 싣는다', async () => {
    const user = userEvent.setup();
    const save = vi.fn(async (..._args: unknown[]) => 'C:/syn/label.tspl');
    installShell(save);
    renderLabelScreen(waitingOnly(1));

    await issueAll(user, 1);

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [bytes, , , format] = save.mock.calls[0] ?? [];
    const commands = new TextDecoder('latin1').decode(bytes as Uint8Array);

    expect(format).toBe('tspl');
    expect(commands.startsWith('SIZE 100 mm,50 mm')).toBe(true);
    expect(commands).toContain(',M2,"SYN-ITEM-01|1000|261111|SYN-P-01|0001"\r\n');
    expect(commands).toContain('"MATERIAL LOT"');
    expect(commands).toContain('"SYN-ITEM-01"');
    expect(commands).toContain('"1,000 EA"');
    expect(commands).toContain('PRINT 1,1');
  });

  it('⛔ 보내기 직전에 보니 다른 단말이 먼저 찍은 LOT 은 보내지 않고 「이미 발행됨」으로 둔다', async () => {
    const user = userEvent.setup();
    installShell();
    const { findLot, sent } = renderLabelScreen(waitingOnly(2));

    await pickFirst(user);
    await waitFor(() => expect(rows()).toHaveLength(2));
    await checkVisible(user);
    const other = findLot(9002);
    if (other !== undefined)
      other.lastLabelIssue = {
        issueSeq: 1,
        issuedAt: '2026-11-11T04:00:00Z',
        printOutcome: 'SUCCEEDED',
      };
    await user.click(screen.getByRole('button', { name: t.bar.issue(2) }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.preview.print(2) }),
    );

    await waitFor(() => expect(screen.getByText(t.status.alreadyIssued)).toBeInTheDocument());
    expect(sentTo(sent, '/app/document-issues')).toHaveLength(1);
  });
});

describe('라벨 발행 — 멈추는 자리', () => {
  it('프린터가 응답하지 않으면 그 묶음(10장)을 인쇄 실패로 두고 남은 장은 「멈춤」으로 남긴다', async () => {
    const user = userEvent.setup();
    installShell(vi.fn(async () => Promise.reject(new Error('프린터 응답 없음'))));
    const { sent } = renderLabelScreen(waitingOnly(12));

    await pickFirst(user);
    await waitFor(() => expect(rows()).toHaveLength(12));
    await checkVisible(user);
    await user.click(screen.getByRole('button', { name: t.bar.issue(12) }));
    const dialog = await screen.findByRole('dialog', { name: t.preview.title });
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(12) }));

    await waitFor(() => expect(screen.getByText(t.bar.next.printFailed)).toBeInTheDocument());
    expect(sentTo(sent, '/app/document-issues')).toHaveLength(10);
    expect(screen.getByText(t.work.resultSummary(0, 12))).toBeInTheDocument();
  });
});

describe('라벨 발행 — N장마다 멈추고 이어서', () => {
  it('10장을 찍고 멈춘다 — 「다음 2장 발행」으로 남은 장을 이어 찍는다', async () => {
    const user = userEvent.setup();
    installShell();
    const { sent } = renderLabelScreen(waitingOnly(12));

    await pickFirst(user);
    await waitFor(() => expect(rows()).toHaveLength(12));
    await user.click(screen.getByRole('combobox', { name: t.bar.unit.label }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('option', { name: t.bar.unit.each(10) }),
    );
    await checkVisible(user);
    expect(screen.getByText(t.bar.unitNote(10))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.bar.issueEach(12, 10) }));
    const dialog = await screen.findByRole('dialog', { name: t.preview.title });
    await user.click(within(dialog).getByRole('button', { name: t.preview.print(12) }));

    await waitFor(() => expect(screen.getByText(t.bar.paused(10, 12))).toBeInTheDocument());
    expect(sentTo(sent, '/app/document-issues')).toHaveLength(10);

    await user.click(screen.getByRole('button', { name: t.bar.resume(2) }));
    await waitFor(() => expect(screen.getAllByText(t.bar.done(12)).length).toBeGreaterThan(0));
    expect(window.localStorage.getItem(ISSUE_UNIT_STORAGE_KEY)).toBe('10');
  });
});

describe('라벨 발행 — IQC 대상 품목', () => {
  it('⛔ IQC 대상이어도 자재 관리 LOT 라벨 한 장만 찍는다 — IQC 라벨은 찍지 않는다(omf-all-around#335)', async () => {
    const user = userEvent.setup();
    const save = installShell();
    const { sent } = renderLabelScreen(waitingOnly(1, { inspectionRequired: true }));

    await issueAll(user, 1);

    await waitFor(() => expect(screen.getAllByText(t.bar.done(1)).length).toBeGreaterThan(0));
    expect(docTypes(sent)).toEqual(['MATERIAL_LOT_LABEL']);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('US4-4 출력됨(입하 전) · 입하된 LOT 탭에서 다시 인쇄', () => {
  const PRINTED = (): HarnessOptions => ({
    groups: [
      group([
        lot(9001, {
          lastLabelIssue: {
            issueSeq: 1,
            issuedAt: '2026-11-11T01:00:00Z',
            printOutcome: 'SUCCEEDED',
          },
        }),
        lot(9002, {
          lifecycleStatusCode: 'ACTIVE',
          statusCode: 'DEFECTIVE',
          inboundLotId: 6002,
          inboundLotNo: 'SYN-IL-0002',
          lastLabelIssue: {
            issueSeq: 2,
            issuedAt: '2026-11-10T01:00:00Z',
            printOutcome: 'SUCCEEDED',
          },
        }),
        lot(9003, {
          lastLabelIssue: {
            issueSeq: 1,
            issuedAt: '2026-10-20T01:00:00Z',
            printOutcome: 'SUCCEEDED',
          },
        }),
        lot(9004, {
          lifecycleStatusCode: 'VOIDED',
          lastLabelIssue: {
            issueSeq: 1,
            issuedAt: '2026-11-11T02:00:00Z',
            printOutcome: 'SUCCEEDED',
          },
        }),
      ]),
    ],
  });

  const openTab = async (user: ReturnType<typeof userEvent.setup>, name: string, count: number) => {
    await pickFirst(user);
    await user.click(await screen.findByRole('tab', { name }));
    await waitFor(() => expect(rows()).toHaveLength(count));
  };

  it('US4-4 사유를 고르기 전에는 보내지 않고, 고른 사유를 본문에 실어 출력 차수를 올린다', async () => {
    const user = userEvent.setup();
    installShell();
    const { sent } = renderLabelScreen(PRINTED());

    await openTab(user, tp.tabs.PRINTED, 2);
    await user.click(rows()[0] as HTMLElement);

    expect(screen.getByRole('button', { name: t.reprint.action(1) })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: '훼손' }));
    await user.click(screen.getByRole('button', { name: t.reprint.action(1) }));
    const dialog = await screen.findByRole('dialog', { name: t.preview.reprintTitle });
    expect(within(dialog).getByText(t.preview.reissue(2))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.preview.reprint(1) }));

    await waitFor(() => expect(screen.getAllByText(t.bar.reprinted(1)).length).toBeGreaterThan(0));
    expect(sentTo(sent, '/app/document-issues')[0]?.body).toMatchObject({
      targets: [{ lotId: 9001 }],
      reissueReasonCode: 'DAMAGED',
    });
  });
});

describe('프린터 선택', () => {
  const PRINTERS = { names: ['HT800', 'HT800 #2'], target: 'HT800' };

  const installSelectableShell = (selectable: boolean) => {
    const save = vi.fn(async (..._args: unknown[]) => 'C:/syn/label.prn');
    window.pop = {
      rendition: { save },
      printers: {
        list: async () => ({
          printers: PRINTERS.names.map((name) => ({ name })),
          target: PRINTERS.target,
        }),
        capabilities: async () => (selectable ? { raw: true, selectable } : { raw: true }),
      },
    } as unknown as typeof window.pop;

    return save;
  };

  it('처음에는 셸의 출력 대상이 골라져 있고 그 이름으로 셸에 보낸다', async () => {
    const user = userEvent.setup();
    const save = installSelectableShell(true);
    renderLabelScreen(waitingOnly(1));

    expect(
      await screen.findByRole('button', { name: `${t.printer.choose}: HT800` }),
    ).toBeInTheDocument();
    await issueAll(user, 1);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)?.[4]).toBe('HT800');
  });

  it('머리줄 칩을 눌러 다른 프린터를 고르면 그리로 보내고 이 단말에 기억한다', async () => {
    const user = userEvent.setup();
    const save = installSelectableShell(true);
    const { sent } = renderLabelScreen(waitingOnly(1));

    await user.click(await screen.findByRole('button', { name: `${t.printer.choose}: HT800` }));
    await user.click(await screen.findByRole('option', { name: /HT800 #2/u }));
    await user.click(screen.getByRole('button', { name: messages.popChrome.printerPicker.select }));

    expect(window.localStorage.getItem(PRINTER_STORAGE_KEY)).toBe('HT800 #2');

    await issueAll(user, 1);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)?.[4]).toBe('HT800 #2');
    expect(sentTo(sent, '/app/document-issues')[0]?.body).toMatchObject({
      printerName: 'HT800 #2',
    });
  });

  it('⛔ 고른 프린터를 받지 못하는 옛 설치본에서는 셸에 이름을 싣지 않는다', async () => {
    window.localStorage.setItem(PRINTER_STORAGE_KEY, 'HT800 #2');
    const user = userEvent.setup();
    const save = installSelectableShell(false);
    renderLabelScreen(waitingOnly(1));

    expect(
      await screen.findByRole('button', { name: `${t.printer.choose}: HT800` }),
    ).toBeInTheDocument();
    await issueAll(user, 1);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)).toHaveLength(4);
  });
});
