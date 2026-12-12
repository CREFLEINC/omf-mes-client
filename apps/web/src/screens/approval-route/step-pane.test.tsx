import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toApproverOptions } from './approver-options';
import { APPROVER_OPTION_LABEL, stepDraftFixtures, userFixtures } from './fixtures';
import { STEP_COLUMN_WIDTH, StepPane, type StepPaneProps } from './step-pane';
import type { StepDraft } from './step-draft';

const t = messages.approvalRoute;

const approverOptions = toApproverOptions(userFixtures);

const paneElement = (overrides: Partial<StepPaneProps> = {}) => (
  <StepPane
    drafts={stepDraftFixtures}
    isLoading={false}
    loadError={null}
    banner={null}
    approverOptions={approverOptions}
    isLocked={false}
    saveDisabledReason={null}
    onAdd={() => undefined}
    onRemove={() => undefined}
    onReorder={() => undefined}
    onSave={() => undefined}
    {...overrides}
  />
);

const renderPane = (overrides: Partial<StepPaneProps> = {}) => render(paneElement(overrides));

const openAddRow = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.addStep }));
};

const rowOf = (text: string): HTMLElement =>
  screen.getAllByRole('row').find((row) => within(row).queryByText(text) !== null) as HTMLElement;

const draftOf = (approverUserId: number | null, draftId: string): StepDraft => ({
  draftId,
  approverUserId,
  approverName: approverUserId === null ? null : `합성 승인자${String(approverUserId)}`,
  approverDepartmentName: null,
  approverIsActive: true,
});

