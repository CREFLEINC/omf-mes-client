import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toApproverOptions } from './approver-options';
import { APPROVER_OPTION_LABEL, stepDraftFixtures, userFixtures } from './fixtures';
import { StepPane, type StepPaneProps } from './step-pane';
import type { StepDraft } from './step-draft';

const t = messages.approvalRoute;

const approverOptions = toApproverOptions(userFixtures);
const approverSource: StepPaneProps['approverSource'] = {
  queryKey: ['approvers'],
  fetchPage: () =>
    Promise.resolve({
      options: approverOptions.map((option) => ({ ...option, data: option })),
      total: approverOptions.length,
    }),
};

const paneElement = (overrides: Partial<StepPaneProps> = {}) => (
  <StepPane
    drafts={stepDraftFixtures}
    isLoading={false}
    loadError={null}
    banner={null}
    approverSource={approverSource}
    isLocked={false}
    saveDisabledReason={null}
    onAdd={() => undefined}
    onRemove={() => undefined}
    onReorder={() => undefined}
    onSave={() => undefined}
    {...overrides}
  />
);

const renderPane = (overrides: Partial<StepPaneProps> = {}) =>
  render(paneElement(overrides), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    ),
  });

const openAddRow = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.addStep }));
};

const draftOf = (approverUserId: number | null, draftId: string): StepDraft => ({
  draftId,
  approverUserId,
  approverName: approverUserId === null ? null : `합성 승인자${String(approverUserId)}`,
  approverDepartmentName: null,
  approverIsActive: true,
});

describe('StepPane — 순서 이동', () => {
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
});

describe('StepPane — 삭제', () => {
  it('삭제는 그 행의 식별자로 알린다', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();

    renderPane({ onRemove });
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(2) }));

    expect(onRemove).toHaveBeenCalledWith('saved:9202');
  });

  it('단계가 하나뿐일 때 삭제를 눌러도 알리지 않는다', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();

    renderPane({ drafts: [draftOf(9301, 'a')], onRemove });
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(1) }));

    expect(onRemove).not.toHaveBeenCalled();
  });
});

describe('StepPane — 추가 줄', () => {
  it('고른 승인자로 추가를 알리고 줄을 접는다', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();

    renderPane({ onAdd });
    await openAddRow(user);
    await user.click(screen.getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(await screen.findByRole('option', { name: APPROVER_OPTION_LABEL }));
    await user.click(screen.getByRole('button', { name: t.actions.confirmAddStep }));

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ appUserId: 9304 }));
    expect(screen.queryByRole('combobox', { name: t.fields.approverSelect })).toBeNull();
  });

  it('취소하면 고르던 사람도 함께 버리고 추가를 알리지 않는다', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();

    renderPane({ onAdd });
    await openAddRow(user);
    await user.click(screen.getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(await screen.findByRole('option', { name: APPROVER_OPTION_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.cancel }));
    await openAddRow(user);

    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).not.toHaveTextContent(
      APPROVER_OPTION_LABEL,
    );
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
});

describe('StepPane — 표의 경계', () => {
  it('열 정렬이 값의 종류를 따른다', () => {
    renderPane();

    const headers = screen.getAllByRole('columnheader');

    expect(headers).toHaveLength(4);
    expect(headers[0]).toHaveAttribute('data-align', 'end');
    expect(headers[1]).not.toHaveAttribute('data-align');
    expect(headers[2]).not.toHaveAttribute('data-align');
    expect(headers[3]).toHaveAttribute('data-align', 'center');
  });
});
