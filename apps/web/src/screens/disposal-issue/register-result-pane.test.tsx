import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { INTERNAL_IDS } from './fixtures';
import {
  RegisterResultPane,
  type CreatedIssueSummary,
  type RegisterResultPaneProps,
  type SubmitOutcome,
} from './register-result-pane';

const t = messages.disposalIssue;

const ISSUE: CreatedIssueSummary = {
  goodsIssueNo: 'GI-2026-950004',
  statusCode: 'SAMPLE_GI_STATUS_A',
  lines: [
    {
      ordinal: 1,
      item: 'SAMPLE-ITEM-01 · 합성 자재 가',
      lot: 'SAMPLE-LOT-0001',
      qty: '10 SAMPLE-UOM-EA',
    },
  ],
};

const renderPane = (outcome: SubmitOutcome, overrides: Partial<RegisterResultPaneProps> = {}) =>
  render(<RegisterResultPane outcome={outcome} onOpenIssue={vi.fn()} {...overrides} />);

describe('RegisterResultPane — 갈래별 문장', () => {
  it('상신까지 끝나면 올렸다고 말한다', () => {
    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.getByText(t.result.submittedTitle('GI-2026-950004'))).toBeInTheDocument();
    expect(screen.getByText(t.result.submittedDescription)).toBeInTheDocument();
  });

  it('상신 중에는 만들었다고만 말한다', () => {
    renderPane({ kind: 'submitting', issue: ISSUE });

    expect(screen.getByText(t.result.createdTitle('GI-2026-950004'))).toBeInTheDocument();
    expect(screen.getByText(t.result.submitting)).toBeInTheDocument();
  });

  it('전표만 만들어졌으면 그 사실과 전표 번호를 함께 말한다', () => {
    renderPane({ kind: 'partial', issue: ISSUE });

    expect(screen.getByText(t.result.partialTitle('GI-2026-950004'))).toBeInTheDocument();
    expect(screen.getByText(t.result.partialDescription)).toBeInTheDocument();
    expect(screen.getByText(t.result.notSubmittedYet)).toBeInTheDocument();
  });

  it('부분 실패만 경고로 서고 성공은 그렇지 않다', () => {
    const { unmount } = renderPane({ kind: 'partial', issue: ISSUE });

    expect(screen.getByRole('alert')).toBeInTheDocument();
    unmount();

    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('상신이 끝났으면 미상신이라 말하지 않는다', () => {
    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.queryByText(t.result.notSubmittedYet)).not.toBeInTheDocument();
  });
});

describe('RegisterResultPane — 확인한 것만 말한다', () => {
  it('상태 라벨이 만들 때의 값임을 밝히고 지금 상태라고 적지 않는다', () => {
    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.getByText(t.result.createdStatusCode)).toBeVisible();
    expect(screen.getByText(ISSUE.statusCode)).toBeVisible();
    expect(screen.queryByText(t.result.statusCode)).not.toBeInTheDocument();
  });

  it('서버가 준 상태 코드와 라인을 그대로 낸다', () => {
    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.getByText('SAMPLE_GI_STATUS_A')).toBeInTheDocument();
    expect(screen.getByText(t.result.lineCount(1))).toBeInTheDocument();
    expect(
      screen.getByText(
        t.result.linePair('SAMPLE-ITEM-01 · 합성 자재 가', 'SAMPLE-LOT-0001', '10 SAMPLE-UOM-EA'),
      ),
    ).toBeInTheDocument();
  });

  it('승인 요청 번호 대신 어디서 보는지 가리킨다', () => {
    renderPane({ kind: 'submitted', issue: ISSUE });

    expect(screen.getByText(t.result.submittedNoRequestNo)).toBeInTheDocument();
  });

  it('업무 번호는 보이고 내부 번호는 보이지 않는다', () => {
    const { container } = renderPane({ kind: 'partial', issue: ISSUE });

    expect(screen.getByText('GI-2026-950004')).toBeInTheDocument();

    const text = container.textContent ?? '';

    for (const id of INTERNAL_IDS) expect(text).not.toContain(id);
  });

  it.each(['차감됐', '차감했', '차감되었'])('재고가 %s다고 지난 일로 말하지 않는다', (past) => {
    const { container } = renderPane({ kind: 'submitted', issue: ISSUE });

    expect(container.textContent ?? '').not.toContain(past);
  });
});

describe('RegisterResultPane — 이어서 다루는 길', () => {
  it('세 갈래 모두에서 이 품의를 열 수 있다', async () => {
    const onOpenIssue = vi.fn();
    const user = userEvent.setup();

    for (const kind of ['submitting', 'submitted', 'partial'] as const) {
      const { unmount } = renderPane({ kind, issue: ISSUE }, { onOpenIssue });

      await user.click(screen.getByRole('button', { name: t.actions.openIssue }));
      unmount();
    }

    expect(onOpenIssue).toHaveBeenCalledTimes(3);
  });
});
