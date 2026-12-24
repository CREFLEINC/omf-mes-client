import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { lookupFixtures, warehouseFormInitialValues } from './fixtures';
import { WarehouseFormPane } from './warehouse-form-pane';

const renderPane = (overrides: Partial<Parameters<typeof WarehouseFormPane>[0]> = {}) => {
  const onChange = vi.fn();
  const onDeactivate = vi.fn();
  const onActivate = vi.fn();

  render(
    <WarehouseFormPane
      values={warehouseFormInitialValues}
      onChange={onChange}
      fieldErrors={{}}
      banner={null}
      isActive
      lookups={lookupFixtures}
      onDeactivate={onDeactivate}
      onActivate={onActivate}
      {...overrides}
    />,
  );

  return { onChange, onDeactivate, onActivate };
};

describe('WarehouseFormPane', () => {
  it('연필로 연 선택칸에서 고르면 그 칸만 담아 onChange를 부른다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane();

    await user.click(screen.getByRole('button', { name: '사업부 수정' }));
    await user.click(screen.getByRole('combobox', { name: '사업부' }));
    await user.click(screen.getByRole('option', { name: '물류본부' }));

    expect(onChange).toHaveBeenCalledWith({ businessUnitId: '22' });
  });

  it('불량 창고는 확인한 뒤에만 onChange를 부른다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane();

    await user.click(screen.getByRole('switch', { name: '불량 창고' }));
    expect(onChange).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: '불량 창고로 지정할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    expect(onChange).toHaveBeenCalledWith({ isDefect: true });
  });

  it('저장 · 취소는 없고(창 바닥에 있다), 사용 중지는 본문 「사용 상태」 줄에 있다', async () => {
    const user = userEvent.setup();
    const { onDeactivate } = renderPane();

    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Location' })).not.toBeInTheDocument();

    const stateRow = screen.getByText('사용 유무').closest('.warehouse-info-state');
    expect(stateRow).not.toBeNull();
    expect(screen.getAllByText('사용', { exact: true })).toHaveLength(1);
    await user.click(within(stateRow as HTMLElement).getByRole('button', { name: '사용 중지' }));
    expect(onDeactivate).toHaveBeenCalledOnce();
  });

  it('사용 중이면 사용 중지를 눌러 onDeactivate를 부른다', async () => {
    const user = userEvent.setup();
    const { onDeactivate } = renderPane({ isActive: true });

    await user.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('외부 창고도 확인한 뒤에만 onChange를 부르고, 켤 때는 숨겨진다고 알린다', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPane();

    await user.click(screen.getByRole('switch', { name: '외부 창고' }));
    expect(onChange).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: '외부 창고로 지정할까요?' });
    expect(within(dialog).getByText(/목록에 표시되지 않습니다/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    expect(onChange).toHaveBeenCalledWith({ isExternal: true });
  });
});