describe('StepPane — 단계 표', () => {
  it('단계마다 한 줄을 낸다', () => {
    renderPane();

    expect(screen.getAllByRole('row')).toHaveLength(stepDraftFixtures.length + 1);
  });

  it('순서를 배열 위치로 매긴다', () => {
    renderPane({ drafts: [draftOf(9305, 'e'), draftOf(9301, 'a')] });

    expect(within(rowOf('합성 승인자9305')).getByText('1')).toBeInTheDocument();
    expect(within(rowOf('합성 승인자9301')).getByText('2')).toBeInTheDocument();
  });

  it('표에 소스 주석 글자가 보이지 않는다', () => {
    renderPane();

    expect(screen.getByRole('table').textContent).not.toMatch(/\/\*|\*\//);
  });

  it('승인자 이름과 부서를 응답 값 그대로 쓴다', () => {
    renderPane();

    expect(screen.getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
  });

  it('이름이 오지 않은 승인자는 번호가 아니라 사유로 적는다', () => {
    renderPane();

    expect(screen.getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
    expect(screen.getByText(t.values.approverUnknown)).toBeInTheDocument();
    expect(screen.getByRole('table').textContent).not.toContain('9303');
    expect(screen.getByRole('table').textContent).not.toContain('9203');
  });

  it('사용 중지된 승인자에 글자 표식과 사유가 함께 선다', () => {
    renderPane();

    const row = rowOf('합성 승인자2 · 합성부서 나');

    expect(within(row).getByText(messages.common.usage.inactive)).toBeInTheDocument();
    expect(within(row).getByText(t.notes.approverInactiveWarning)).toBeInTheDocument();
  });

  it('사용 중인 승인자에는 경고를 붙이지 않는다', () => {
    renderPane();

    const row = rowOf('합성 승인자1 · 합성부서 가');

    expect(within(row).getByText(messages.common.usage.active)).toBeInTheDocument();
    expect(within(row).queryByText(t.notes.approverInactiveWarning)).not.toBeInTheDocument();
  });
});

describe('StepPane — 같은 승인자 경고', () => {
  const duplicated = [draftOf(9301, 'a'), draftOf(9302, 'b'), draftOf(9301, 'c')];

  it('겹치는 승인자의 두 줄에 모두 경고가 선다', () => {
    renderPane({ drafts: duplicated });

    expect(screen.getAllByText(t.notes.approverDuplicateWarning)).toHaveLength(2);
  });

  it('겹치지 않는 줄에는 경고가 없다', () => {
    renderPane({ drafts: duplicated });

    expect(
      within(rowOf('합성 승인자9302')).queryByText(t.notes.approverDuplicateWarning),
    ).toBeNull();
  });

  it('겹치는 승인자가 없으면 경고가 아예 없다', () => {
    renderPane();

    expect(screen.queryByText(t.notes.approverDuplicateWarning)).toBeNull();
  });

  it('겹쳐도 저장을 막지 않는다', () => {
    renderPane({ drafts: duplicated });

    expect(screen.getByRole('button', { name: t.actions.saveSteps })).toBeEnabled();
  });
});

describe('StepPane — 순서 이동', () => {
  it('행마다 위·아래 이동 버튼이 선다', () => {
    renderPane();

    expect(screen.getAllByRole('button', { name: '위로 이동' })).toHaveLength(
      stepDraftFixtures.length,
    );
    expect(screen.getAllByRole('button', { name: '아래로 이동' })).toHaveLength(
      stepDraftFixtures.length,
    );
  });

  it('첫 행의 위로·마지막 행의 아래로가 잠긴다', () => {
    renderPane();

    const up = screen.getAllByRole('button', { name: '위로 이동' });
    const down = screen.getAllByRole('button', { name: '아래로 이동' });

    expect(up[0]).toBeDisabled();
    expect(up[1]).toBeEnabled();
    expect(down[down.length - 1]).toBeDisabled();
    expect(down[0]).toBeEnabled();
  });

  it('아래로를 누르면 그 위치에서 다음 위치로 옮기라고 알린다', async () => {
    const onReorder = vi.fn();
    const user = userEvent.setup();

    renderPane({ onReorder });
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);

    expect(onReorder).toHaveBeenCalledWith(0, 1);
  });

  it('위로를 누르면 그 위치에서 앞 위치로 옮기라고 알린다', async () => {
    const onReorder = vi.fn();
    const user = userEvent.setup();

    renderPane({ onReorder });
    await user.click(screen.getAllByRole('button', { name: '위로 이동' })[2] as HTMLElement);

    expect(onReorder).toHaveBeenCalledWith(2, 1);
  });

  it('전송 중에는 이동 버튼이 모두 잠긴다', () => {
    renderPane({ isLocked: true });

    for (const button of [
      ...screen.getAllByRole('button', { name: '위로 이동' }),
      ...screen.getAllByRole('button', { name: '아래로 이동' }),
    ]) {
      expect(button).toBeDisabled();
    }
  });

  it('카드 제목 바로 뒤에 표의 줄 수만큼 「총 N단계」를 건수 모양으로 낸다', () => {
    renderPane();

    const count = screen.getByText(t.values.stepCountOf(stepDraftFixtures.length));
    const heading = screen.getByRole('heading', { name: t.panes.steps });
    const addButton = screen.getByRole('button', { name: t.actions.addStep });

    expect(count).toHaveClass('po-board-list-count');
    expect(heading.nextElementSibling).toBe(count);
    expect(count.parentElement).toBe(heading.parentElement);
    expect(addButton.parentElement).toBe(heading.parentElement);
    expect(heading.parentElement?.lastElementChild).toBe(addButton);
  });
});

describe('StepPane — 삭제', () => {
  it('행마다 그 순서를 담은 삭제 버튼이 선다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: t.actions.removeStep(1) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.removeStep(3) })).toBeInTheDocument();
  });

  it('삭제는 그 행의 식별자로 알린다', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();

    renderPane({ onRemove });
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(2) }));

    expect(onRemove).toHaveBeenCalledWith('saved:9202');
  });

  it('단계가 하나뿐이면 삭제가 잠기고 사유가 그 버튼의 설명이 된다', () => {
    renderPane({ drafts: [draftOf(9301, 'a')] });

    const button = screen.getByRole('button', { name: t.actions.removeStep(1) });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepRemoveLast);
  });

  it('단계가 하나뿐이면 삭제 단추를 감싼 칸에 마우스를 올렸을 때 사유가 뜬다', () => {
    renderPane({ drafts: [draftOf(9301, 'a')] });

    const button = screen.getByRole('button', { name: t.actions.removeStep(1) });

    expect(button.closest('[title]')).toHaveAttribute('title', t.actionReasons.stepRemoveLast);
  });

  it('단계가 하나뿐일 때 삭제를 눌러도 알리지 않는다', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();

    renderPane({ drafts: [draftOf(9301, 'a')], onRemove });
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(1) }));

    expect(onRemove).not.toHaveBeenCalled();
  });

  it('전송 중에는 삭제가 잠긴다', () => {
    renderPane({ isLocked: true });

    expect(screen.getByRole('button', { name: t.actions.removeStep(1) })).toBeDisabled();
  });

  it('단계가 0줄이면 삭제 사유가 서지 않는다', () => {
    renderPane({ drafts: [] });

    expect(screen.getByText(t.empty.noStepsTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.removeStep(1) })).toBeNull();
    expect(screen.queryByText(t.actionReasons.stepRemoveLast)).toBeNull();
  });

  it('단계가 한 줄이면 삭제 사유가 선다', () => {
    renderPane({ drafts: [draftOf(9301, 'a')] });

    expect(screen.getByText(t.actionReasons.stepRemoveLast)).toBeInTheDocument();
  });

  it('삭제 사유는 제목 줄에 「총 N단계」 다음 라벨로 선다', () => {
    renderPane({ drafts: [draftOf(9301, 'a')] });

    const heading = screen.getByRole('heading', { name: t.panes.steps });
    const headingRow = heading.parentElement as HTMLElement;
    const reason = within(headingRow).getByText(t.actionReasons.stepRemoveLast);
    const count = within(headingRow).getByText(t.values.stepCountOf(1));
    const chip = count.nextElementSibling as HTMLElement;

    expect(chip).toContainElement(reason);
    expect(chip.nextElementSibling).toBe(
      within(headingRow).getByRole('button', { name: t.actions.addStep }),
    );
  });

  it('단계가 둘 이상이면 삭제 사유 라벨이 서지 않는다', () => {
    renderPane();

    expect(screen.queryByText(t.actionReasons.stepRemoveLast)).toBeNull();
  });
});

