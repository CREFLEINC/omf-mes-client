import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ResubmitPane, type ResubmitPaneProps } from './resubmit-pane';

const t = messages.disposalIssue;

const renderPane = (overrides: Partial<ResubmitPaneProps> = {}) =>
  render(
    <ResubmitPane
      submission="notSubmitted"
      isApproved={false}
      isRejected={false}
      reason=""
      blockReason={null}
      isLocked={false}
      onChangeReason={vi.fn()}
      onOpenConfirm={vi.fn()}
      {...overrides}
    />,
  );

describe('ResubmitPane — 미상신 전표', () => {
  it('무엇을 해야 하는지 말하고 사유 칸을 낸다', () => {
    renderPane();

    expect(screen.getByText(t.resubmit.lead)).toBeInTheDocument();
    expect(screen.getByLabelText(t.formFields.submitReason)).toBeInTheDocument();
  });

  it('발의 폼과 같은 예시를 쓴다', () => {
    renderPane();

    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveAttribute(
      'placeholder',
      t.form.reasonPlaceholder,
    );
  });

  it('친 글자를 그대로 알린다', async () => {
    const onChangeReason = vi.fn();
    const user = userEvent.setup();

    renderPane({ onChangeReason });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '가');

    expect(onChangeReason).toHaveBeenLastCalledWith('가');
  });

  it('버튼의 보이는 글자가 통지 문면 그대로이고 구획 이름과 짝을 이룬다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: t.actions.resubmit })).toHaveTextContent(/^재요청$/);

    const pane = screen.getByRole('region', { name: t.resubmit.label });

    expect(pane).toBeInTheDocument();
    expect(t.resubmit.label).toContain(t.actions.resubmit);
    expect(t.resubmit.label).not.toBe(t.actions.submitDisposal);
  });

  it('막히지 않았으면 버튼을 눌러 확인 창을 연다', async () => {
    const onOpenConfirm = vi.fn();
    const user = userEvent.setup();

    renderPane({ reason: '사유', onOpenConfirm });
    await user.click(screen.getByRole('button', { name: t.actions.resubmit }));

    expect(onOpenConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('ResubmitPane — 잠금', () => {
  it('막히면 버튼이 잠기고 사유가 버튼에 이어진다', () => {
    renderPane({ blockReason: t.actionReasons.needsReason });

    const button = screen.getByRole('button', { name: t.actions.resubmit });

    expect(button).toBeDisabled();
    expect(screen.getByText(t.actionReasons.needsReason)).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(t.actionReasons.needsReason);
  });

  it('전송 중에는 사유 칸과 버튼이 함께 잠긴다', () => {
    renderPane({ reason: '사유', isLocked: true });

    expect(screen.getByLabelText(t.formFields.submitReason)).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.resubmit })).toBeDisabled();
  });

  it('사유 오류가 그 칸에 붙는다', () => {
    renderPane({ reasonError: t.errors.reasonRequired });

    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveAccessibleDescription(
      expect.stringContaining(t.errors.reasonRequired),
    );
  });
});

describe('ResubmitPane — 올릴 수 없는 전표', () => {
  it('이미 상신된 품의에는 사유 칸이 없고 그 사실을 말한다', () => {
    renderPane({ submission: 'submitted', blockReason: t.actionReasons.alreadySubmitted });

    expect(screen.getByText(t.resubmit.submittedLead)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.formFields.submitReason)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.resubmit })).toBeDisabled();
  });

  it('반려된 전표는 사유 칸을 다시 내고 반려됐다고 말한다', () => {
    renderPane({ submission: 'submitted', isRejected: true, reason: '사유' });

    expect(screen.getByText(t.resubmit.rejectedLead)).toBeVisible();
    expect(screen.getByLabelText(t.formFields.submitReason)).toBeEnabled();
    expect(screen.getByRole('button', { name: t.actions.resubmit })).toBeEnabled();
  });

  it('승인이 끝나면 버튼과 안내 문구 대신 완료 문구를 보인다', () => {
    renderPane({
      submission: 'submitted',
      isApproved: true,
      blockReason: t.actionReasons.alreadySubmitted,
    });

    expect(screen.getByRole('heading', { name: t.resubmit.approvedTitle })).toBeVisible();
    expect(screen.getByText(t.resubmit.approved)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(t.resubmit.submittedLead)).not.toBeInTheDocument();
    expect(screen.queryByText(t.actionReasons.alreadySubmitted)).not.toBeInTheDocument();
  });

  it('상신 여부를 확인할 수 없으면 올리지 못하는 자리가 된다', () => {
    renderPane({ submission: 'unusable', blockReason: t.actionReasons.submissionUnknown });

    expect(screen.queryByLabelText(t.formFields.submitReason)).not.toBeInTheDocument();
    expect(screen.getByText(t.actionReasons.submissionUnknown)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.resubmit })).toBeDisabled();
  });
});
