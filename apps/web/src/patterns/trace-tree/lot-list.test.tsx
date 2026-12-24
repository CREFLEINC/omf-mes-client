import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it, vi } from 'vitest';
import { TraceLotList, type TraceLotListProps } from './lot-list';
import type { ListEntry } from './lot-list-state';
import type { TraceLotRow } from './types';

vi.mock('../item-text');

const t = messages.traceTree;
const thisYear = new Date().getFullYear();

const row = (lotId: number, overrides: Partial<TraceLotRow> = {}): TraceLotRow => ({
  lot: {
    lotId,
    lotNo: `ITEM-A|100|261120|SUP-S|${String(lotId).padStart(4, '0')}`,
    lotTypeCode: 'MATERIAL',
    statusCode: 'NORMAL',
    lifecycleStatusCode: 'ACTIVE',
  },
  item: { itemId: 1, code: 'ITEM-A', name: '품목 A' },
  qty: 100,
  uomCode: 'EA',
  partner: { partnerId: 7, code: 'SUP-S', name: '공급사 S' },
  inboundLotNo: 'IL-0001',
  sortDate: `${String(thisYear)}-11-20T02:12:00Z`,
  sortDateKind: 'CONSUMED',
  ...overrides,
});

const entry = (r: TraceLotRow, source: ListEntry['source'] = null): ListEntry => ({
  row: r,
  source,
  serialNo: null,
});

const setup = (props: Partial<TraceLotListProps> = {}) => {
  const onSelect = vi.fn();
  render(
    <TraceLotList
      direction="FORWARD"
      mode="RECENT"
      entries={[entry(row(1)), entry(row(2))]}
      selectedLotId={null}
      onSelect={onSelect}
      status="ready"
      statusName={(code) => (code === 'NORMAL' ? '정상' : code)}
      collapse={{
        collapsed: false,
        onToggle: vi.fn(),
        collapseLabel: '목록 접기',
        expandLabel: '목록 펼치기',
      }}
      {...props}
    />,
  );
  return { onSelect };
};

describe('LOT 목록(FR-025)', () => {
  it('줄 전체를 눌러 고른다(C-1)', async () => {
    const { onSelect } = setup();
    const pick = screen.getByRole('button', { name: t.list.openRow(row(2).lot.lotNo) });
    await userEvent.click(pick.closest('tr') as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ row: row(2) }));
  });

  it('Q7 조건 목록 — 입하일 칸, 「150개 중 100개」, [더 보기]가 다음 쪽을 부른다', async () => {
    const onMore = vi.fn();
    setup({
      mode: 'CONDITION',
      entries: Array.from({ length: 100 }, (_, index) =>
        entry(row(index + 1, { sortDateKind: 'INBOUND' })),
      ),
      condition: {
        partnerLabel: '공급사 S (SUP-S)',
        from: '2026-10-25',
        to: '2026-11-24',
        total: 150,
        hasMore: true,
        loadingMore: false,
        onMore,
      },
    });
    expect(screen.getByText(t.list.ofTotal(100, 150))).toBeInTheDocument();
    expect(
      screen.getByText(t.material.conditionDate, { selector: 'th *, th' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.list.more(50, 50) }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });
});