describe('StepPane — 추가 줄', () => {
  it('처음에는 추가 줄이 접혀 있고 「단계 추가」가 제목 줄에 선다', () => {
    renderPane();

    expect(screen.queryByRole('combobox', { name: t.fields.approverSelect })).toBeNull();

    const heading = screen.getByRole('heading', { name: /결재 단계/ });
    const headingRow = heading.parentElement as HTMLElement;
    expect(within(headingRow).getByRole('button', { name: t.actions.addStep })).toBeInTheDocument();
    expect(headingRow).toHaveTextContent(t.values.stepCountOf(stepDraftFixtures.length));
  });

  it('「단계 추가」를 누르면 표 아래에 결재자 줄이 펼쳐지고 취소로 접힌다', async () => {
    const user = userEvent.setup();
    renderPane();

    await openAddRow(user);

    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.addStep })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    expect(screen.queryByRole('combobox', { name: t.fields.approverSelect })).toBeNull();
    expect(screen.getByRole('button', { name: t.actions.addStep })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('승인자 선택칸이 표 밖에 있다', async () => {
    const user = userEvent.setup();
    renderPane();
    await openAddRow(user);

    const table = screen.getByRole('table');
    const combobox = screen.getByRole('combobox', { name: t.fields.approverSelect });

    expect(table).toBeInTheDocument();
    expect(table.contains(combobox)).toBe(false);
  });

  it('표 셀 안에 선택칸이 없다', async () => {
    const user = userEvent.setup();
    renderPane();
    await openAddRow(user);

    expect(within(screen.getByRole('table')).queryAllByRole('combobox')).toHaveLength(0);
  });

  it('고른 승인자로 추가를 알리고 줄을 접는다', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();

    renderPane({ onAdd });
    await openAddRow(user);
    await user.click(screen.getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(screen.getByRole('option', { name: APPROVER_OPTION_LABEL }));
    await user.click(screen.getByRole('button', { name: t.actions.confirmAddStep }));

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ appUserId: 9304 }));
    expect(screen.queryByRole('combobox', { name: t.fields.approverSelect })).toBeNull();
  });

  it('추가한 뒤 다시 펼치면 선택칸이 비어 있다 — 같은 사람을 두 번 넣는 실수를 줄인다', async () => {
    const user = userEvent.setup();

    renderPane();
    await openAddRow(user);
    await user.click(screen.getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(screen.getByRole('option', { name: APPROVER_OPTION_LABEL }));
    await user.click(screen.getByRole('button', { name: t.actions.confirmAddStep }));
    await openAddRow(user);

    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).not.toHaveTextContent(
      APPROVER_OPTION_LABEL,
    );
  });

  it('취소하면 고르던 사람도 함께 버리고 추가를 알리지 않는다', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();

    renderPane({ onAdd });
    await openAddRow(user);
    await user.click(screen.getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(screen.getByRole('option', { name: APPROVER_OPTION_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.cancel }));
    await openAddRow(user);

    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).not.toHaveTextContent(
      APPROVER_OPTION_LABEL,
    );
  });

  it('결재자를 고르지 않으면 추가가 잠긴다', async () => {
    const user = userEvent.setup();
    renderPane();
    await openAddRow(user);

    expect(screen.getByRole('button', { name: t.actions.confirmAddStep })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).toHaveTextContent(
      t.fields.approverPlaceholder,
    );
  });

  it('승인자 목록이 잘리면 그 사실을 밝힌다', async () => {
    const user = userEvent.setup();
    renderPane({ approverNote: t.notes.approverListTruncated });
    await openAddRow(user);

    expect(screen.getByText(t.notes.approverListTruncated)).toBeInTheDocument();
  });

  it('전송 중에는 「단계 추가」와 펼친 추가 줄이 잠긴다', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPane();
    await openAddRow(user);

    rerender(paneElement({ isLocked: true }));

    expect(screen.getByRole('button', { name: t.actions.addStep })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).toBeDisabled();
  });
});

