import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ResubmitDialog } from '../product-disposal-request/issue-panel';
import { AdjustConfirmDialog } from './adjust-confirm-dialog';

/* 상신 확인 창 — 상신 사유를 넣기 전에는 [상신]이 잠긴다(omf-all-around#405). */
const t = messages.stockStatus.adjust.confirm;
const tr = messages.productDisposalRequest.resubmit;

describe('AdjustConfirmDialog — 상신 사유 전에는 [상신] 잠금', () => {
  it('사유가 비면 잠기고(까닭 문구 없음) 넣으면 켜진다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <AdjustConfirmDialog
        kind="submit"
        adjustmentNo={null}
        isSaving={false}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );

    const submit = screen.getByRole('button', { name: t.confirmSubmit });
    expect(submit).toBeDisabled();
    expect(screen.queryByText(t.reasonRequired)).toBeNull();

    await user.type(screen.getByRole('textbox', { name: new RegExp(t.reason) }), '   ');
    expect(submit).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: new RegExp(t.reason) }), '수량 차이');
    expect(submit).toBeEnabled();
    await user.click(submit);
    expect(onConfirm).toHaveBeenCalledWith({ kind: 'submit', reason: '수량 차이' });
  });

  it('[승인 없이 반영] 확인 창은 사유가 없어 잠그지 않는다', () => {
    render(
      <AdjustConfirmDialog
        kind="post"
        adjustmentNo={null}
        isSaving={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: t.confirmPost })).toBeEnabled();
  });
});

describe('ResubmitDialog(폐기 재상신) — 상신 사유 전에는 잠금', () => {
  it('사유가 비면 잠기고 넣으면 켜진다', async () => {
    const user = userEvent.setup();
    render(
      <ResubmitDialog
        issueNo="GI-1"
        isSaving={false}
        error={null}
        reasonFieldError={undefined}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const submit = screen.getByRole('button', { name: tr.submit });
    expect(submit).toBeDisabled();
    expect(screen.queryByText(messages.productDisposalRequest.request.reasonRequired)).toBeNull();

    await user.type(screen.getByRole('textbox'), '다시 올립니다');
    expect(submit).toBeEnabled();
  });
});
