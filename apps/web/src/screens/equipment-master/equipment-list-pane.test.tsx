import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { defaultEquipmentFilters } from './code-options';
import { EquipmentListPane } from './equipment-list-pane';
import { equipmentItems, makeEquipment } from './fixtures';
import type { EquipmentFilters } from './types';

const t = messages.equipmentMaster;

const renderPane = (overrides: Partial<Parameters<typeof EquipmentListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn();
  const onAdd = vi.fn();
  const onSelect = vi.fn();
  const typeOptions = [
    { value: 'INJECTION_MOLDING', label: '사출기' },
    { value: 'PRESS', label: '프레스' },
    { value: 'WATER_HEATER', label: '온수기' },
  ];

  render(
    <EquipmentListPane
      items={equipmentItems}
      isLoading={false}
      appliedFilters={defaultEquipmentFilters}
      onApplyFilters={onApplyFilters}
      statusOptions={[]}
      onAdd={onAdd}
      selectedId={null}
      onSelect={onSelect}
      onUnselect={vi.fn()}
      pageMeta={{ page: 1, size: 20, total: equipmentItems.length }}
      onChangePage={vi.fn()}
      onChangePageSize={vi.fn()}
      typeOptions={typeOptions}
      lineOptions={[{ value: '101', label: '프레스라인 A' }]}
      loadError={null}
      {...overrides}
    />,
  );

  return { onApplyFilters, onAdd, onSelect };
};

