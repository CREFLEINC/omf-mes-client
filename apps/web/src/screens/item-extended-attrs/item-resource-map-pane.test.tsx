import type { ItemResourceMap } from '@omf-mes/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { itemResourceMapFixtures } from './fixtures';
import { ItemResourceMapPane } from './item-resource-map-pane';

const renderPane = (overrides: Partial<Parameters<typeof ItemResourceMapPane>[0]> = {}) => {
  const handlers = {
    onChangePlant: vi.fn<(plantId: string) => void>(),
    onAdd: vi.fn<() => void>(),
    onEdit: vi.fn<(row: ItemResourceMap) => void>(),
    onSetDefault: vi.fn<(row: ItemResourceMap) => void>(),
    onToggleActive: vi.fn<(row: ItemResourceMap) => void>(),
  };

  render(
    <ItemResourceMapPane
      rows={itemResourceMapFixtures}
      isLoading={false}
      plantOptions={[{ value: '9001', label: 'SYN-PLANT-01 · 합성 공장' }]}
      plantId="9001"
      optionsNotice={null}
      loadError={null}
      banner={null}
      rowActionsLocked={false}
      {...handlers}
      {...overrides}
    />,
  );

  return { ...handlers, user: userEvent.setup() };
};

describe('ItemResourceMapPane — 줄 작업', () => {
  it('추가·수정을 바깥에 알린다', async () => {
    const { onAdd, onEdit, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '추가' }));
    expect(onAdd).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: '전체 공정 / SYN-MOLD-02 수정' }));
    expect(onEdit).toHaveBeenCalledWith(itemResourceMapFixtures[1]);
  });

  it('자동 배정이 아닌 사용 중인 줄에만 자동 배정 버튼이 있다', async () => {
    const { onSetDefault, user } = renderPane();

    expect(screen.getAllByRole('button', { name: / 자동 배정 지정$/ })).toHaveLength(1);

    await user.click(
      screen.getByRole('button', { name: '전체 공정 / SYN-MOLD-02 자동 배정 지정' }),
    );
    expect(onSetDefault).toHaveBeenCalledWith(itemResourceMapFixtures[1]);
  });

  it('사용 중인 줄은 사용 중지, 사용 중지한 줄은 다시 사용이다', async () => {
    const { onToggleActive, user } = renderPane();

    await user.click(
      screen.getByRole('button', { name: 'SYN-PROC-01 · 합성 공정 가 / SYN-EQ-02 다시 사용' }),
    );
    expect(onToggleActive).toHaveBeenCalledWith(itemResourceMapFixtures[2]);

    expect(
      screen.getByRole('button', {
        name: 'SYN-PROC-01 · 합성 공정 가 / SYN-EQ-01 / SYN-MOLD-01 사용 중지',
      }),
    ).toBeInTheDocument();
  });
});
