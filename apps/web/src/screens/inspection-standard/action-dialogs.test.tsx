import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PlanActionDialog, type PlanActionDialogProps } from './plan-action-dialog';
import {
  VersionTransitionDialog,
  type VersionTransitionDialogProps,
} from './version-transition-dialog';

const renderPlanAction = (overrides: Partial<PlanActionDialogProps> = {}) => {
  const props: PlanActionDialogProps = {
    open: true,
    kind: 'deactivate',
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    isSaving: false,
    banner: null,
    ...overrides,
  };

  return { ...render(<PlanActionDialog {...props} />), props };
};

const renderVersionTransition = (overrides: Partial<VersionTransitionDialogProps> = {}) => {
  const props: VersionTransitionDialogProps = {
    open: true,
    kind: 'confirm',
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    isSaving: false,
    banner: null,
    planVersion: 1,
    ...overrides,
  };

  return { ...render(<VersionTransitionDialog {...props} />), props };
};

describe.each([
  ['기준 상태 변경', renderPlanAction],
  ['버전 상태 전이', renderVersionTransition],
] as const)('%s 확인 창 — 경계', (_name, renderDialog) => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('대기 중에는 취소와 실행 경로가 각각 열린다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();
    const buttons = screen.getAllByRole('button');

    expect(buttons.length).toBe(2);
    await user.click(buttons[0]!);
    await user.click(buttons[1]!);

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});
