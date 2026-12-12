import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { heldLotDetail, plainLotDetail } from './fixtures';
import { buildHoldColumns, LotHoldTable, type LotHoldTableProps } from './lot-hold-table';
import type { ReferenceSource } from './lookups';
import type { LotHoldView } from './types';

const t = messages.stockStatus;

const WIDE_TABLE_MIN_PX = 928;

const AXIS_COLUMN_PX = 200;

const toPx = (width: string | undefined): number =>
  width === undefined ? 0 : Number.parseInt(width, 10);

const totalWidthOf = (columns: Column<LotHoldView>[]): number =>
  columns.reduce((sum, column) => sum + toPx(column.width), 0);

const UOMS: ReferenceSource = {
  entries: [{ value: '9501', label: 'SAMPLE-EA', isActive: true }],
  isError: false,
  isLoading: false,
};

const TODAY = new Date(2026, 7, 8);
const HELD = heldLotDetail(TODAY);

const renderHolds = (overrides: Partial<LotHoldTableProps> = {}) =>
  render(<LotHoldTable holds={HELD.holds} uomLookup={UOMS} {...overrides} />);

const table = (): HTMLElement => screen.getByRole('table');

describe('buildHoldColumns — 열 폭', () => {
  it('모든 열이 폭을 지정한다', () => {
    expect(buildHoldColumns(UOMS).filter((column) => column.width === undefined)).toEqual([]);
  });

  it('열 폭 합이 표 하한 이상이다', () => {
    expect(totalWidthOf(buildHoldColumns(UOMS))).toBeGreaterThanOrEqual(WIDE_TABLE_MIN_PX);
  });

  it('사유 열이 축 열 폭 이상이다', () => {
    const reason = buildHoldColumns(UOMS).find((column) => column.key === 'reasonCode');

    expect(toPx(reason?.width)).toBeGreaterThanOrEqual(AXIS_COLUMN_PX);
  });
});

describe('LotHoldTable — 보류 수량', () => {
  it('보류 수량이 없으면 「전량 보류」로 적는다', () => {
    renderHolds();

    expect(within(table()).getByText(t.detail.holds.wholeLot)).toBeInTheDocument();
    expect(within(table()).getByText('40')).toBeInTheDocument();
  });

  it('전량 보류에는 단위를 지어내지 않는다', () => {
    renderHolds();

    expect(within(table()).getByText('SAMPLE-EA')).toBeInTheDocument();
    expect(within(table()).getAllByText(t.values.empty).length).toBeGreaterThan(0);
  });

  it('보류 수량이 0이면 0으로 적고 전량 보류로 적지 않는다', () => {
    const [first] = HELD.holds;

    if (first === undefined) throw new Error('픽스처에 보류가 없습니다.');

    renderHolds({ holds: [{ ...first, holdQty: 0, uomId: 9501 }] });

    expect(within(table()).getByText('0')).toBeInTheDocument();
    expect(within(table()).queryByText(t.detail.holds.wholeLot)).not.toBeInTheDocument();
  });
});

describe('LotHoldTable — 표기', () => {
  it('사유·상태·해제 조건·비고를 그대로 낸다', () => {
    renderHolds();

    expect(within(table()).getByText('SAMPLE_HOLD_R_A')).toBeInTheDocument();
    expect(within(table()).getByText('SAMPLE_HOLD_R_B')).toBeInTheDocument();
    expect(within(table()).getByText('합성 해제 조건입니다')).toBeInTheDocument();
    expect(within(table()).getByText('합성 보류 비고입니다')).toBeInTheDocument();
  });

  it('코드가 달라도 배지 변형이 같다', () => {
    renderHolds();

    const first = screen.getByText('SAMPLE_HOLD_R_A').className;
    const second = screen.getByText('SAMPLE_HOLD_R_B').className;

    expect(first).toBe(second);
  });

  it('내부 번호가 표에 보이지 않는다', () => {
    renderHolds();

    expect(within(table()).getByText('SAMPLE_HOLD_R_A')).toBeInTheDocument();

    for (const id of ['9701', '9702', '9401', '9501']) {
      expect(table()).not.toHaveTextContent(id);
    }
  });

  it('보류가 없으면 그 사실을 낸다', () => {
    renderHolds({ holds: plainLotDetail().holds });

    expect(screen.getByText(t.detail.holds.emptyTitle)).toBeInTheDocument();
  });
});

describe('LotHoldTable — 의심자재 등록', () => {
  it('링크도 버튼도 없다', () => {
    renderHolds();

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
