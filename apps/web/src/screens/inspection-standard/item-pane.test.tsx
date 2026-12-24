import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { inspectionItemSpecFixtures } from './fixtures';
import { toItemDrafts } from './item-order';
import { ItemPane } from './item-pane';
import type { ItemDraft } from './types';

const renderPane = (overrides: Partial<Parameters<typeof ItemPane>[0]> = {}) => {
  const onRemove = vi.fn<(draftId: string) => void>();
  const onReorder = vi.fn<(from: number, to: number) => void>();

  render(
    <ItemPane
      drafts={toItemDrafts(inspectionItemSpecFixtures)}
      uomLabel={(uomId) => (uomId === '41' ? 'EA · 개' : uomId)}
      dataTypeLabel={(code) => (code === 'NUMERIC' ? '수치' : code)}
      xrfMaterialLabel={(id) => (id === '2' ? '금속 · BRASS-ZINC' : id)}
      isLoading={false}
      isVersionSelected
      loadError={null}
      optionsNotice={null}
      isEditable
      banner={null}
      onRemove={onRemove}
      onReorder={onReorder}
      {...overrides}
    />,
  );

  return { onRemove, onReorder, user: userEvent.setup() };
};

describe('ItemPane — 표', () => {
  it('화면이 정한 여섯 열을 낸다 — 규격은 한 칸이다', () => {
    renderPane();

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers.slice(0, 6)).toEqual(['순서', '항목', '규격', '측정 횟수', '판정', '편집']);
  });
});

describe('ItemPane — 편집', () => {
  it('행의 삭제를 누르면 그 초안 키를 알린다', async () => {
    const { onRemove, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '1번 항목 삭제' }));

    expect(onRemove).toHaveBeenCalledWith('saved:5101');
  });

  it('잠긴 버전에서는 순서 이동 열 자체가 렌더되지 않는다', () => {
    renderPane({ isEditable: false });

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toHaveLength(5);
    expect(headers).not.toContain('순서 변경');
    expect(headers).not.toContain('편집');
  });

  it('고칠 수 있으면 번호 칸이 순서 손잡이고, Alt + 아래 화살표로 한 칸 옮긴다', async () => {
    const onReorder = vi.fn();
    renderPane({ onReorder });

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).not.toContain('순서 변경');
    expect(screen.queryByRole('button', { name: /아래로|위로/ })).not.toBeInTheDocument();
    const grip = screen.getByRole('button', { name: /1번 항목 순서 변경/ });
    grip.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(onReorder).toHaveBeenCalledWith(0, 1);
  });
});

describe('ItemPane — 줄에서 바로 고치기', () => {
  const inlineEdit = (onChange = vi.fn()) => ({
    baseline: toItemDrafts(inspectionItemSpecFixtures),
    errorsOf: () => ({}),
    showErrors: false,
    onChange,
    options: {
      dataType: () => [
        { value: 'NUMERIC', label: '수치' },
        { value: 'BOOLEAN', label: '불리언' },
        { value: 'XRF', label: 'XRF 측정' },
      ],
      uom: () => [{ value: '41', label: 'EA · 개' }],
      method: () => [],
      xrfMaterial: () => [{ value: '2', label: '금속 · BRASS-ZINC' }],
    },
  });

  const xrfDrafts = (): ItemDraft[] => {
    const [first, second] = toItemDrafts(inspectionItemSpecFixtures);
    if (first === undefined || second === undefined) throw new Error('항목 둘이 필요하다');
    return [
      first,
      {
        ...second,
        dataTypeCode: 'XRF',
        xrfMaterialId: '2',
        uomId: '',
        targetValue: '',
        lowerLimit: '',
        upperLimit: '',
        measurementCount: '1',
      },
    ];
  };

  it('XRF 줄이 있으면 재질 열을 두고, XRF 줄의 측정 수는 1로 고정해 고칠 수 없다', () => {
    renderPane({ drafts: xrfDrafts(), inlineEdit: inlineEdit() });

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toContain('재질');
    expect(screen.getByRole('combobox', { name: '2번 항목 재질' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '1번 항목 재질' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: '2번 항목 측정' })).toBeNull();
    expect(screen.getByRole('textbox', { name: '1번 항목 측정' })).toBeInTheDocument();
    expect(screen.getByText('재질 한도로 판정')).toBeInTheDocument();
  });

  it('XRF 줄이 없으면 재질 열을 두지 않는다', () => {
    renderPane({ inlineEdit: inlineEdit() });

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).not.toContain('재질');
  });

  it('유형을 XRF 로 고르면 단위 · 규격을 비우고 측정 수를 1로 둔다', async () => {
    const onChange = vi.fn();
    const { user } = renderPane({ inlineEdit: inlineEdit(onChange) });

    await user.click(screen.getByRole('combobox', { name: '1번 항목 유형' }));
    await user.click(await screen.findByRole('option', { name: 'XRF 측정' }));

    expect(onChange).toHaveBeenCalledWith('saved:5101', {
      dataTypeCode: 'XRF',
      uomId: '',
      targetValue: '',
      lowerLimit: '',
      upperLimit: '',
      measurementCount: '1',
    });
  });

  it('코드 · 유형 · 단위 · 필수 칸이 줄에 있고 방법 · 장비 열 · 자세히 단추는 없다', () => {
    renderPane({ inlineEdit: inlineEdit() });

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    for (const name of ['코드', '유형', '단위', '필수']) {
      expect(headers).toContain(name);
    }
    expect(headers).not.toContain('방법');
    expect(headers).not.toContain('장비');
    expect(screen.getByRole('textbox', { name: '1번 항목 코드' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '1번 항목 필수' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1번 항목 수정' })).not.toBeInTheDocument();
  });

  it('필수 확인칸을 누르면 그 줄의 필수 값을 바꾼다', async () => {
    const onChange = vi.fn();
    const { user } = renderPane({ inlineEdit: inlineEdit(onChange) });
    const box = screen.getByRole('checkbox', { name: '1번 항목 필수' });
    const before = (box as HTMLInputElement).checked;

    await user.click(box);

    expect(onChange).toHaveBeenCalledWith('saved:5101', { requiredFlag: !before });
  });

  it('판정 토글을 끄면 그 줄을 수동 판정으로 바꾼다', async () => {
    const onChange = vi.fn();
    const { user } = renderPane({ inlineEdit: inlineEdit(onChange) });
    const toggle = screen.getByRole('switch', { name: '1번 항목 판정' });
    expect(toggle).toBeChecked();

    await user.click(toggle);

    expect(onChange).toHaveBeenCalledWith('saved:5101', { automaticJudgment: false });
  });
});
