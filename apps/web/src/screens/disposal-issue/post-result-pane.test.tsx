import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PostResultPane, type PostedIssueSummary } from './post-result-pane';

const t = messages.disposalIssue;

const POSTED: PostedIssueSummary = {
  goodsIssueNo: 'GI-2026-950001',
  statusCode: 'SAMPLE_GI_STATUS_A',
  erpMessageQueued: true,
};

const renderPane = (overrides: Partial<PostedIssueSummary> = {}): HTMLElement => {
  render(<PostResultPane issue={{ ...POSTED, ...overrides }} />);

  return screen.getByRole('region', { name: t.result.postLabel });
};

describe('PostResultPane — 서버가 되돌려 준 것만 말한다', () => {
  it('전표 번호와 함께 처리했다고 말한다', () => {
    const pane = renderPane();

    expect(within(pane).getByText(t.result.postedTitle('GI-2026-950001'))).toBeVisible();
  });

  it('상태 코드를 서버 값 그대로 낸다', () => {
    const pane = renderPane({ statusCode: 'SAMPLE_GI_STATUS_Z' });

    expect(within(pane).getByText('SAMPLE_GI_STATUS_Z')).toBeVisible();
  });

  it('ERP는 적재로 적고 전송으로 적지 않는다', () => {
    const pane = renderPane({ erpMessageQueued: true });

    expect(within(pane).getByText(t.values.erpQueued)).toBeVisible();
    expect(pane.textContent ?? '').not.toContain('전송');
  });

  it('적재되지 않았으면 그대로 적는다', () => {
    const pane = renderPane({ erpMessageQueued: false });

    expect(within(pane).getByText(t.values.erpNotQueued)).toBeVisible();
  });

  it('값이 오지 않았으면 모른다고 적는다', () => {
    const pane = renderPane({ erpMessageQueued: null });

    expect(within(pane).getByText(t.values.erpUnknown)).toBeVisible();
    expect(within(pane).queryByText(t.values.erpNotQueued)).not.toBeInTheDocument();
  });

  it('줄 수를 세지 않고 어디서 확인하는지 적는다', () => {
    const pane = renderPane();

    expect(within(pane).getByText(t.result.postedNoLines)).toBeVisible();
    expect(within(pane).queryByText(t.result.lineCount(2))).not.toBeInTheDocument();
  });

  it('내부 번호를 내지 않는다', () => {
    const pane = renderPane();

    expect(pane.textContent ?? '').toContain('GI-2026-950001');
    expect(pane.textContent ?? '').not.toContain('9501');
  });
});
