import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { TraceFilterBar, type TraceFilterBarProps } from './filter-bar';
import { defaultPeriod } from './period';

const t = messages.traceTree;

const setup = (props: Partial<TraceFilterBarProps> = {}) => {
  const onScan = vi.fn();
  const onSearch = vi.fn();
  const onReset = vi.fn();
  renderWithProviders(
    <TraceFilterBar
      direction="FORWARD"
      scanning={false}
      onScan={onScan}
      condition={null}
      defaultPeriod={defaultPeriod('2026-11-24')}
      partnerRole="SUPPLIER"
      onSearch={onSearch}
      canReset={false}
      onReset={onReset}
      {...props}
    />,
  );
  return { onScan, onSearch, onReset };
};

describe('조건 줄(FR-004·FR-013·FR-024)', () => {
  it('Q3 번호 칸 Enter 로 번호를 한 번 푼다(앞뒤 공백 뺌)', async () => {
    const { onScan } = setup();
    await userEvent.type(screen.getByLabelText(t.material.scanLabel), '  A-0001  {Enter}');
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith('A-0001');
  });

  it('번호 칸이 비면 풀지 않는다', async () => {
    const { onScan } = setup();
    await userEvent.type(screen.getByLabelText(t.material.scanLabel), '   {Enter}');
    expect(onScan).not.toHaveBeenCalled();
  });

  it('제품 기준은 제품 LOT · 출하번호 · 시리얼 번호 칸과 고객 + 출하일이다', () => {
    setup({ direction: 'BACKWARD' });
    expect(screen.getByLabelText(t.product.scanLabel)).toHaveAttribute(
      'placeholder',
      t.product.scanPlaceholder,
    );
    expect(screen.getByText(t.product.period)).toBeInTheDocument();
  });

  /* 상대는 팝업 없이 칸에서 바로 찾는다(사용자 지시 2026-11-30) — 창을 여는 칸이 아니라 펼치는 선택 칸이다. */
  it('상대 칸은 검색창이 든 선택 칸이다 — 창을 열지 않는다', async () => {
    setup();
    const partner = screen.getByRole('combobox', { name: new RegExp(t.material.partner) });
    expect(partner).toHaveAttribute('aria-haspopup', 'listbox');
    await userEvent.click(partner);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    /* 자재 LOT 칸도 검색 칸이라 선택 칸 안 검색 칸을 이름으로 고른다. 펼침은 한 박자 늦게 그려져 기다린다. */
    expect(await screen.findByRole('searchbox', { name: '검색' })).toBeInTheDocument();
  });

  it('US3-5 기간 처음 값은 최근 30일이고, 상대 없이 [조회]는 막고 알린다', async () => {
    const { onSearch } = setup();
    expect(screen.getByLabelText(new RegExp(t.material.period))).toHaveTextContent(
      /2026-10-26.*2026-11-24/,
    );
    await userEvent.click(screen.getByRole('button', { name: messages.common.search }));
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(t.material.partnerRequired);
  });

  it('US3-5 걸린 조건(상대 + 기간)으로 [조회]하면 그 조건으로 찾는다', async () => {
    const { onSearch } = setup({
      condition: { partnerId: 7, from: '2026-11-01', to: '2026-11-20' },
    });
    await userEvent.click(screen.getByRole('button', { name: messages.common.search }));
    expect(onSearch).toHaveBeenCalledWith({ partnerId: 7, from: '2026-11-01', to: '2026-11-20' });
  });

  it('366일을 넘는 기간은 찾지 않고 사유를 보인다', async () => {
    const { onSearch } = setup({
      condition: { partnerId: 7, from: '2025-01-01', to: '2026-11-20' },
    });
    await userEvent.click(screen.getByRole('button', { name: messages.common.search }));
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(t.period.tooLong);
  });

  it('Q8 [초기화]는 처음 조건에서는 없고, 칸을 바꾸면 나타나 칸을 비우고 목록을 되돌린다', async () => {
    const { onReset } = setup();
    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();
    const scan = screen.getByLabelText(t.material.scanLabel);
    await userEvent.type(scan, 'A-0001');
    await userEvent.click(screen.getByRole('button', { name: messages.common.reset }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(scan).toHaveValue('');
    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();
  });

  it('Q8 목록이 최근 목록이 아니면(canReset) 칸이 처음 값이어도 [초기화]가 보인다', () => {
    setup({ canReset: true });
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });
});