describe('StepPane — 추가 줄 모양', () => {
  it('추가 줄에는 결재자 선택칸 하나와 [추가] · [취소]만 선다', async () => {
    const user = userEvent.setup();
    const { container } = renderPane();
    await openAddRow(user);

    const row = container.querySelector('.approval-route-step-add') as HTMLElement;
    expect(within(row).getAllByRole('combobox')).toHaveLength(1);
    expect(
      within(row).getByRole('combobox', { name: t.fields.approverSelect }),
    ).toBeInTheDocument();
    expect(row).not.toHaveTextContent('결재자 유형');
    expect(
      within(row)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([t.actions.confirmAddStep, messages.common.cancel]);
  });

  it('[추가]는 채운 단추, [취소]는 외곽선 단추다', async () => {
    const user = userEvent.setup();
    renderPane();
    await openAddRow(user);

    const add = screen.getByRole('button', { name: t.actions.confirmAddStep });
    const cancel = screen.getByRole('button', { name: messages.common.cancel });
    expect(add.className).toMatch(/filled/);
    expect(cancel.className).toMatch(/outlined/);
    expect(add.className).toMatch(/_md_/);
    expect(cancel.className).toMatch(/_md_/);
  });
});

describe('StepPane — 저장', () => {
  it('저장을 누르면 알린다', async () => {
    const onSave = vi.fn();
    const user = userEvent.setup();

    renderPane({ onSave });
    await user.click(screen.getByRole('button', { name: t.actions.saveSteps }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('막혔으면 비활성 저장과 사유가 함께 서고 사유가 그 버튼의 설명이 된다', () => {
    renderPane({ saveDisabledReason: t.actionReasons.stepSaveNoSteps, drafts: [] });

    const button = screen.getByRole('button', { name: t.actions.saveSteps });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepSaveNoSteps);
  });

  it('전송 중에는 저장이 잠긴다', () => {
    renderPane({ isLocked: true });

    expect(screen.getByRole('button', { name: t.actions.saveSteps })).toBeDisabled();
  });

  it('실패 배너를 받은 자리에 낸다', () => {
    renderPane({ banner: <p>단계 저장 실패 배너</p> });

    expect(screen.getByText('단계 저장 실패 배너')).toBeInTheDocument();
  });
});

describe('StepPane — 제목 ⓘ', () => {
  it('결재 단계 제목 줄에 ⓘ 단추가 없다', () => {
    renderPane();

    const heading = screen.getByRole('heading', { name: t.panes.steps });
    expect(within(heading).queryByRole('button')).toBeNull();
  });
});

describe('StepPane — 빈 상태와 실패', () => {
  it('단계가 0이면 표의 빈 자리가 안내를 맡는다', () => {
    renderPane({ drafts: [] });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.noStepsTitle)).toBeInTheDocument();
  });

  it('조회 실패는 빈 상태가 아니다', () => {
    renderPane({ drafts: null, loadError: <p>단계 조회 실패 배너</p> });

    expect(screen.getByText('단계 조회 실패 배너')).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noStepsTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('불러오는 중에는 표 대신 자리 표시를 낸다', () => {
    renderPane({ drafts: null, isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.steps })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noStepsTitle)).not.toBeInTheDocument();
  });

  it('초안을 세우지 못했으면 추가·저장도 내지 않는다', () => {
    renderPane({ drafts: null, isLoading: true });

    expect(screen.queryByRole('button', { name: t.actions.addStep })).toBeNull();
    expect(screen.queryByRole('button', { name: t.actions.saveSteps })).toBeNull();
  });
});

describe('StepPane — 표의 경계', () => {
  it('정렬 가능한 열을 두지 않는다', () => {
    renderPane();

    for (const header of screen.getAllByRole('columnheader')) {
      expect(within(header).queryByRole('button')).toBeNull();
    }
  });

  it('폭 없는 흡수 열이 하나뿐이고 지정 비율 합이 상자 안이다', () => {
    const { container } = renderPane();

    const cols = [...container.querySelectorAll('col')];

    expect(cols.filter((col) => col.style.width === '' && col.className === '')).toHaveLength(1);

    const widths = Object.values(STEP_COLUMN_WIDTH);
    expect(widths.every((width) => width.endsWith('%'))).toBe(true);

    const sum = widths.reduce((total, width) => total + Number.parseFloat(width), 0);

    expect(sum).toBeLessThan(60);
  });

  it('열 정렬이 값의 종류를 따른다', () => {
    renderPane();

    const headers = screen.getAllByRole('columnheader');

    expect(headers).toHaveLength(4);
    expect(headers[0]).toHaveAttribute('data-align', 'end');
    expect(headers[1]).not.toHaveAttribute('data-align');
    expect(headers[2]).toHaveAttribute('data-align', 'center');
    expect(headers[3]).toHaveAttribute('data-align', 'center');
  });
});
