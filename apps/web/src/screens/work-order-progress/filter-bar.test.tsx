import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ProgressFilterBar, type ProgressFilterBarProps } from './filter-bar';
import type { ProgressFilters } from './filters';
import type { NameLookup } from './lookups';

const t = messages.workOrderProgress.filters;

const APPLIED: ProgressFilters = {
  from: '2026-07-01',
  to: '2026-07-31',
  productionLineId: '',
  statusCode: '',
  processId: '',
  keyword: '',
  itemQ: '',
  shiftId: '',
  includeCancelled: false,
  includeBomChildren: false,
};

const lookup = (overrides: Partial<NameLookup> = {}): NameLookup => ({
  labelOf: () => '',
  options: [{ value: '7', label: 'SYN-LINE-A · 합성 라인' }],
  isPending: false,
  isError: false,
  isTruncated: false,
  ...overrides,
});

const propsOf = (overrides: Partial<ProgressFilterBarProps> = {}): ProgressFilterBarProps => ({
  appliedFilters: APPLIED,
  initialFilters: APPLIED,
  lineLookup: lookup(),
  processLookup: lookup({ options: [{ value: '41', label: '합성 공정' }] }),
  onSearch: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<ProgressFilterBarProps> = {}) => {
  const props = propsOf(overrides);
  const rendered = render(<ProgressFilterBar {...props} />);

  return {
    ...props,
    ...rendered,
    user: userEvent.setup(),
    apply: (next: Partial<ProgressFilterBarProps>): void => {
      rendered.rerender(<ProgressFilterBar {...propsOf(next)} />);
    },
  };
};

const searchButton = (): HTMLElement => screen.getByRole('button', { name: t.search });

describe('ProgressFilterBar', () => {
  it('고쳐도 「조회」를 누르기 전에는 나가지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.keyword), 'SYN-WO');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('「조회」를 누르면 고친 값을 그대로 넘긴다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.keyword), 'SYN-WO');
    await user.click(searchButton());

    expect(onSearch).toHaveBeenCalledWith({ ...APPLIED, keyword: 'SYN-WO' });
  });

  it('「초기화」는 처음 값과 다를 때만 보이고, 누르면 알린다', async () => {
    const { onReset, user } = renderBar();

    expect(screen.queryByRole('button', { name: t.reset })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(t.keyword), 'S');
    await user.click(screen.getByRole('button', { name: t.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  describe('조건 더보기', () => {
    it('품목코드는 보이는 줄에서 검색하고, 교대는 「조건 더보기」에서 고르며 접혀 있으면 칩이 된다', async () => {
      const { onSearch, user } = renderBar({
        shiftLookup: lookup({ options: [{ value: '42', label: '야간' }] }),
      });

      expect(screen.getByLabelText(t.itemQ)).toBeVisible();
      expect(screen.getByLabelText(t.shift)).not.toBeVisible();
      await user.type(screen.getByLabelText(t.itemQ), 'SYN-IT');
      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
      await user.click(screen.getByLabelText(t.shift));
      await user.click(await screen.findByRole('option', { name: '야간' }));
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith(
        expect.objectContaining({ itemQ: 'SYN-IT', shiftId: '42' }),
      );
    });

    it('「취소 포함」은 「조건 더보기」 안에 있고, 켜고 [조회]하면 넘긴다', async () => {
      const { onSearch, user } = renderBar();
      const check = screen.getByRole('checkbox', { name: t.includeCancelled, hidden: true });

      expect(check).not.toBeVisible();
      expect(check).not.toBeChecked();
      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
      await user.click(check);
      expect(onSearch).not.toHaveBeenCalled();
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ includeCancelled: true }));
    });

    it('접혀 있을 때 켜진 「취소 포함」은 칩이 되고 ×가 끈다', async () => {
      const applied = { ...APPLIED, includeCancelled: true };
      const { onSearch, user } = renderBar({ appliedFilters: applied });

      await user.click(
        screen.getByRole('button', { name: messages.common.filterMore.remove(t.includeCancelled) }),
      );

      expect(onSearch).toHaveBeenCalledWith({ ...applied, includeCancelled: false });
    });

    it('「BOM 하위 품목 포함」은 품목코드가 있어야 켤 수 있고, 켜고 [조회]하면 넘긴다', async () => {
      const { onSearch, user } = renderBar();
      const check = screen.getByRole('checkbox', { name: t.includeBomChildren, hidden: true });

      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
      expect(check).toBeDisabled();
      await user.type(screen.getByLabelText(t.itemQ), 'SMHAADTA251001');
      expect(check).toBeEnabled();
      await user.click(check);
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith(
        expect.objectContaining({ itemQ: 'SMHAADTA251001', includeBomChildren: true }),
      );
    });

    it('켠 뒤 품목코드를 비우면 「BOM 하위 품목 포함」을 싣지 않는다', async () => {
      const applied = { ...APPLIED, itemQ: 'SMHAADTA251001', includeBomChildren: true };
      const { onSearch, user } = renderBar({ appliedFilters: applied });

      await user.clear(screen.getByLabelText(t.itemQ));
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith(
        expect.objectContaining({ itemQ: '', includeBomChildren: false }),
      );
    });

    it('접혀 있을 때 켜진 「BOM 하위 품목 포함」은 칩이 되고 ×가 끈다', async () => {
      const applied = { ...APPLIED, itemQ: 'SMHAADTA251001', includeBomChildren: true };
      const { onSearch, user } = renderBar({ appliedFilters: applied });

      await user.click(
        screen.getByRole('button', {
          name: messages.common.filterMore.remove(t.includeBomChildren),
        }),
      );

      expect(onSearch).toHaveBeenCalledWith({ ...applied, includeBomChildren: false });
    });

    it('접힌 칸(공정)에 걸린 조건만 칩이 되고 ×가 그 조건만 풀어 조회한다', async () => {
      const applied = {
        ...APPLIED,
        productionLineId: '7',
        statusCode: 'SYN_RUN',
        processId: '41',
        keyword: 'SYN-WO',
      };
      const { onSearch, user } = renderBar({
        appliedFilters: applied,
        processLookup: lookup({ labelOf: () => '합성 공정' }),
      });

      expect(screen.getByText(t.chipProcess('합성 공정'))).toBeVisible();
      expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);

      await user.click(
        screen.getByRole('button', {
          name: messages.common.filterMore.remove(t.chipProcess('합성 공정')),
        }),
      );

      expect(onSearch).toHaveBeenCalledWith({ ...applied, processId: '' });
    });
  });

  describe('기간', () => {
    it('막힌 채로 Enter 를 눌러도 조회가 나가지 않는다', async () => {
      const { onSearch, user } = renderBar({ appliedFilters: { ...APPLIED, from: '' } });

      await user.type(screen.getByLabelText(t.keyword), '{Enter}');

      expect(onSearch).not.toHaveBeenCalled();
    });

    it('⛔ 막힌 채로 form 이 제출돼도 조회가 나가지 않는다', () => {
      const { onSearch } = renderBar({ appliedFilters: { ...APPLIED, from: '' } });

      fireEvent.submit(screen.getByRole('form', { name: t.legend }));

      expect(onSearch).not.toHaveBeenCalled();
    });
  });

  describe('선택지', () => {
    it('고른 값을 조회 조건으로 넘긴다', async () => {
      const { onSearch, user } = renderBar();

      await user.click(screen.getByRole('combobox', { name: t.productionLine }));
      await user.click(await screen.findByRole('option', { name: 'SYN-LINE-A · 합성 라인' }));
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith({ ...APPLIED, productionLineId: '7' });
    });

    it('공정을 고르면 조회 조건으로 넘긴다', async () => {
      const { onSearch, user } = renderBar();

      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
      await user.click(screen.getByRole('combobox', { name: t.process }));
      await user.click(await screen.findByRole('option', { name: '합성 공정' }));
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith({ ...APPLIED, processId: '41' });
    });
  });

  describe('라인', () => {
    it('검색어로 선택지를 좁혀 고른다', async () => {
      const { onSearch, user } = renderBar({
        lineLookup: lookup({
          options: [
            { value: '7', label: 'SYN-LINE-A · 합성 라인' },
            { value: '8', label: 'SYN-LINE-B · 둘째 라인' },
          ],
        }),
      });

      await user.click(screen.getByRole('combobox', { name: t.productionLine }));
      await user.type(
        await screen.findByRole('searchbox', { name: messages.common.selectSearch }),
        '둘째',
      );

      await user.click(await screen.findByRole('option', { name: /둘째 라인$/ }));
      expect(screen.queryByRole('option', { name: /합성 라인$/ })).toBeNull();
      await user.click(searchButton());

      expect(onSearch).toHaveBeenCalledWith({ ...APPLIED, productionLineId: '8' });
    });
  });

  describe('W/O 번호', () => {
    it('Enter 로 조회한다 — 한 번만', async () => {
      const { onSearch, user } = renderBar();

      await user.type(screen.getByLabelText(t.keyword), 'SYN-WO{Enter}');

      expect(onSearch).toHaveBeenCalledTimes(1);
      expect(onSearch).toHaveBeenCalledWith({ ...APPLIED, keyword: 'SYN-WO' });
    });

    it('지우기 단추로 칸을 비운다 — 조회는 [조회]를 눌러야 나간다', async () => {
      const { onSearch, user } = renderBar({
        appliedFilters: { ...APPLIED, keyword: 'SYN-WO' },
      });

      await user.click(screen.getByRole('button', { name: messages.common.clear }));

      expect(screen.getByLabelText(t.keyword)).toHaveValue('');
      expect(onSearch).not.toHaveBeenCalled();
    });
  });

  it('⛔ 상태 칸을 두지 않는다 — [조회]는 걸려 있는 상태를 그대로 싣는다', async () => {
    const applied = { ...APPLIED, statusCode: 'SYN_RUN' };
    const { onSearch, user } = renderBar({ appliedFilters: applied });

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(
      screen.queryByLabelText(messages.workOrderProgress.summary.statusLabel),
    ).not.toBeInTheDocument();

    await user.click(searchButton());
    expect(onSearch).toHaveBeenCalledWith(applied);
  });
});
