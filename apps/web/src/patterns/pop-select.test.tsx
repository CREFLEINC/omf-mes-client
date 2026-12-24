import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../test/api-harness';
import { PopSelect } from './pop-select';

const OPTIONS = Array.from({ length: 7 }, (_, index) => ({
  value: `value-${String(index + 1)}`,
  label: `항목 ${String(index + 1)}`,
}));

describe('PopSelect — G-34 선택 팝업', () => {
  it('닫힌 상태에서 고른 값을 칸 하나에 보인다', () => {
    renderWithProviders(
      <PopSelect aria-label="사유" options={OPTIONS} value="value-2" onChange={vi.fn()} />,
    );

    expect(screen.getByRole('combobox', { name: '사유' })).toHaveTextContent(/^항목 2$/u);
  });

  it('hideValue 이면 값 글자를 따로 세우지 않고 버튼 문구가 값을 말한다', () => {
    renderWithProviders(
      <PopSelect
        aria-label="설비"
        options={OPTIONS}
        value="value-2"
        actionLabel="짧은 값"
        hideValue
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText('항목 2')).toBeNull();
    expect(screen.getByRole('combobox', { name: '설비' })).toHaveTextContent('짧은 값');
  });

  it('이미 받은 목록을 검색하고 고른 값을 반영한다', async () => {
    const user = userEvent.setup();

    const Harness = () => {
      const [value, setValue] = useState<string | null>(null);

      return <PopSelect aria-label="사유" options={OPTIONS} value={value} onChange={setValue} />;
    };

    renderWithProviders(<Harness />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));
    await user.type(screen.getByRole('searchbox', { name: '목록 검색' }), '항목 3');

    expect(screen.getByRole('option', { name: '항목 3' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '항목 2' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: '항목 3' }));
    expect(screen.getByText('항목 3')).toBeInTheDocument();
  });

  it('쪽으로 나누지 않고 모든 항목을 한 목록에 보인다', async () => {
    const user = userEvent.setup();

    renderWithProviders(<PopSelect aria-label="사유" options={OPTIONS} />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));

    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
    expect(screen.queryByRole('button', { name: '다음 쪽' })).toBeNull();
  });

  it('글자판은 검색 칸을 눌렀을 때만 뜨고 [글자판 닫기]로 닫힌다', async () => {
    const user = userEvent.setup();

    renderWithProviders(<PopSelect aria-label="사유" options={OPTIONS} />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));
    expect(screen.queryByRole('group', { name: '글자판' })).toBeNull();

    await user.click(screen.getByRole('searchbox', { name: '목록 검색' }));
    expect(screen.getByRole('group', { name: '글자판' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '글자판 닫기' }));
    expect(screen.queryByRole('group', { name: '글자판' })).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
  });

  it('검색 칸 아래 글자판으로 친 한글이 같은 검색어가 된다', async () => {
    const user = userEvent.setup();
    const options = [
      { value: 'a', label: '설비 고장' },
      { value: 'b', label: '금형 교체' },
      ...OPTIONS,
    ];

    renderWithProviders(<PopSelect aria-label="사유" options={options} />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));
    await user.click(screen.getByRole('searchbox', { name: '목록 검색' }));
    const keyboard = screen.getByRole('group', { name: '글자판' });
    await user.click(within(keyboard).getByRole('button', { name: '한/영' }));
    for (const key of ['ㅅ', 'ㅓ', 'ㄹ', 'ㅂ', 'ㅣ']) {
      await user.click(within(keyboard).getByRole('button', { name: key }));
    }

    expect(screen.getByRole('searchbox', { name: '목록 검색' })).toHaveValue('설비');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '설비 고장',
    ]);

    await user.click(within(keyboard).getByRole('button', { name: '한 글자 삭제' }));
    expect(screen.getByRole('searchbox', { name: '목록 검색' })).toHaveValue('설ㅂ');
    await user.click(within(keyboard).getByRole('button', { name: '전체 삭제' }));
    expect(screen.getByRole('searchbox', { name: '목록 검색' })).toHaveValue('');
  });

  it('검색 칸이 없는 짧은 목록에는 글자판도 없다', async () => {
    const user = userEvent.setup();

    renderWithProviders(<PopSelect aria-label="사유" options={OPTIONS.slice(0, 3)} />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));

    expect(screen.queryByRole('group', { name: '글자판' })).toBeNull();
  });

  it('검색어를 한 번에 지운다', async () => {
    const user = userEvent.setup();

    renderWithProviders(<PopSelect aria-label="사유" options={OPTIONS} />);
    await user.click(screen.getByRole('combobox', { name: '사유' }));
    const search = screen.getByRole('searchbox', { name: '목록 검색' });
    await user.type(search, '항목 7');
    await user.click(screen.getByRole('button', { name: '검색어 지우기' }));

    expect(search).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
  });
});

describe('PopSelect — 팝업을 닫는 길 (#1005)', () => {
  const openPopup = async (): Promise<ReturnType<typeof userEvent.setup>> => {
    const user = userEvent.setup();

    renderWithProviders(
      <PopSelect aria-label="사유" options={OPTIONS} value={null} onChange={vi.fn()} />,
    );
    await user.click(screen.getByRole('combobox', { name: '사유' }));

    expect(screen.getByRole('searchbox', { name: '목록 검색' })).toBeInTheDocument();

    return user;
  };

  it('바깥을 눌러도 닫히지 않는다', async () => {
    const user = await openPopup();

    await user.click(screen.getByRole('dialog'));

    expect(screen.getByRole('searchbox', { name: '목록 검색' })).toBeInTheDocument();
  });

  it('[취소] 단추를 누르면 닫힌다', async () => {
    const user = await openPopup();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('searchbox', { name: '목록 검색' })).not.toBeInTheDocument();
  });
});

describe('PopSelect — 스캔 목록', () => {
  const SHORT = [
    { value: '1', label: 'SH-0001' },
    { value: '2', label: 'SH-0002' },
  ];

  it('짧은 목록에서 검색 줄은 서고 쪽 이동은 서지 않는다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PopSelect aria-label="출하대상" options={SHORT} scannable />);

    await user.click(screen.getByRole('combobox', { name: '출하대상' }));

    expect(screen.getByRole('searchbox', { name: '스캔 또는 목록 검색' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '이전' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다음' })).not.toBeInTheDocument();
    expect(screen.queryByText(/총 2건/u)).not.toBeInTheDocument();
  });

  it('찍고 나서 부모가 다시 그려져도 «멎은 때»를 기준으로 고른다', async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();

    const Host = () => {
      const [tick, setTick] = useState(0);

      return (
        <>
          <button
            type="button"
            onClick={() => {
              setTick((n) => n + 1);
            }}
          >
            다시 그리기 {tick}
          </button>
          <PopSelect
            aria-label="출하대상"
            options={SHORT.map((option) => ({ ...option }))}
            scannable
            onChange={onChange}
          />
        </>
      );
    };

    try {
      renderWithProviders(<Host />);
      fireEvent.click(screen.getByRole('combobox', { name: '출하대상' }));
      fireEvent.change(screen.getByRole('searchbox', { name: '스캔 또는 목록 검색' }), {
        target: { value: 'SH-0002' },
      });

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /다시 그리기/u }));
      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(onChange).toHaveBeenCalledWith('2');
    } finally {
      vi.useRealTimers();
    }
  });
});
