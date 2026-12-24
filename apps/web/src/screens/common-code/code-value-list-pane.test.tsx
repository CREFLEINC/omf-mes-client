import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CodeValueListPane } from './code-value-list-pane';
import type { CodeValue } from './code-value-types';
import { codeValueFixtures } from './fixtures';
import { toPageView } from './pagination';

const renderPane = (overrides: Partial<Parameters<typeof CodeValueListPane>[0]> = {}) => {
  const onIncludeInactiveChange = vi.fn<(includeInactive: boolean) => void>();
  const onChangePage = vi.fn<(page: number) => void>();
  const onSelect = vi.fn<(codeValueId: number) => void>();
  const onEdit = vi.fn<(codeValueId: number) => void>();
  const onDeactivate = vi.fn<(codeValueId: number) => void>();

  render(
    <CodeValueListPane
      codeValues={codeValueFixtures}
      isLoading={false}
      isGroupSelected
      includeInactive
      onIncludeInactiveChange={onIncludeInactiveChange}
      pageView={toPageView({ page: 1, size: 50, total: 3 }, 3)}
      pageMeta={{ page: 1, size: 50, total: 3 }}
      onChangePage={onChangePage}
      selectedCodeValueId={null}
      onSelect={onSelect}
      onEdit={onEdit}
      onDeactivate={onDeactivate}
      addAction={<button type="button">코드값 추가</button>}
      loadError={null}
      {...overrides}
    />,
  );

  return {
    onIncludeInactiveChange,
    onChangePage,
    onSelect,
    onEdit,
    onDeactivate,
    user: userEvent.setup(),
  };
};

describe('CodeValueListPane — 목록 표시', () => {
  it('코드·코드명·정렬 순서·유효기간·관리 다섯 열을 낸다', () => {
    renderPane();

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toEqual(['코드', '코드명', '정렬 순서', '유효기간', '관리']);
  });

  it('코드를 누르면 그 코드값 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-CV-03' }));

    expect(onSelect).toHaveBeenCalledWith(2003);
  });

  it('줄의 다른 칸을 눌러도 그 코드값 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText('2026-07-01 ~ 2026-12-31'));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(2001);
  });

  it('줄의 [수정] · [사용 중지]는 그 코드값 번호를 알리고 줄 고르기는 따로 부르지 않는다', async () => {
    const { onSelect, onEdit, onDeactivate, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-CV-02 수정' }));
    await user.click(screen.getByRole('button', { name: 'SYN-CV-01 사용 중지' }));

    expect(onEdit).toHaveBeenCalledWith(2002);
    expect(onDeactivate).toHaveBeenCalledWith(2001);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('CodeValueListPane — 안내', () => {
  it('정렬 순서가 겹치면 경고 안내가 뜨고 선택은 막지 않는다', async () => {
    const duplicated: CodeValue[] = [
      { ...codeValueFixtures[0]!, displayOrder: 10 },
      { ...codeValueFixtures[1]!, displayOrder: 10 },
    ];
    const { onSelect, user } = renderPane({ codeValues: duplicated });

    expect(
      screen.getByText('정렬 순서가 같은 코드값이 있습니다. 순서가 같으면 코드 순으로 표시됩니다.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'SYN-CV-01' }));
    expect(onSelect).toHaveBeenCalledWith(2001);
  });
});

describe('CodeValueListPane — 조건과 쪽', () => {
  it('미사용 포함은 켜는 즉시 알린다', async () => {
    const { onIncludeInactiveChange, user } = renderPane({ includeInactive: false });

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onIncludeInactiveChange).toHaveBeenCalledWith(true);
  });

  it('다음을 누르면 다음 쪽을 알린다', async () => {
    const { onChangePage, user } = renderPane({
      pageView: toPageView({ page: 1, size: 2, total: 10 }, 2),
      pageMeta: { page: 1, size: 2, total: 10 },
    });

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(onChangePage).toHaveBeenCalledWith(2);
  });
});
