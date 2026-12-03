import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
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
  it('출발 위치에 그 LOT 의 보류 재고 창고를 잠긴 칸으로 보인다', async () => {
    renderDialog();

    const source = await screen.findByLabelText(t.fields.sourceLocation);
    await waitFor(() => expect(source).toHaveTextContent('WH-DEFECT'));
    /* 입력칸이 아니라 잠긴 값 칸이다 — 고칠 수 없다. */
    expect(source.tagName).not.toBe('INPUT');
  });

  /* 칸 아래 설명 문구는 두지 않고, 흐린 문구로 무엇을 넣을지 알린다(사용자 지시 2026-12-02). */
  it('칸마다 흐린 문구가 「OO을 선택하세요」이고, 보유 · 사유 없음 설명은 내지 않는다', async () => {
    renderDialog({ emptyOptionalReasons: true });

    expect(await screen.findByText(t.form.placeholders.targetWarehouse)).toBeInTheDocument();
    expect(screen.getByText(t.form.placeholders.hold)).toBeInTheDocument();
    expect(screen.getByText(t.form.placeholders.releaseReason)).toBeInTheDocument();
    expect(screen.getByText(t.form.placeholders.reason)).toBeInTheDocument();
    expect(screen.queryByText(/현재 보유/)).toBeNull();
    expect(screen.queryByText(/등록된 재등록 사유가 없습니다/)).toBeNull();
  });

  it('해제할 보류가 없으면 이동 위치를 내놓지 않는다', async () => {
    const { user } = renderDialog({ noOpenHolds: true });

    await waitFor(() =>
      expect(requestsSent().some((r) => r.url.includes('/quality/lot-holds'))).toBe(true),
    );
    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));
    expect(screen.queryByRole('option', { name: /WH-FG/ })).not.toBeInTheDocument();
    expect(screen.queryByText(t.form.noTargetWarehouse)).toBeNull();
  });

  it('해제할 보류는 사유 코드 대신 이름으로 보인다', async () => {
    renderDialog();

    expect(await screen.findByText(/고객 반품 · /)).toBeInTheDocument();
    expect(screen.queryByText(/CUSTOMER_RETURN/)).toBeNull();
  });

  it('품목유형에 맞는 창고가 없으면 사유를 말하고 확인을 잠근다', async () => {
    /* 원자재는 자재창고로 간다 — 이 합성 기준정보에는 제품창고뿐이다. */
    renderDialog({ itemTypeCode: 'RAW_MATERIAL' });

    expect(await screen.findByText(t.form.noTargetWarehouse)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.confirm })).toBeDisabled();
  });

  /* 서버는 불량창고 재고만 되돌린다 — 확정해도 늘 409 라 고를 자리부터 내놓지 않는다(사용자 지시 2026-12-03). */
  it('LOT 재고가 불량창고 밖에 있으면 이동 위치를 내놓지 않고 확인을 잠근다(omf-all-around#397)', async () => {
    const { user } = renderDialog({ lotWarehouseId: 202 });

    const source = await screen.findByLabelText(t.fields.sourceLocation);
    await waitFor(() => expect(source).toHaveTextContent('WH-FG'));
    await user.click(screen.getByLabelText(t.fields.targetWarehouse));
    expect(screen.queryByRole('option', { name: /WH-FG/ })).not.toBeInTheDocument();
    expect(screen.queryByText(t.form.noTargetWarehouse)).toBeNull();
    /* 왜 안 보이는지는 이동 위치 이름 옆 ⓘ 에 마우스를 올리면 뜬다(사용자 지시 2026-12-03). */
    expect(screen.getByRole('button', { name: t.form.targetHiddenNotDefect })).toBeInTheDocument();
  });

  it('LOT 재고가 불량창고에 있으면 이동 위치 옆 ⓘ 를 두지 않는다', async () => {
    renderDialog();

    await waitFor(() =>
      expect(screen.getByLabelText(t.fields.sourceLocation)).toHaveTextContent('WH-DEFECT'),
    );
    expect(screen.queryByRole('button', { name: t.form.targetHiddenNotDefect })).toBeNull();
  });

  it('불량창고에 재고가 없어 막히면(409 INVALID_STATE) 「먼저 저장」이 아니라 그 사유를 말한다(omf-all-around#397)', async () => {
    const { user, onDone } = renderDialog({
      postResponse: () =>
        jsonResponse(
          {
            code: 'INVALID_STATE',
            conflictCause: 'user',
            message: '이 LOT 의 재고가 불량창고에 없습니다.',
          },
          { status: 409 },
        ),
    });

    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));
    await user.click(await screen.findByRole('option', { name: /WH-FG/ }));
    await user.click(await screen.findByLabelText(t.fields.targetLocation));
    await user.click(await screen.findByRole('option', { name: /FG-A-01/ }));
    await user.click(screen.getByLabelText(t.fields.releaseReason));
    await user.click(screen.getByRole('option', { name: '재검사 합격' }));
    await user.click(screen.getByRole('button', { name: t.actions.confirm }));

    expect(await screen.findByText(t.conflict.invalidState)).toBeInTheDocument();
    expect(screen.queryByText(/먼저 (저장|수정)/)).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('[재등록 확인]을 누르면 확인 창 없이 재등록 POST 한 번을 보낸 뒤 알린다', async () => {
    const { user, onDone } = renderDialog();

    expect(screen.queryByText('확정하면 취소할 수 없습니다.')).toBeNull();

    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));
    await user.click(await screen.findByRole('option', { name: /WH-FG/ }));
    await user.click(await screen.findByLabelText(t.fields.targetLocation));
    await user.click(await screen.findByRole('option', { name: /FG-A-01/ }));
    await user.click(screen.getByLabelText(t.fields.releaseReason));
    await user.click(screen.getByRole('option', { name: '재검사 합격' }));
    await user.click(screen.getByRole('button', { name: t.actions.confirm }));

    /* 확인 창 없이 [재등록 확인] 한 번으로 저장한다(사용자 지시 2026-12-02). */

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const posts = requestsSent().filter((request) => request.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(new URL(posts[0]?.url ?? 'http://api.test').pathname).toBe(
      '/logistics/stock-reinstatements',
    );
  });
});
