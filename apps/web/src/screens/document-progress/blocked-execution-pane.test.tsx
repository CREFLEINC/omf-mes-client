import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BlockedExecutionPane } from './blocked-execution-pane';
import { documentTypeName } from './document-types';
import { documentSuccessor, documentSuccessorFixtures } from './fixtures';

const t = messages.documentProgress;

const renderPane = (successors = documentSuccessorFixtures) =>
  render(<BlockedExecutionPane successors={successors} />);

describe('BlockedExecutionPane — 승인은 유효하다 · C4-13', () => {
  it('승인은 유효하지만 지금은 실행할 수 없다고 말한다', () => {
    renderPane();

    expect(screen.getByText(t.blockedExecution.title)).toBeInTheDocument();
    expect(screen.getByText(t.blockedExecution.description)).toBeInTheDocument();
  });

  it('승인을 기다리는 사이 후속이 생겼다고 말한다', () => {
    renderPane();

    expect(screen.getByText(t.blockedExecution.description)).toBeInTheDocument();
  });

  it('새 요청을 다시 올리라고 권하지 않는다', () => {
    const { container } = renderPane();

    const text = container.textContent ?? '';

    for (const forbidden of ['다시 요청', '다시 올리', '재요청', '새로 요청']) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('취소 요청 쪽 후속 문면과 다른 문자열이다', () => {
    expect(t.blockedExecution.title).not.toBe(t.cancelRequest.successorBlocked);
    expect(t.cancelRequest.successorBlocked).not.toContain('승인');
    expect(t.blockedExecution.title).toContain('승인');
  });
});

describe('BlockedExecutionPane — 걸린 후속을 보인다', () => {
  it('다시 부른 후속의 문서번호가 보인다', () => {
    renderPane();

    for (const successor of documentSuccessorFixtures) {
      expect(
        screen.getByText(
          t.blockedExecution.successorLine(
            successor.successorNo,
            documentTypeName(successor.successorTypeCode),
          ),
        ),
      ).toBeInTheDocument();
    }
  });

  it('넘겨받은 배열만 보인다', () => {
    renderPane([documentSuccessor({ successorId: 9109, successorNo: 'SYN-GI-2026-0109' })]);

    expect(screen.getByText(/SYN-GI-2026-0109/)).toBeInTheDocument();
    expect(screen.queryByText(/SYN-GI-2026-0101/)).not.toBeInTheDocument();
  });

  it('후속의 내부 번호가 화면에 나오지 않는다', () => {
    const { container } = renderPane();

    expect(container.textContent ?? '').not.toContain('9101');
  });

  it('다시 부른 목록이 비면 그 사실을 말한다', () => {
    renderPane([]);

    expect(screen.getByText(t.blockedExecution.successorsEmpty)).toBeInTheDocument();
    expect(screen.queryByText(t.blockedExecution.successorsLabel)).not.toBeInTheDocument();
  });

  it('값이 있으면 어긋남 문면이 서지 않는다', () => {
    renderPane();

    expect(screen.getByText(t.blockedExecution.successorsLabel)).toBeInTheDocument();
    expect(screen.queryByText(t.blockedExecution.successorsEmpty)).not.toBeInTheDocument();
  });
});
