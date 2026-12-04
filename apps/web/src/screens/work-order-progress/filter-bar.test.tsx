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
  /*
   * ⭐ 고르는 즉시 조회가 나가면 세 칸을 채우는 동안 세 번 조회된다 — 「조회」를 눌러야 걸린다.
   */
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

  it('걸린 조건이 처음 값과 다르면 고치지 않아도 「초기화」가 보인다', () => {
    renderBar({ appliedFilters: { ...APPLIED, productionLineId: '7' } });

    expect(screen.getByRole('button', { name: t.reset })).toBeVisible();
  });

  describe('조건 더보기', () => {
    it('공정은 「조건 더보기」 안에 접혀 있다', async () => {
      const { user } = renderBar();
      const more = screen.getByRole('button', { name: messages.common.filterMore.open });

      expect(more).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByLabelText(t.process)).not.toBeVisible();
      expect(screen.getByLabelText(t.productionLine)).toBeVisible();

      await user.click(more);

      expect(screen.getByLabelText(t.process)).toBeVisible();
      expect(
        screen.getByRole('button', { name: messages.common.filterMore.close }),
      ).toHaveAttribute('aria-expanded', 'true');
    });

    /* 품목코드 검색 · 교대(omf-mes-server#1232, 사용자 지시 2026-12-03). */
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

    it('접혀 있는 교대 조건은 칩으로 보인다', () => {
      renderBar({
        appliedFilters: { ...APPLIED, shiftId: '42' },
        shiftLookup: lookup({ labelOf: () => '야간' }),
      });

      expect(screen.getByText(t.chipShift('야간'))).toBeVisible();
    });

    /* 취소 W/O 는 기본으로 빼고, 「조건 더보기」 안의 체크박스로 넣는다(사용자 지시 2026-12-03). */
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

    /* 품목코드에 맞는 품목의 BOM 하위 품목 W/O 도 넣는다(omf-mes-server#1252, 사용자 지시 2026-12-04). */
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
      /* 보이는 칸(라인 · W/O 번호)도, 표 위 칩이 맡는 상태도 여기서 칩으로 겹쳐 적지 않는다. */
      expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);

      await user.click(
        screen.getByRole('button', {
          name: messages.common.filterMore.remove(t.chipProcess('합성 공정')),
        }),
      );

      expect(onSearch).toHaveBeenCalledWith({ ...applied, processId: '' });
    });

    it('펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
      const { user } = renderBar({
        appliedFilters: { ...APPLIED, processId: '41' },
        processLookup: lookup({ labelOf: () => '합성 공정' }),
      });

      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

      expect(screen.queryByText(t.chipProcess('합성 공정'))).not.toBeInTheDocument();
    });
  });

  /*
   * ⛔ 되돌리지 않으면 뒤로 갔는데 입력칸만 옛 값으로 남는다 — 화면이 보여 주는 조건과
   * 실제로 걸린 조건이 갈린다.
   */
  it('⛔ 걸린 조건이 밖에서 바뀌면 입력칸도 그 값이 된다', () => {
    const { apply } = renderBar();

    apply({ appliedFilters: { ...APPLIED, keyword: 'SYN-WO-0007' } });

    expect(screen.getByLabelText(t.keyword)).toHaveValue('SYN-WO-0007');
  });

  describe('기간', () => {
    /* L-3 — 무제한 조회를 허용하면 실적이 쌓인 뒤 목록이 멎는다. */
    it.each([
      ['시작일이 비면', { from: '' }],
      ['종료일이 비면', { to: '' }],
    ])('⛔ %s 조회를 막고 무엇을 채우면 되는지 적는다', (_name, overrides) => {
      renderBar({ appliedFilters: { ...APPLIED, ...overrides } });

      expect(searchButton()).toBeDisabled();
      expect(screen.getByText(t.periodRequired)).toBeInTheDocument();
    });

    it('⛔ 시작일이 종료일보다 뒤면 막고 어떻게 풀지 적는다', () => {
      renderBar({ appliedFilters: { ...APPLIED, from: '2026-07-31', to: '2026-07-01' } });

      expect(searchButton()).toBeDisabled();
      expect(screen.getByText(t.periodReversed)).toBeInTheDocument();
    });

    it('막힌 채로 Enter 를 눌러도 조회가 나가지 않는다', async () => {
      const { onSearch, user } = renderBar({ appliedFilters: { ...APPLIED, from: '' } });

      await user.type(screen.getByLabelText(t.keyword), '{Enter}');

      expect(onSearch).not.toHaveBeenCalled();
    });

    /*
     * ⛔ **버튼을 끄는 것만으로는 모자란다.** 위의 Enter 가 막히는 것은 「기본 제출 버튼이
     * 꺼져 있으면 암묵 제출이 일어나지 않는다」는 브라우저 규칙 덕이고, form 은 그 규칙을
     * 거치지 않고도 제출될 수 있다. 막는 판단은 **제출 처리기 안에도** 있어야 한다.
     */
    it('⛔ 막힌 채로 form 이 제출돼도 조회가 나가지 않는다', () => {
      const { onSearch } = renderBar({ appliedFilters: { ...APPLIED, from: '' } });

      fireEvent.submit(screen.getByRole('form', { name: t.legend }));

      expect(onSearch).not.toHaveBeenCalled();
    });

    /* ⛔ 넓게 봐야 하는 일이 실제로 있다 — 막지 않는다. 조회 묶음에 안내문도 적지 않는다(사용자 지시 2026-11-29). */
    it('⛔ 기간이 3개월을 넘어도 막지 않고 안내문도 적지 않는다', () => {
      const { container } = renderBar({
        appliedFilters: { ...APPLIED, from: '2026-01-01', to: '2026-07-31' },
      });

      expect(searchButton()).toBeEnabled();
      expect(screen.queryByText(t.periodWide)).not.toBeInTheDocument();
      expect(container.querySelector('.field-note')).toBeNull();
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

    it('⛔ 선택지 조회가 실패하면 끈다 — 칸 아래 안내문은 없다', () => {
      const { container } = renderBar({ lineLookup: lookup({ options: [], isError: true }) });

      expect(screen.getByLabelText(t.productionLine)).toBeDisabled();
      expect(container.querySelector('.field-note')).toBeNull();
    });

    /* ⛔ 잠깐 뒤면 채워지므로 받는 중에는 열어 둔다. */
    it('⛔ 받는 중에는 끄지 않는다', () => {
      renderBar({ lineLookup: lookup({ options: [], isPending: true }) });

      expect(screen.getByLabelText(t.productionLine)).toBeEnabled();
    });

    /* 선택지가 잘려도 칸은 그대로 쓴다 — 칸 아래 안내문은 두지 않는다(사용자 지시 2026-11-29). */
    it('선택지가 잘려도 칸을 켜 두고 안내문을 적지 않는다', async () => {
      const { container, user } = renderBar({ processLookup: lookup({ isTruncated: true }) });

      await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

      expect(screen.getByRole('combobox', { name: t.process })).toBeEnabled();
      expect(container.querySelector('.field-note')).toBeNull();
    });
  });

  /* P/O 번호는 상세 창에서 본다 — 조건 줄에는 두지 않는다(사용자 지시 2026-11-28). */
  it('⛔ P/O 칸을 두지 않는다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.queryByLabelText('P/O')).not.toBeInTheDocument();
  });

  describe('라인', () => {
    /* 선택지가 몇 개든 검색창을 둔다 — 공장마다 라인 수가 달라도 쓰는 법이 같다. */
    it('선택지가 하나뿐이어도 펼치면 검색창이 있다', async () => {
      const { user } = renderBar();

      await user.click(screen.getByRole('combobox', { name: t.productionLine }));

      expect(
        await screen.findByRole('searchbox', { name: messages.common.selectSearch }),
      ).toBeVisible();
    });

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
    it('무엇을 넣는 칸인지 흐린 글로 알린다', () => {
      renderBar();

      expect(screen.getByLabelText(t.keyword)).toHaveAttribute('placeholder', t.keywordPlaceholder);
    });

    /* 칸이 따로 조회를 내지 않는다 — Enter 는 [조회]와 같은 길로 한 번만 나간다. */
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

  /* C-17 — 상태는 표 위 조건 칩이 맡는다. 조회 조건 줄에 같은 칸을 두면 두 곳이 서로 다른 값을 가리킬 수 있다. */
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
