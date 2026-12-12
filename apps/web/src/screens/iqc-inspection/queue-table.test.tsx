import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import { queueItems } from './fixtures';
import { OQC_STATUS_WORDS } from '../oqc-inspection/status-badge';
import { QueueTable } from './queue-table';
import type { ItemNameLookup, NameLookup } from './reference-lookup';
import { toInspectionQueueRow } from './types';

const t = messages.iqcInspection.queue;
const rows = queueItems.map(toInspectionQueueRow);

const LOT_IDS = [
  ...new Set(rows.map((row) => row.lotId).filter((lotId): lotId is number => lotId !== null)),
];

const LOT_LABELS = new Map<number, string>(
  LOT_IDS.map((lotId, index) => [lotId, `SAMPLE-LOT|${'ABCDEFGH'[index] ?? 'Z'}|CCC`]),
);

const LOT_NO = (lotId: number) => LOT_LABELS.get(lotId) ?? 'SAMPLE-LOT|Z|CCC';

const ITEM_NAME = '합성 품목 가';
const ITEM_CODE = 'SAMPLE-ITEM-AA';

const itemNames: ItemNameLookup = {
  labelOf: () => `${ITEM_CODE} · ${ITEM_NAME}`,
  partsOf: () => ({ code: ITEM_CODE, name: ITEM_NAME }),
};

const unresolvedItems: ItemNameLookup = {
  labelOf: () => messages.common.reference.failed,
  partsOf: () => null,
};

const lotNumbers: NameLookup = {
  labelOf: (id) => (id === null || id === undefined ? '—' : LOT_NO(id)),
};

const suppliers: NameLookup = {
  labelOf: (id) => (id === null || id === undefined ? '—' : '(주)합성공급'),
};

const renderTable = (overrides: Partial<Parameters<typeof QueueTable>[0]> = {}) => {
  const onSelect = vi.fn();

  renderWithProviders(
    <QueueTable
      rows={rows}
      itemNames={itemNames}
      lotNumbers={lotNumbers}
      suppliers={suppliers}
      selectedId={null}
      onSelect={onSelect}
      empty={<p>{t.empty}</p>}
      {...overrides}
    />,
  );

  return onSelect;
};

const openButton = (inspectionRequestNo: string) =>
  screen.getByRole('button', {
    name: t.openRow(`${ITEM_NAME} ${ITEM_CODE}`, inspectionRequestNo),
  });

