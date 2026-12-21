import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toRequestProgressView } from './approval-progress';
import {
  ApprovalProgressPane,
  NO_BREAK_SPACE,
  toVisibleLine,
  type ApprovalProgressPaneProps,
  type ApprovalProgressState,
} from './approval-progress-pane';
import { approvalRequestDetail } from './fixtures';
import { ApiRequestError } from '../../patterns/request';

const t = messages.documentProgress;

const readyState = (
  overrides: Partial<Parameters<typeof approvalRequestDetail>[0]> = {},
  approvedCodes: readonly string[] = [],
): ApprovalProgressState => ({
  kind: 'ready',
  view: toRequestProgressView(approvalRequestDetail(overrides), [], approvedCodes),
});

const httpError = (status: number, message?: string): unknown =>
  new ApiRequestError({ kind: 'http', status, ...(message === undefined ? {} : { message }) });

const renderPane = (overrides: Partial<ApprovalProgressPaneProps> = {}) => {
  const props: ApprovalProgressPaneProps = {
    state: readyState(),
    onRetry: vi.fn(),
    ...overrides,
  };

  return { ...render(<ApprovalProgressPane {...props} />), props };
};

describe('NO_BREAK_SPACE — 사본 체크리스트 6번', () => {
  it('U+00A0이다', () => {
    expect(NO_BREAK_SPACE.codePointAt(0)).toBe(0x00a0);
    expect(NO_BREAK_SPACE).toHaveLength(1);
  });

  it('보통 공백이 아니다', () => {
    expect(NO_BREAK_SPACE).not.toBe(' ');
  });
});

describe('toVisibleLine', () => {
  it('빈 줄에 보이지 않는 글자를 세운다', () => {
    expect(toVisibleLine('')).toBe(NO_BREAK_SPACE);
  });

  it('들여쓴 만큼 앞머리를 바꾼다', () => {
    expect(toVisibleLine('  들여쓴 줄')).toBe(`${NO_BREAK_SPACE.repeat(2)}들여쓴 줄`);
  });

  it('줄 가운데 공백은 그대로 둔다', () => {
    expect(toVisibleLine('앞 뒤')).toBe('앞 뒤');
  });
});

