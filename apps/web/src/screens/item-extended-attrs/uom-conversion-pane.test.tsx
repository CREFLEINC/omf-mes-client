import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { uomConversionFixtures } from './fixtures';
import type { LookupEntry } from './types';
import { toUomConversionDrafts } from './uom-conversion-draft';
import { UomConversionPane } from './uom-conversion-pane';

const uomEntries: LookupEntry[] = [
  { value: '7001', label: 'SYN-UOM-01 · 합성 단위 A', isActive: true },
  { value: '7002', label: 'SYN-UOM-02 · 합성 단위 B', isActive: false },
  { value: '7003', label: 'SYN-UOM-03 · 합성 단위 C', isActive: true },
];

const renderPane = (overrides: Partial<Parameters<typeof UomConversionPane>[0]> = {}) => {
  const handlers = {
    onAdd: vi.fn<() => void>(),
    onEdit: vi.fn<(draftId: string) => void>(),
    onRemove: vi.fn<(draftId: string) => void>(),
    onSave: vi.fn<() => void>(),
    onCancel: vi.fn<() => void>(),
  };

  render(
    <UomConversionPane
      drafts={toUomConversionDrafts(uomConversionFixtures)}
      isLoading={false}
      uomEntries={uomEntries}
      isUomLoading={false}
      optionsNotice={null}
      loadError={null}
      banner={null}
      isDirty={false}
      isSaving={false}
      {...handlers}
      {...overrides}
    />,
  );

  return { ...handlers, user: userEvent.setup() };
};

describe('UomConversionPane — 이미 겹친 줄 (M29)', () => {
  const duplicated = (() => {
    const [first] = toUomConversionDrafts(uomConversionFixtures);

    return [
      { ...first!, draftId: 'saved:4001' },
      { ...first!, draftId: 'saved:4002', conversionRate: '9', effectiveTo: '' },
    ];
  })();

  it('겹친 줄이 있으면 저장을 눌러도 바깥에 알리지 않는다', async () => {
    const { onSave, user } = renderPane({ drafts: duplicated, isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('UomConversionPane — 액션', () => {
  it('추가를 바깥에 알린다', async () => {
    const { onAdd, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '환산 추가' }));

    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('수정과 삭제를 초안 키로 알린다', async () => {
    const { onEdit, onRemove, user } = renderPane();

    const rows = screen.getAllByRole('button', { name: /환산 수정$/ });
    await user.click(rows[0]!);
    expect(onEdit).toHaveBeenCalledWith('saved:4001');

    await user.click(screen.getAllByRole('button', { name: /환산 삭제$/ })[0]!);
    expect(onRemove).toHaveBeenCalledWith('saved:4001');
  });

  it('저장과 취소를 바깥에 알린다', async () => {
    const { onSave, onCancel, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
