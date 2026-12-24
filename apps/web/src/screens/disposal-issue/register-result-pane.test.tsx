import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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
