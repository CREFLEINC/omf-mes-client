import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { DataScopeDraft } from './data-scope-draft';
import { DataScopePane, type DataScopePaneProps } from './data-scope-pane';
import type { LookupEntry } from './types';

const BUSINESS_UNITS: LookupEntry[] = [
  { value: '2001', label: 'SYN-BU-01 · 합성 사업부 A', isActive: true },
  { value: '2002', label: 'SYN-BU-02 · 합성 사업부 B', isActive: true },
];

const PLANTS: LookupEntry[] = [
  { value: '4001', label: 'SYN-PLT-01 · 합성 공장 A', isActive: true },
  { value: '4002', label: 'SYN-PLT-02 · 합성 공장 B', isActive: false },
];

const DRAFTS: DataScopeDraft[] = [
  { draftId: 'saved:9001', businessUnitId: '2001', plantId: '4001' },
  { draftId: 'saved:9002', businessUnitId: '2002', plantId: '' },
];

const renderPane = (overrides: Partial<DataScopePaneProps> = {}) => {
  const props: DataScopePaneProps = {
    drafts: DRAFTS,
    isLoading: false,
    businessUnitEntries: BUSINESS_UNITS,
    plantEntries: PLANTS,
    optionsNotice: null,
    loadError: null,
    banner: null,
    isDirty: false,
    isSaving: false,
    onAdd: vi.fn(),
    onEdit: vi.fn(),
    onRemove: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };

  render(<DataScopePane {...props} />);

  return { props, user: userEvent.setup() };
};

describe('DataScopePane', () => {
  it('줄 수정·삭제 버튼의 이름이 어느 줄인지 밝힌다', async () => {
    const { props, user } = renderPane();

    await user.click(
      screen.getByRole('button', { name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 수정' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제' }),
    );

    expect(props.onEdit).toHaveBeenCalledWith('saved:9002');
    expect(props.onRemove).toHaveBeenCalledWith('saved:9002');
  });

  it('범위 추가를 누르면 창을 여는 요청이 올라간다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '범위 추가' }));

    expect(props.onAdd).toHaveBeenCalledTimes(1);
  });

  it('고친 것이 있으면 저장과 취소를 누를 수 있다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
