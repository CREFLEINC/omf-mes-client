import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ResultPane } from './result-pane';
import { toCreatedRequestView } from './types';

const t = messages.materialIssueRequest;

describe('ResultPane', () => {
  it('발행 액션을 이름이 있는 구획으로 구분한다', () => {
    render(
      <ResultPane publishBlockReason={null} banner={null} created={null} onPublish={vi.fn()} />,
    );

    expect(screen.getByRole('region', { name: t.panes.result })).toBeInTheDocument();
  });

  it('잠긴 사유를 보이는 DOM 텍스트로 낸다 — 잠긴 버튼은 포커스를 받지 못한다', () => {
    render(
      <ResultPane
        publishBlockReason={t.actionReasons.noWorkOrder}
        banner={null}
        created={null}
        onPublish={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', { name: t.actions.publish });

    expect(button).toBeDisabled();
    expect(screen.getByText(t.actionReasons.noWorkOrder)).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-describedby');
  });

  it('막힌 곳이 없으면 열린다', () => {
    render(
      <ResultPane publishBlockReason={null} banner={null} created={null} onPublish={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: t.actions.publish })).toBeEnabled();
  });

  it('결과 카드가 요청번호·상태 글자·품목 건수를 그대로 보인다', () => {
    render(
      <ResultPane
        publishBlockReason={t.actionReasons.alreadyPublished}
        banner={null}
        created={{
          requests: [
            {
              issueRequestNo: 'SAMPLE-MIR-0003',
              statusLabel: 'SAMPLE_MIR_S_A',
              sourceWarehouseName: null,
              lineCount: 1,
            },
          ],
          overridden: false,
          packageNotes: [],
        }}
        onPublish={vi.fn()}
      />,
    );

    expect(screen.getByText(t.result.title)).toBeInTheDocument();
    expect(screen.getByText(/SAMPLE-MIR-0003/)).toBeInTheDocument();
    expect(screen.getByText(/SAMPLE_MIR_S_A/)).toBeInTheDocument();
  });

  it('소포장 단위로 맞춘 줄이 있으면 결과에 안내를 보인다', () => {
    const view = toCreatedRequestView(
      {
        materialIssueRequest: {} as never,
        lines: [
          {
            itemName: '원자재 A',
            itemCode: 'A',
            uomCode: 'EA',
            requestedQty: 300,
            requiredQty: 250,
            packageQty: 100,
          },
          {
            itemName: '원자재 B',
            itemCode: 'B',
            uomCode: 'EA',
            requestedQty: 7,
            requiredQty: null,
            packageQty: null,
          },
        ] as never,
        requests: [],
      } as never,
      {},
    );

    render(
      <ResultPane publishBlockReason={null} banner={null} created={view} onPublish={vi.fn()} />,
    );

    const note = messages.packageFit.requested('원자재 A', '300', '250', '100', 'EA');
    expect(screen.getByText('원자재 A')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: note })).toBeInTheDocument();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    expect(view.packageNotes).toHaveLength(1);
  });

  it('발행 전에는 결과 카드가 없다', () => {
    render(
      <ResultPane publishBlockReason={null} banner={null} created={null} onPublish={vi.fn()} />,
    );

    expect(screen.queryByText(t.result.title)).not.toBeInTheDocument();
  });
});
