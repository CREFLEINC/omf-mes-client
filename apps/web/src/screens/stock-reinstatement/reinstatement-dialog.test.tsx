import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { reinstatementStub, requestsSent } from './fixtures';
import { ReinstatementDialog } from './reinstatement-dialog';

const t = messages.stockReinstatement;

/** 현황 관리 [재등록]이 여는 창(omf-all-around#375) — 반품·클레임 「재고 재등록」의 입력을 그대로 옮겼다. */
const renderDialog = (options: Parameters<typeof reinstatementStub>[0] = {}) => {
  const onDone = vi.fn();
  renderWithProviders(<ReinstatementDialog decisionId={3101} onClose={vi.fn()} onDone={onDone} />, {
    fetch: reinstatementStub(options),
  });

  return { user: userEvent.setup(), onDone };
};

describe('ReinstatementDialog', () => {
  it('제품이면 대상 창고에 불량이 아닌 제품창고만 선다', async () => {
    const { user } = renderDialog();

    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));

    expect(await screen.findByRole('option', { name: /WH-FG/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /WH-DEFECT/ })).not.toBeInTheDocument();
  });

  /* 서버는 그 LOT 의 보류 재고(불량창고)에서 꺼내 이동할 창고로 옮긴다(사용자 지시 2026-12-02). */
  it('출발 위치에 그 LOT 의 보류 재고 창고를 읽기 전용으로 보인다', async () => {
    renderDialog();

    const source = await screen.findByLabelText(t.fields.sourceLocation);
    await waitFor(() => expect((source as HTMLInputElement).value).toContain('WH-DEFECT'));
    expect(source).toHaveAttribute('readonly');
  });

  it('열린 보류가 없으면 「해제할 보류」 칸에 안내를 낸다', async () => {
    renderDialog({ noOpenHolds: true });

    expect(await screen.findByText(t.form.noReleasableHold)).toBeInTheDocument();
  });

  it('품목유형에 맞는 창고가 없으면 사유를 말하고 확인을 잠근다', async () => {
    /* 원자재는 자재창고로 간다 — 이 합성 기준정보에는 제품창고뿐이다. */
    renderDialog({ itemTypeCode: 'RAW_MATERIAL' });

    expect(await screen.findByText(t.form.noTargetWarehouse)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.confirm })).toBeDisabled();
  });

  it('확정 안내를 두고, 확인하면 재등록 POST 한 번을 보낸 뒤 알린다', async () => {
    const { user, onDone } = renderDialog();

    expect(await screen.findByText(t.irreversibleNote)).toBeInTheDocument();

    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));
    await user.click(await screen.findByRole('option', { name: /WH-FG/ }));
    await user.click(await screen.findByLabelText(t.fields.targetLocation));
    await user.click(await screen.findByRole('option', { name: /FG-A-01/ }));
    await user.click(screen.getByLabelText(t.fields.releaseReason));
    await user.click(screen.getByRole('option', { name: '재검사 합격' }));
    await user.click(screen.getByRole('button', { name: t.actions.confirm }));

    const confirm = await screen.findByRole('dialog', { name: t.confirm.title });
    await user.click(within(confirm).getByRole('button', { name: t.actions.submit }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const posts = requestsSent().filter((request) => request.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(new URL(posts[0]?.url ?? 'http://api.test').pathname).toBe(
      '/logistics/stock-reinstatements',
    );
  });
});