describe('ApprovalProgressPane — 다섯 갈래 · C4-3 · C4-4', () => {
  it('요청이 없으면 그 사실을 말한다', () => {
    renderPane({ state: { kind: 'notSubmitted' } });

    expect(screen.getByText(t.approval.notSubmittedTitle)).toBeInTheDocument();
  });

  it('조회할 수 없는 값이면 요청 없음과 다른 문면이 선다', () => {
    renderPane({ state: { kind: 'unusable' } });

    expect(screen.getByText(t.approval.unusableTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.approval.notSubmittedTitle)).not.toBeInTheDocument();
  });

  it('부르는 동안 뼈대가 선다', () => {
    renderPane({ state: { kind: 'loading' } });

    expect(screen.getByRole('status', { name: t.loading.approval })).toBeInTheDocument();
  });

  it('403이면 권한 문면이 서고 다시 시도가 없다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(403) } });

    expect(screen.getByText(t.approval.forbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('404면 없음 문면이 서고 다시 시도가 있다', async () => {
    const user = userEvent.setup();
    const { props } = renderPane({ state: { kind: 'failed', error: httpError(404) } });

    expect(screen.getByText(t.approval.notFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it('그 밖의 실패는 서버 문구를 그대로 낸다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(500, '서버가 응답하지 않았습니다') } });

    expect(screen.getByText(t.approval.loadFailedTitle)).toBeInTheDocument();
    expect(screen.getByText('서버가 응답하지 않았습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
  });

  it('실패 안내에 덧붙인 설명 줄이 없다', () => {
    const { container } = renderPane({ state: { kind: 'failed', error: httpError(500) } });

    expect(container.querySelector('p.field-note')).toBeNull();
  });
});

describe('ApprovalProgressPane — 단계 그림 · C4-5', () => {
  it('노드가 응답의 단계 번호다', () => {
    renderPane();

    for (const stepNo of ['11', '12', '13']) {
      expect(screen.getByText(stepNo)).toBeInTheDocument();
    }
  });

  it('배열 인덱스로 다시 매긴 번호가 없다', () => {
    renderPane();

    for (const wrong of ['1', '2', '3']) {
      expect(screen.queryByText(wrong)).not.toBeInTheDocument();
    }
  });

  it('결재 결과를 코드 대신 이름으로 보여 준다', () => {
    renderPane();

    expect(
      screen.getByText(messages.approvalInbox.requestStatusNames.APPROVED ?? ''),
    ).toBeInTheDocument();
    expect(screen.queryByText('APPROVED')).not.toBeInTheDocument();
  });

  it('결재 전 단계가 무엇을 기다리는지 글자로 말한다', () => {
    renderPane();

    expect(screen.getByText(t.approval.waitingCurrent)).toBeInTheDocument();
    expect(screen.getByText(t.approval.waitingPending)).toBeInTheDocument();
  });

  it('승인자 이름이 비면 번호가 아니라 사실을 낸다', () => {
    const { container } = renderPane();

    expect(screen.getByText(t.values.unknownApprover)).toBeInTheDocument();
    expect(container.textContent ?? '').not.toContain('9603');
  });

  it('단계가 없으면 그 사실을 말한다', () => {
    renderPane({
      state: { kind: 'ready', view: toRequestProgressView(approvalRequestDetail({}, []), []) },
    });

    expect(screen.getByText(t.approval.noSteps)).toBeInTheDocument();
  });
});

describe('ApprovalProgressPane — 요청 정보와 사유 전문', () => {
  it('업무 번호를 그대로 내고 내부 번호를 내지 않는다', () => {
    const { container } = renderPane();

    expect(screen.getByText('SYN-AP-2026-0001')).toBeInTheDocument();
    expect(container.textContent ?? '').not.toContain('9501');
  });

  it('사유가 줄째 보인다', () => {
    renderPane();

    const pane = screen.getByRole('group', { name: t.approval.reasonPane });

    expect(pane.textContent).toContain('수량 오기입으로 취소합니다');
    expect(pane.textContent).toContain('실사 차이표 대조 완료');
  });

  it('승인 유형과 상태를 코드 대신 이름으로 보여 준다', () => {
    renderPane({
      state: readyState({ approvalTypeCode: 'GOODS_ISSUE_CANCEL', statusCode: 'PENDING' }),
    });

    expect(screen.getByText('출고 취소')).toBeInTheDocument();
    expect(screen.getByText('결재 대기')).toBeInTheDocument();
    expect(screen.queryByText('GOODS_ISSUE_CANCEL')).not.toBeInTheDocument();
    expect(screen.queryByText('PENDING')).not.toBeInTheDocument();
  });

  it('이름을 모르는 상태 코드는 그대로 보여 준다', () => {
    renderPane();

    expect(screen.getByText('SYN_APPROVAL_IN_PROGRESS')).toBeInTheDocument();
  });

  it('위치가 서버가 준 두 수로 보인다', () => {
    renderPane();

    expect(screen.getByText(t.approval.position(2, 3))).toBeInTheDocument();
  });
});

describe('ApprovalProgressPane — 승인 상태가 안내를 가른다 · C4-6', () => {
  it('승인이면 승인 완료 문면이 선다', () => {
    renderPane({ state: readyState({ statusCode: 'APPROVED' }, ['APPROVED']) });

    expect(screen.getByText(t.approval.approvedNote)).toBeInTheDocument();
  });

  it('결재 대기면 승인 완료 문면이 서지 않는다', () => {
    renderPane({ state: readyState({ statusCode: 'PENDING' }, ['APPROVED']) });

    expect(screen.queryByText(t.approval.approvedNote)).not.toBeInTheDocument();
  });

  it('승인 판정을 미룬다는 안내가 없다', () => {
    renderPane({ state: readyState({ statusCode: 'PENDING' }, ['APPROVED']) });

    expect(screen.queryByText(/확인하지 못했습니다/u)).not.toBeInTheDocument();
  });

  it('다시 눌러야 한다는 안내 줄이 없다', () => {
    renderPane();

    expect(screen.queryByText(/다시 눌러야/u)).not.toBeInTheDocument();
  });
});
