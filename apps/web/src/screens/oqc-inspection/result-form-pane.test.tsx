import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { toCodeOptions } from './code-options';
import { confirmedRound, overallJudgmentCodeValues, waitingRequest } from './fixtures';
import { EMPTY_QUANTITY_DRAFT, type QuantityDraft } from './quantity-draft';
import { ResultFormPane, type ResultFormPaneProps } from './result-form-pane';
import { toInspectionResultRound } from './types';

const t = messages.oqcInspection.result;
const hub = messages.common.inspectionHub;
const confirm = messages.oqcInspection.confirm;

const options = toCodeOptions(overallJudgmentCodeValues);

const MATCHING: QuantityDraft = { accepted: '480', rejected: '15', held: '5' };

const renderPane = (overrides: Partial<ResultFormPaneProps> = {}) => {
  const onSave = vi.fn();
  const props: ResultFormPaneProps = {
    round: null,
    inspectionRequestNo: waitingRequest.inspectionRequestNo,
    inspectedQty: 500,
    draft: EMPTY_QUANTITY_DRAFT,
    onChange: vi.fn(),
    judgmentOptions: options,
    judgment: '',
    onJudgmentChange: vi.fn(),
    acceptanceNumber: null,
    expectedJudgmentLabel: null,
    needsChangeReason: false,
    changeReason: '',
    onChangeReasonChange: vi.fn(),
    onSave,
    isSaving: false,
    isJustSaved: false,
    fieldErrors: {},
    saveError: null,
    onReload: vi.fn(),
    isReinspecting: false,
    onStartReinspection: vi.fn(),
    onCancelReinspection: vi.fn(),
    ...overrides,
  };

  renderWithProviders(<ResultFormPane {...props} />);

  return { onSave, props };
};

describe('ResultFormPane — 판정 폼', () => {
  it('임시 저장을 넘기면 단추가 서고, 누르면 확인 창 없이 바로 저장한다(#284)', async () => {
    const onSaveDraft = vi.fn();
    renderPane({ onSaveDraft, draft: { accepted: '500', rejected: '', held: '' } });

    await userEvent.click(screen.getByRole('button', { name: t.draftSave }));

    expect(onSaveDraft).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ResultFormPane — 재검사 갈래', () => {
  it('재검사를 시작하면 부르는 쪽에 알린다', async () => {
    const onStartReinspection = vi.fn();

    renderPane({ round: toInspectionResultRound(confirmedRound), onStartReinspection });

    await userEvent.click(screen.getByRole('button', { name: t.reinspect }));

    expect(onStartReinspection).toHaveBeenCalledTimes(1);
  });

  it('그만두는 길을 함께 둔다 — 열고 나서 되돌아갈 데가 없으면 갇힌다', async () => {
    const onCancelReinspection = vi.fn();

    renderPane({ round: null, isReinspecting: true, draft: MATCHING, onCancelReinspection });

    await userEvent.click(screen.getByRole('button', { name: t.reinspectCancel }));

    expect(onCancelReinspection).toHaveBeenCalledTimes(1);
  });
});

describe('ResultFormPane — 확인 창', () => {
  it('저장을 누르면 창이 열릴 뿐이고 쓰기는 창의 버튼에서 나간다', async () => {
    const { onSave } = renderPane({ draft: MATCHING, judgment: 'ACCEPTED' });

    await userEvent.click(screen.getByRole('button', { name: t.save }));

    const dialog = screen.getByRole('dialog');

    const jc = messages.judgmentConfirm;
    expect(within(dialog).getByText(jc.question)).toBeInTheDocument();
    expect(within(dialog).getByText(waitingRequest.inspectionRequestNo)).toBeInTheDocument();
    expect(within(dialog).getByTitle('합격')).toHaveTextContent('합격');
    expect(within(dialog).getByText(jc.lotState.release)).toBeInTheDocument();
    expect(within(dialog).getByText(confirm.applyPicking)).toBeInTheDocument();
    expect(within(dialog).getByText(jc.irreversible)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: confirm.confirm }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(String(onSave.mock.calls[0]?.[0])).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('취소하면 창이 닫히고 아무것도 나가지 않는다', async () => {
    const { onSave } = renderPane({ draft: MATCHING, judgment: 'ACCEPTED' });

    await userEvent.click(screen.getByRole('button', { name: t.save }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: messages.judgmentConfirm.back,
      }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});
