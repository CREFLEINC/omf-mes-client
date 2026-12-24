import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FIRST_LINE_OF_MULTILINE_REASON, requestFixtures, requestRowFixtures } from './fixtures';
import { toPageView } from './pagination';
import { RequestListPane } from './request-list-pane';
import type { RequestRow } from './types';

const t = messages.approvalInbox;

interface RenderOptions {
  rows?: RequestRow[];
  isLoading?: boolean;
  meta?: { page: number; size: number; total: number };
  selectedRequestId?: number | null;
  loadError?: ReactNode;
}

const renderPane = ({
  rows = requestRowFixtures,
  isLoading = false,
  meta = { page: 1, size: 20, total: rows.length },
  selectedRequestId = null,
  loadError = null,
}: RenderOptions = {}) => {
  const onSelect = vi.fn();
  const onChangePage = vi.fn();

  const result = render(
    <RequestListPane
      rows={rows}
      isLoading={isLoading}
      pageView={toPageView(meta)}
      pageMeta={meta}
      onChangePage={onChangePage}
      onChangeSize={vi.fn()}
      selectedRequestId={selectedRequestId}
      onSelect={onSelect}
      loadError={loadError}
    />,
  );

  return { ...result, onSelect, onChangePage, user: userEvent.setup() };
};

describe('RequestListPane — 확정된 여섯 열', () => {
  it('대상 표시명을 목록에 내지 않는다 — 대상은 상세 구획 소관이다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(text).toContain('폐기 출고');

    for (const request of requestFixtures) {
      if (request.target.displayName !== '') expect(text).not.toContain(request.target.displayName);
    }
  });
});

describe('RequestListPane — 보이는 값', () => {
  it('내부 번호를 어느 칸에도 내지 않는다', () => {
    const { container } = renderPane();
    const text = container.textContent ?? '';

    expect(text).toContain('합성 상신자1');
    expect(text).toContain('SYNTH-REQ-001');

    for (const request of requestFixtures) {
      expect(text).not.toContain(String(request.approvalRequestId));
      expect(text).not.toContain(String(request.requestedBy));
      expect(text).not.toContain(String(request.target.targetId));
    }
  });
});

describe('RequestListPane — 고르기', () => {
  it('줄 아무 곳이나 누르면 그 요청을 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText('SYNTH-REQ-001'));

    expect(onSelect).toHaveBeenCalledWith(9001);
  });

  it('사유 칸을 눌러도 그 요청을 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText(FIRST_LINE_OF_MULTILINE_REASON));

    expect(onSelect).toHaveBeenCalledWith(9001);
  });
});

describe('RequestListPane — 빈 상태', () => {
  it('쪽 밖은 결과 없음과 다른 안내다', async () => {
    const { onChangePage, user } = renderPane({
      rows: [],
      meta: { page: 9, size: 20, total: 45 },
    });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));
    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
