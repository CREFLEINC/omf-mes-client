import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { routingOperationFixtures } from './fixtures';
import { toOperationDrafts } from './operation-order';
import { OperationsPane, type OperationsPaneProps } from './operations-pane';

const DRAFTS = toOperationDrafts(routingOperationFixtures);

const PROCESS_LABELS: Record<string, string> = { '9001': '사출', '9002': '조립' };

const OPERATIONS_LOCK_REASON =
  '공정 라인은 작성중 Rev에서만 수정할 수 있습니다. 수정하려면 신규 Rev를 발행해 주세요.';

const renderPane = (overrides: Partial<OperationsPaneProps> = {}) => {
  const props: OperationsPaneProps = {
    drafts: DRAFTS,
    processLabel: (processId) => PROCESS_LABELS[processId] ?? processId,
    isLoading: false,
    isRevisionSelected: true,
    loadError: null,
    optionsNotice: null,
    isEditable: true,
    lockReason: OPERATIONS_LOCK_REASON,
    isDirty: false,
    isSaving: false,
    saveBlockedReason: null,
    dependenciesBlockedReason: null,
    removeBlockedReason: () => null,
    banner: null,
    onAdd: vi.fn(),
    onEdit: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onOpenDependencies: vi.fn(),
    ...overrides,
  };

  render(<OperationsPane {...props} />);

  return { props, user: userEvent.setup() };
};

const bodyRows = (): HTMLElement[] => screen.getAllByRole('row').slice(1);

describe('OperationsPane', () => {
  it('정렬 가능한 열을 두지 않는다 — 헤더에 정렬 버튼도 aria-sort도 없다', () => {
    renderPane();

    const headers = screen.getAllByRole('columnheader');
    expect(headers.length).toBeGreaterThan(0);

    for (const header of headers) {
      expect(within(header).queryByRole('button')).toBeNull();
      expect(header).not.toHaveAttribute('aria-sort');
    }
  });

  it('잠긴 Rev 에서도 선후행 설정은 열 수 있다 — 읽기 전용으로 보여 준다', async () => {
    const { props, user } = renderPane({ isEditable: false });

    await user.click(screen.getByRole('button', { name: '공정 연결' }));

    expect(props.onOpenDependencies).toHaveBeenCalledTimes(1);
  });
});

describe('OperationsPane — 편집', () => {
  it('공정 추가를 누르면 상위에 올린다', async () => {
    const { props, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '공정 추가' }));

    expect(props.onAdd).toHaveBeenCalledTimes(1);
  });

  it('행마다 표시 번호가 붙은 수정·삭제를 낸다', async () => {
    const { props, user } = renderPane();
    const rows = bodyRows();

    await user.click(within(rows[1] as HTMLElement).getByRole('button', { name: '2번 공정 수정' }));
    expect(props.onEdit).toHaveBeenCalledWith(DRAFTS[1]?.draftId);

    await user.click(within(rows[0] as HTMLElement).getByRole('button', { name: '1번 공정 삭제' }));
    expect(props.onRemove).toHaveBeenCalledWith(DRAFTS[0]?.draftId);
  });

  it('아래로 이동은 자기 자리와 다음 자리를 올리고 저장은 부르지 않는다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(
      within(bodyRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.click(
      within(bodyRows()[1] as HTMLElement).getByRole('button', { name: '위로 이동' }),
    );

    expect(props.onReorder).toHaveBeenNthCalledWith(1, 0, 1);
    expect(props.onReorder).toHaveBeenNthCalledWith(2, 1, 0);
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('고친 것이 있으면 저장·취소를 눌러 상위에 올린다', async () => {
    const { props, user } = renderPane({ isDirty: true });

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(props.onSave).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });
});