describe('QueueTable', () => {
  it('#351 의뢰 일시는 처음부터 오름차순 — 누를 때마다 내림 ↔ 오름만 오간다(「정렬 없음」을 거치지 않는다)', async () => {
    const user = userEvent.setup();
    renderTable({
      rows: [
        {
          ...rows[0]!,
          inspectionRequestId: 901,
          inspectionRequestNo: 'TST-REQ-B',
          requestedAt: '2099-01-02T00:00:00Z',
        },
        {
          ...rows[0]!,
          inspectionRequestId: 902,
          inspectionRequestNo: 'TST-REQ-A',
          requestedAt: '2099-01-01T00:00:00Z',
        },
      ],
    });
    const header = screen.getByRole('columnheader', { name: new RegExp(t.columns.requestedAt) });
    const order = () =>
      screen
        .getAllByRole('button', { name: /TST-REQ-[AB]/ })
        .map((button) => /TST-REQ-[AB]/.exec(button.getAttribute('aria-label') ?? '')?.[0]);

    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(order()).toEqual(['TST-REQ-A', 'TST-REQ-B']);
    await user.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(order()).toEqual(['TST-REQ-B', 'TST-REQ-A']);
    await user.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(order()).toEqual(['TST-REQ-A', 'TST-REQ-B']);
  });

  it('의뢰마다 한 줄을 그린다', () => {
    renderTable();

    expect(screen.getAllByRole('row')).toHaveLength(rows.length + 1);
  });

  it('줄마다 품목코드와 품목명을 보인다', () => {
    renderTable();

    const table = screen.getByRole('table');

    expect(within(table).getAllByText(ITEM_NAME).length).toBe(rows.length);
    expect(within(table).getAllByText(ITEM_CODE).length).toBe(rows.length);
  });

  it('의뢰번호를 열로 보이지 않는다', () => {
    renderTable();

    const table = screen.getByRole('table');

    expect(within(table).queryByText('IR-2026-0001')).not.toBeInTheDocument();
    expect(within(table).queryByText(t.columns.inspectionRequestNo)).not.toBeInTheDocument();
  });

  it('품목코드 · 품목명 · 공급사는 한 줄 말줄임 상자에 든다(사용자 지시 2026-11-30)', () => {
    renderTable();

    const table = screen.getByRole('table');

    for (const text of [ITEM_CODE, ITEM_NAME]) {
      const cell = within(table).getAllByText(text)[0];
      expect(cell).toHaveAttribute('data-cut-text');
      expect(cell?.closest('.iqc-queue-one-line')).not.toBeNull();
    }
  });

  it('줄을 여는 단추의 접근 이름이 보이는 품목과 의뢰번호를 함께 담는다', () => {
    renderTable();

    const button = openButton('IR-2026-0002');

    expect(button).toHaveAccessibleName(
      expect.stringContaining('IR-2026-0002') as unknown as string,
    );
    expect(button).toHaveAccessibleName(expect.stringContaining(ITEM_NAME) as unknown as string);
  });

  it('품목을 못 풀면 그 자리에 사유를 낸다', () => {
    renderTable({ itemNames: unresolvedItems });

    const table = screen.getByRole('table');

    expect(within(table).getAllByText(messages.common.reference.failed).length).toBe(rows.length);
  });

  it('품목 칸을 누르면 그 의뢰를 고른다 — 첫 칸이 곧 「이 줄을 연다」다', async () => {
    const onSelect = renderTable();

    await userEvent.click(openButton('IR-2026-0002'));

    expect(onSelect).toHaveBeenCalledWith(1002);
  });

  it('줄의 다른 칸을 눌러도 그 의뢰를 고른다', async () => {
    const onSelect = renderTable();
    const row = openButton('IR-2026-0002').closest('tr') as HTMLElement;

    await userEvent.click(within(row).getAllByRole('cell')[1] as HTMLElement);

    expect(onSelect).toHaveBeenCalledWith(1002);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('고른 줄만 현재로 표시한다', () => {
    renderTable({ selectedId: 1002 });

    expect(openButton('IR-2026-0002')).toHaveAttribute('aria-current', 'true');
    expect(openButton('IR-2026-0001')).not.toHaveAttribute('aria-current');
  });

  it('자재 LOT 이 없으면 빈 칸이 아니라 없음 표시를 낸다 — 못 불러온 것과 구분한다', () => {
    renderTable();

    const row = openButton('IR-2026-0003').closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getAllByText(t.emptyValue)).toHaveLength(2);
  });

  it('대기와 진행을 서로 다른 문구로 가른다', () => {
    renderTable();

    const waiting = openButton('IR-2026-0001').closest('tr');
    const inProgress = openButton('IR-2026-0002').closest('tr');

    expect(
      within(waiting as HTMLElement).getByText(OQC_STATUS_WORDS.REQUESTED),
    ).toBeInTheDocument();
    expect(
      within(inProgress as HTMLElement).getByText(OQC_STATUS_WORDS.IN_PROGRESS),
    ).toBeInTheDocument();
  });

  it('의뢰 일시를 공장 시각(UTC+7)의 「YY.MM.DD HH:mm」으로 낸다 — 실행 환경 시간대와 무관하다', () => {
    renderTable();

    expect(screen.getByText('26.08.18 07:15')).toBeInTheDocument();
  });

  it('상태가 첫 칸, 의뢰 일시가 둘째 칸이다(사용자 지시 2026-11-30)', () => {
    renderTable();

    const heads = screen.getAllByRole('columnheader').map(headerText);
    expect(heads[0]).toBe(t.columns.statusCode);
    expect(heads[1]).toBe(t.columns.requestedAt);
  });

  it('결과가 없으면 받은 빈 상태를 그 자리에 그린다', () => {
    renderTable({ rows: [] });

    expect(screen.getByText(t.empty)).toBeInTheDocument();
  });
});

describe('QueueTable — 자재 LOT 표기', () => {
  it('LOT 번호를 보이고 내부 번호는 어디에도 없다', () => {
    renderTable();

    const table = screen.getByRole('table');

    expect(LOT_IDS.length).toBeGreaterThan(0);

    for (const lotId of LOT_IDS) {
      const cells = within(table).getAllByTitle(LOT_NO(lotId));
      expect(cells.length).toBeGreaterThan(0);
      expect(cells[0]).toHaveTextContent(LOT_NO(lotId));
      expect(table.textContent ?? '').not.toContain(String(lotId));
    }
  });

  it('LOT 이 없는 줄은 풀이가 정한 빈 값 표기를 낸다', () => {
    renderTable({ rows: rows.map((row) => ({ ...row, lotId: null })) });

    const table = screen.getByRole('table');

    expect(within(table).getAllByText('—').length).toBe(rows.length * 2);
  });

  it('공급사 열이 자재 LOT 의 공급사 이름을 보인다(#197)', () => {
    renderTable();

    expect(screen.getByRole('columnheader', { name: t.columns.supplier })).toBeInTheDocument();
    expect(screen.getAllByText('(주)합성공급').length).toBeGreaterThan(0);
  });

  it('건별 생략 요청 칸이 없다(omf-all-around#353)', () => {
    renderTable();

    expect(screen.queryByRole('columnheader', { name: '생략' })).toBeNull();
  });
});