describe('EquipmentListPane', () => {
  it('설비를 표에 렌더한다', () => {
    renderPane();

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'EQ-01' })).toBeInTheDocument();
    expect(screen.getByText('EQ-02 설비')).toBeInTheDocument();
  });

  /* 설비 탭은 생산라인을 고르지 않고 공장의 설비 전부를 보인다 — 어느 생산라인 것인지 열로 밝힌다. */
  it('생산라인 열에 소속 생산라인 이름을 보이고 소속이 없으면 그 사실을 밝힌다', () => {
    renderPane({
      items: [
        makeEquipment(3001, 'EQ-31', { productionLineId: 101 }),
        makeEquipment(3002, 'EQ-32', { productionLineId: null }),
      ],
    });

    expect(screen.getByRole('columnheader', { name: t.fields.line })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '프레스라인 A' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: t.equipmentForm.groupNone })).toBeInTheDocument();
  });

  it('생산라인 조건은 모아 두었다가 조회를 누르면 나간다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('combobox', { name: t.fields.line }));
    await user.click(screen.getByRole('option', { name: '프레스라인 A' }));
    expect(onApplyFilters).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      ...defaultEquipmentFilters,
      productionLineId: '101',
    });
  });

  /* 줄을 고르면 오른쪽 상세가 그 설비를 보인다(품목 탭처럼 · 2026-12-11) — 수정 창은 상세 [수정]이 연다. */
  it('코드 셀을 누르면 그 설비를 고른다', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPane();

    await user.click(screen.getByRole('button', { name: 'EQ-02' }));

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ equipmentId: 2002 }));
  });

  /* 조회 줄의 추가 단추는 목록 제목 줄로 옮겼다(사용자 결정 2026-12-05) — 이 부품에는 빈 상태 단추만 남는다. */
  it('빈 상태에서 등록으로 갈 수 있다', async () => {
    const user = userEvent.setup();
    const { onAdd } = renderPane({ items: [] });

    const buttons = screen.getAllByRole('button', { name: '설비 추가' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0] as HTMLElement);

    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  /*
   * ⛔ 상태는 조건이 아니라 열이다 — 이 화면은 마스터라 폐기된 자산도 보여야 한다.
   * 값 목록이 아직 없어(omf-mes#185) 서버가 준 코드를 그대로 보인다.
   */
  it('운용 상태를 서버가 준 코드 그대로 보인다', () => {
    renderPane();

    expect(screen.getByRole('columnheader', { name: t.fields.status })).toBeInTheDocument();
    expect(screen.getByText('IN_SERVICE')).toBeInTheDocument();
    expect(screen.getByText('DISPOSED')).toBeInTheDocument();
  });

  /*
   * ⛔ **`ACTIVE` 라는 낱말을 쓰지 않는다.** 자산 수명주기(`statusCode`)와 사용 여부
   * (`isActive`)는 «다른 축» 인데, 같은 낱말을 쓰면 정확히 그 혼동을 부른다.
   * 계약의 예시값이 한때 `ACTIVE` 였고 설계가 그것을 틀린 것으로 고쳤다(omf-mes#185).
   */
  it('자산 상태에 ACTIVE 라는 낱말이 서지 않는다', () => {
    renderPane();

    expect(screen.queryByText('ACTIVE')).toBeNull();
  });

  /* 계측기 메뉴가 감춰져 있어 검교정 열 · 조건은 두지 않는다(사용자 결정 2026-11-30). */
  it('검교정 열과 조건을 두지 않는다', async () => {
    const user = userEvent.setup();
    renderPane();

    expect(screen.queryByRole('columnheader', { name: t.fields.calibrationRequired })).toBeNull();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(
      screen.queryByRole('checkbox', { name: t.equipmentFilters.calibrationRequiredOnly }),
    ).toBeNull();
  });

  it('로딩 중에는 표 대신 스켈레톤을 낸다', () => {
    renderPane({ isLoading: true, items: [] });

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: t.loading.equipments })).toBeInTheDocument();
  });

  /* 실패를 「등록된 설비가 없습니다」로 보이면 사실과 다른 안내가 된다. */
  it('조회 실패 표시가 있으면 표도 빈 상태도 내지 않는다', () => {
    renderPane({ items: [], loadError: <p>조회에 실패했습니다</p> });

    expect(screen.getByText('조회에 실패했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.equipmentNoneTitle)).toBeNull();
  });

  it('결과가 없어도 필터 바는 감추지 않는다', () => {
    renderPane({ items: [] });

    expect(screen.getByLabelText(t.equipmentFilters.searchLabel)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
  });

  it('기본 조건에서 결과 0건이면 「등록된 설비가 없다」를 낸다', () => {
    renderPane({ items: [] });

    expect(screen.getByText(t.empty.equipmentNoneTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.equipmentNoMatchTitle)).toBeNull();
  });

  /* 두 빈 상태를 같은 문구로 그리면 조건 때문에 안 보이는 것을 「없다」로 읽는다. */
  it('조건을 적용한 결과 0건은 다른 문구를 내고 초기화로 되돌릴 수 있다', async () => {
    const user = userEvent.setup();
    const applied: EquipmentFilters = { ...defaultEquipmentFilters, q: 'ZZZ' };
    const { onApplyFilters } = renderPane({ items: [], appliedFilters: applied });

    expect(screen.getByText(t.empty.equipmentNoMatchTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.equipmentNoneTitle)).toBeNull();

    const resets = screen.getAllByRole('button', { name: messages.common.reset });
    await user.click(resets[1] as HTMLElement);

    expect(onApplyFilters).toHaveBeenCalledWith(defaultEquipmentFilters);
  });

  /* 편집 중인 값은 draft에만 있어야 한다 — 치는 동안 조건 칩이 따라 움직이면 안 된다. */
  it('검색어를 치는 동안에는 조건을 적용하지 않는다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.equipmentFilters.searchLabel), 'EQ');

    expect(onApplyFilters).not.toHaveBeenCalled();
  });

  it('조회를 누르면 편집한 조건을 적용한다', async () => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.type(screen.getByLabelText(t.equipmentFilters.searchLabel), 'EQ');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultEquipmentFilters, q: 'EQ' });
  });

  /* 해제 축이라 모아서 적용하지 않는다 — 누른 즉시 결과가 달라져야 한다. */
  it.each([
    [messages.common.includeInactive, 'includeInactive'],
    [t.equipmentFilters.includeDisposed, 'includeDisposed'],
  ] as const)('%s 는 누른 즉시 적용한다', async (label, field) => {
    const user = userEvent.setup();
    const { onApplyFilters } = renderPane();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('checkbox', { name: label }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...defaultEquipmentFilters, [field]: true });
  });

  it('체크칸 둘은 조건 더보기 안에 접혀 있다', async () => {
    const user = userEvent.setup();
    renderPane();

    expect(screen.queryByRole('checkbox')).toBeNull();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  /* 보이는 칸(검색 · 유형)의 값은 칸이 말한다 — 칩은 접힌 체크칸에 걸린 조건만 알린다(C-6). */
  it('접힌 체크칸에 걸린 조건만 칩이 되고 × 가 그 조건만 푼다', async () => {
    const user = userEvent.setup();
    const applied: EquipmentFilters = {
      q: 'EQ',
      equipmentTypeCode: 'PRESS',
      productionLineId: '',
      calibrationRequired: false,
      includeInactive: true,
      includeDisposed: true,
    };
    const { onApplyFilters } = renderPane({ appliedFilters: applied });

    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(2);

    await user.click(
      screen.getByRole('button', { name: t.equipmentFilters.chipRemoveIncludeDisposed }),
    );

    expect(onApplyFilters).toHaveBeenCalledWith({ ...applied, includeDisposed: false });
  });

  it('초기화는 처음 값과 달라진 것이 있을 때만 보인다', async () => {
    const user = userEvent.setup();
    renderPane();

    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.equipmentFilters.searchLabel), 'E');

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeVisible();
  });

  /* 값 목록이 비었다는 사실은 감추지 않되, 차 있으면 거둔다 — 남으면 화면이 거짓말을 한다. */
  it('설비유형 값 목록이 비어도 칸 아래에 안내문을 달지 않는다', () => {
    renderPane({ typeOptions: [] });

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });

  it('설비유형 값 목록이 차 있으면 준비 중 안내를 거둔다', () => {
    renderPane();

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });

  it('미사용 설비도 표식과 함께 보인다', () => {
    renderPane({ items: [makeEquipment(2003, 'EQ-03', { isActive: false })] });

    expect(screen.getByText(messages.common.usage.inactive)).toBeInTheDocument();
  });

  /* 수명주기 액션은 수정 창에 모여 있다 — 목록 줄에는 두지 않는다. */
  it('목록 줄에는 수명주기 액션을 두지 않는다', () => {
    renderPane({ items: [makeEquipment(2001, 'EQ-01')] });

    expect(screen.queryByRole('button', { name: messages.common.deactivate })).toBeNull();
  });
});

/**
 * ⭐ **설비 계열 값이 확정돼 이 목록에서 계측기가 걸러진다**(설계 `omf-mes#224` ·
 * 통지 `client#415`). 「계측기도 함께 보입니다」 배너는 더는 사실이 아니라 걷었다.
 */
describe('설비 목록 — 계열을 가른다', () => {
  it('유형 이름을 코드값 그룹에서 받아 그린다', () => {
    renderPane({
      items: [makeEquipment(2101, 'EQ-11', { equipmentTypeCode: 'PRESS' })],
    });

    expect(screen.getByRole('cell', { name: '프레스' })).toBeInTheDocument();
  });

  /** ⛔ 이름을 모르는 코드는 지어내지 않고 그대로 쓴다(G-9) — 시드가 아직 없을 수 있다. */
  it('이름을 모르는 코드는 그대로 쓴다', () => {
    renderPane({
      items: [makeEquipment(2102, 'EQ-12', { equipmentTypeCode: 'UNKNOWN_TYPE' })],
    });

    expect(screen.getByRole('cell', { name: 'UNKNOWN_TYPE' })).toBeInTheDocument();
  });
});
