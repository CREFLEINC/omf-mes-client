import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { reinstatementStub, requestsSent } from './fixtures';
import { ReinstatementDialog } from './reinstatement-dialog';
import { SessionProvider } from '../../patterns/session';

const t = messages.stockReinstatement;

const renderDialog = (options: Parameters<typeof reinstatementStub>[0] = {}) => {
  const onDone = vi.fn();
  renderWithProviders(
    <SessionProvider>
      <ReinstatementDialog decisionId={3101} onClose={vi.fn()} onDone={onDone} />
    </SessionProvider>,
    {
      session: null,
      fetch: reinstatementStub(options),
    },
  );

  return { user: userEvent.setup(), onDone };
};

describe('ReinstatementDialog', () => {
  it('해제할 보류가 없으면 이동 위치를 내놓지 않는다', async () => {
    const { user } = renderDialog({ noOpenHolds: true });

    await waitFor(() =>
      expect(requestsSent().some((r) => r.url.includes('/quality/lot-holds'))).toBe(true),
    );
    await user.click(await screen.findByLabelText(t.fields.targetWarehouse));
    expect(screen.queryByRole('option', { name: /WH-FG/ })).not.toBeInTheDocument();
    expect(screen.queryByText(t.form.noTargetWarehouse)).toBeNull();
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

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const posts = requestsSent().filter((request) => request.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(new URL(posts[0]?.url ?? 'http://api.test').pathname).toBe(
      '/logistics/stock-reinstatements',
    );
  });
});
