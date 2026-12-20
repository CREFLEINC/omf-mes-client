import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';

import { WebActions } from './web-actions';

const t = messages.pqcInspectionRegister.web.actions;
const tChange = messages.oqcInspection.result.judgmentChange;
const tDialog = messages.judgmentConfirm;

const renderActions = (needsChangeReason: boolean, askSignal = 0) => {
  const confirmed: string[] = [];
  const view = renderWithProviders(
    <WebActions
      isConfirmed={false}
      confirmInfo={{
        inspectionRequestNo: 'IR-PQC-0001',
        judgmentCode: 'ACCEPTED',
        judgmentLabel: '합격',
        quantities: { accepted: '5', rejected: '0', held: '0' },
      }}
      lockedReason={null}
      showLockedNote
      confirmBlockedReason={null}
      isSending={false}
      askSignal={askSignal}
      needsChangeReason={needsChangeReason}
      onConfirm={(reason) => confirmed.push(reason)}
    />,
    { fetch: createStubFetch([{ match: () => true, respond: () => jsonResponse({}) }]) },
  );
  return { confirmed, view };
};

describe('PQC 판정 확정 — XRF 초과인데 합격이면 판정 변경 사유', () => {
  it('사유가 필요하면 확정 창에 사유 칸이 서고, 비어 있으면 확정할 수 없다', async () => {
    const user = userEvent.setup();
    const { confirmed } = renderActions(true);

    await user.click(screen.getByRole('button', { name: t.confirm }));
    const dialog = within(await screen.findByRole('dialog'));
    const confirm = dialog.getByRole('button', { name: tDialog.confirm });
    expect(confirm).toBeDisabled();

    await user.type(
      dialog.getByRole('textbox', { name: new RegExp(tChange.reason, 'u') }),
      ' 고객 승인 ',
    );
    await user.click(confirm);
    expect(confirmed).toEqual(['고객 승인']);
  });

  it('결과 창 [판정 확정] 신호도 사유가 필요하면 바로 확정하지 않고 확정 창을 연다', async () => {
    const { confirmed } = renderActions(true, 1);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(confirmed).toEqual([]);
  });

  it('사유가 필요 없으면 사유 칸 없이 확정한다', async () => {
    const user = userEvent.setup();
    const { confirmed } = renderActions(false);

    await user.click(screen.getByRole('button', { name: t.confirm }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByRole('textbox')).toBeNull();
    await user.click(dialog.getByRole('button', { name: tDialog.confirm }));
    expect(confirmed).toEqual(['']);
  });
});
