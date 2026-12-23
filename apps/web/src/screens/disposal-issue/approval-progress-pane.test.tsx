import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { toRequestProgressView, type RequestProgressView } from './approval-progress';
import {
  ApprovalProgressPane,
  NO_BREAK_SPACE,
  toVisibleLine,
  type ApprovalProgressPaneProps,
} from './approval-progress-pane';
import { approvalRequestDetailFixture, INTERNAL_IDS, SAMPLE_APPROVED_STATUS } from './fixtures';
import { ApiRequestError } from '../../patterns/request';

const t = messages.disposalIssue;

const view = (approvedCodes: readonly string[] = []): RequestProgressView =>
  toRequestProgressView(approvalRequestDetailFixture, [], approvedCodes);

const baseProps = (
  overrides: Partial<ApprovalProgressPaneProps> = {},
): ApprovalProgressPaneProps => ({
  state: { kind: 'ready', view: view() },
  isJudgePending: true,
  isIssueClosed: false,
  onRetry: vi.fn(),
  ...overrides,
});

const renderPane = (overrides: Partial<ApprovalProgressPaneProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<ApprovalProgressPane {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const httpError = (status: number): ApiRequestError =>
  new ApiRequestError({ kind: 'http', status, message: '' });

describe('ApprovalProgressPane — 다섯 갈래', () => {
  it('구획이 늘 이름을 갖는다', () => {
    renderPane();

    expect(screen.getByRole('group', { name: t.progress.label })).toBeInTheDocument();
  });

  it('미상신이면 그 사실을 밝힌다', () => {
    renderPane({ state: { kind: 'notSubmitted' } });

    expect(screen.getByText(t.progress.notSubmittedTitle)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('쓸 수 없는 값이면 미상신과 다른 안내를 낸다', () => {
    renderPane({ state: { kind: 'unusable' } });

    expect(screen.getByText(t.progress.unusableTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.progress.notSubmittedTitle)).not.toBeInTheDocument();
    expect(t.progress.unusableTitle).not.toBe(t.progress.notSubmittedTitle);
  });

  it('부르는 중에는 뼈대가 선다', () => {
    renderPane({ state: { kind: 'loading' } });

    expect(screen.getByRole('status', { name: t.loading.approvalRequest })).toBeInTheDocument();
  });

  it('읽었으면 요청 정보와 단계를 낸다', () => {
    renderPane();

    expect(screen.getByText('AP-2026-800001')).toBeInTheDocument();
    expect(
      screen.getByText(messages.approvalInbox.approvalTypeNames.GOODS_ISSUE_DISPOSAL ?? ''),
    ).toBeInTheDocument();
    expect(screen.getByText('합성 상신자 가')).toBeInTheDocument();
    expect(screen.getByText('2026-08-08 12:35')).toBeInTheDocument();
    expect(screen.getByText(t.progress.position(4, 4))).toBeInTheDocument();
  });
});

describe('ApprovalProgressPane — 못 읽었을 때', () => {
  it('구획 안에서만 말하고 못 읽어도 달라지는 것이 없음을 밝힌다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(500) } });

    const pane = screen.getByRole('group', { name: t.progress.label });

    expect(within(pane).getByText(t.progress.loadFailedTitle)).toBeInTheDocument();
    expect(within(pane).getByText(t.progress.loadFailedNote)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('403에는 다시 시도가 없다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(403) } });

    expect(screen.getByText(t.progress.forbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('403이 아니면 다시 시도가 있고 눌리면 다시 부른다', async () => {
    const { onRetry, user } = renderPane({ state: { kind: 'failed', error: httpError(404) } });

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('404는 그 밖의 실패와 다른 안내를 낸다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(404) } });

    expect(screen.getByText(t.progress.notFoundTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.progress.loadFailedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.progress.forbiddenTitle)).not.toBeInTheDocument();
  });

  it('그 밖의 실패는 일반 안내를 낸다', () => {
    renderPane({ state: { kind: 'failed', error: httpError(500) } });

    expect(screen.getByText(t.progress.loadFailedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.progress.notFoundTitle)).not.toBeInTheDocument();
  });

  it('세 갈래의 안내가 서로 다르다', () => {
    expect(
      new Set([t.progress.forbiddenTitle, t.progress.notFoundTitle, t.progress.loadFailedTitle])
        .size,
    ).toBe(3);
  });
});

describe('ApprovalProgressPane — 단계 표기', () => {
  it('노드에 서버가 준 단계 번호가 선다', () => {
    renderPane();

    const list = screen.getByRole('list');

    expect(within(list).getByText('1')).toBeInTheDocument();
    expect(within(list).getByText('4')).toBeInTheDocument();
  });

  it('결재 결과와 대기 상태가 보이는 글자로 선다', () => {
    renderPane();

    expect(
      screen.getByText(messages.approvalInbox.requestStatusNames.APPROVED ?? ''),
    ).toBeInTheDocument();
    expect(screen.getByText('2026-08-08 13:02')).toBeInTheDocument();
    expect(screen.getByText('합성 결재 의견')).toBeInTheDocument();
    expect(screen.getByText(t.progress.waitingCurrent)).toBeInTheDocument();
  });

  it('승인자 이름이 없으면 그 사실을 적고 번호를 내지 않는다', () => {
    const { container } = renderPane();

    expect(screen.getByText(t.values.unknownApprover)).toBeInTheDocument();

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('내 차례·내 단계 표기를 내지 않는다', () => {
    const { container } = renderPane();

    expect(container.textContent ?? '').not.toContain('내 차례');
    expect(container.textContent ?? '').not.toContain('내 단계');
  });

  it('단계가 없으면 그 사실을 적는다', () => {
    renderPane({
      state: {
        kind: 'ready',
        view: { ...view(), steps: [] },
      },
    });

    expect(screen.getByText(t.progress.noSteps)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

describe('ApprovalProgressPane — 사유 전문', () => {
  it('사유를 줄 단위로 낸다', () => {
    renderPane();

    const reason = screen.getByRole('group', { name: t.progress.reasonPane });

    expect(reason.querySelectorAll('p')).toHaveLength(3);
    expect(within(reason).getByText('합성 폐기 사유 첫 줄')).toBeInTheDocument();
    expect(within(reason).getByText('둘째 문단 — 근거를 적는 자리')).toBeInTheDocument();
  });

  it('줄바꿈 없는 공백이 정말 U+00A0이다 — 보통 공백이 아니다', () => {
    expect(NO_BREAK_SPACE).toBe('\u00a0');
    expect(NO_BREAK_SPACE).not.toBe(' ');
    expect(NO_BREAK_SPACE.codePointAt(0)).toBe(0x00a0);
  });

  it('빈 줄과 들여쓰기가 보이는 글자로 남는다', () => {
    expect(toVisibleLine('')).toBe(NO_BREAK_SPACE);
    expect(toVisibleLine('  들여쓴 줄')).toBe(`${NO_BREAK_SPACE.repeat(2)}들여쓴 줄`);
    expect(toVisibleLine('보통 줄')).toBe('보통 줄');
  });

  it('줄 가운데 공백은 그대로 둔다', () => {
    expect(toVisibleLine('앞  뒤')).toBe('앞  뒤');
  });
});

describe('ApprovalProgressPane — 승인 뒤에 남은 일', () => {
  it('자리표시가 비어 있으면 아무 안내도 내지 않는다', () => {
    renderPane({ isJudgePending: true });

    expect(screen.queryByText(/판정하지 못/)).not.toBeInTheDocument();
    expect(screen.queryByText(/재고를 차감하지 않습니다/)).not.toBeInTheDocument();
    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it('자리표시를 채우면 승인 뒤 안내가 선다', () => {
    renderPane({
      state: { kind: 'ready', view: view([SAMPLE_APPROVED_STATUS]) },
      isJudgePending: false,
    });

    expect(screen.getByText(t.progress.approvedNotPostedNote)).toBeInTheDocument();
  });

  it('이미 전기됐으면 승인 뒤 안내를 내지 않는다', () => {
    renderPane({
      state: { kind: 'ready', view: view([SAMPLE_APPROVED_STATUS]) },
      isJudgePending: false,
      isIssueClosed: true,
    });

    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it('취소 결재가 승인된 것이면 안내를 내지 않는다', () => {
    renderPane({
      state: {
        kind: 'ready',
        view: { ...view([SAMPLE_APPROVED_STATUS]), approvalTypeCode: 'GOODS_ISSUE_CANCEL' },
      },
      isJudgePending: false,
    });

    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it('승인 상태가 아니면 안내를 내지 않는다', () => {
    renderPane({
      state: { kind: 'ready', view: view(['SAMPLE_AP_STATUS_OTHER']) },
      isJudgePending: false,
    });

    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it('미상신에는 승인 뒤 안내가 서지 않는다', () => {
    renderPane({ state: { kind: 'notSubmitted' }, isJudgePending: false });

    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });
});
