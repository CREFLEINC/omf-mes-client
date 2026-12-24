import { messages } from '@omf-mes/i18n';
import type { SelectItems } from '@crefle/web-ui';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { countWorkOrderCloseTodos, WorkOrderCloseTodoPane } from './close-todo-pane';
import type { WorkOrderCloseBlocker } from './close-readiness';
import type { WorkOrderCloseOpenSessionView } from './queries';

const t = messages.workOrderClose.todo;
const input = messages.workOrderClose.input;
const sessions = messages.workOrderClose.status.sessions;
const reasonOptions: SelectItems = [
  { value: 'reason-second', label: 'Synthetic second reason' },
  { value: 'reason-first', label: 'Synthetic first reason' },
];

const renderPane = (props: Partial<React.ComponentProps<typeof WorkOrderCloseTodoPane>> = {}) => {
  const callbacks = {
    onRemainderDispositionChange: vi.fn(),
    onVarianceReasonCodeChange: vi.fn(),
    onRemarksChange: vi.fn(),
  };
  render(
    <WorkOrderCloseTodoPane
      state={{
        kind: 'RESOLVED',
        blockers: ['REMAINDER_DISPOSITION_REQUIRED', 'VARIANCE_REASON_REQUIRED'],
      }}
      completionJudgment="UNDER"
      draft={{ remainderDisposition: null, varianceReasonCode: '', remarks: '' }}
      reasonOptions={reasonOptions}
      reasonPrefill={null}
      {...callbacks}
      {...props}
    />,
  );
  return callbacks;
};

const todoRows = (): HTMLElement[] =>
  within(screen.getByRole('region', { name: t.pane }))
    .getAllByRole('listitem')
    .filter((item) => item.classList.contains('work-order-close-todo-row'));

const rowTitles = (): string[] =>
  todoRows().map(
    (row) =>
      row.querySelector('.work-order-close-todo-title')?.textContent?.replace(' *', '') ?? '',
  );

const session = (overrides: Partial<WorkOrderCloseOpenSessionView> = {}) => ({
  workSessionId: 7,
  terminalCode: 'POP-SYN-7',
  workerName: '합성 작업자',
  workerNo: '900028',
  startedAt: '2026-08-23T09:00:00+07:00',
  statusCode: 'STOPPED',
  ...overrides,
});

describe('countWorkOrderCloseTodos', () => {
  it('지금 상태로 마감할 수 없는 것은 할 일로 세지 않는다', () => {
    const blockers: WorkOrderCloseBlocker[] = [
      'STATUS_NOT_CLOSABLE',
      'OPEN_SESSION',
      'VARIANCE_REASON_REQUIRED',
    ];
    expect(countWorkOrderCloseTodos(blockers)).toBe(2);
    expect(countWorkOrderCloseTodos([])).toBe(0);
  });
});

describe('WorkOrderCloseTodoPane', () => {
  it('판정마다 할 일 줄이 다르다 — 정상은 세션, 초과는 + 사유, 미달은 + 잔량 처리', () => {
    renderPane({ state: { kind: 'RESOLVED', blockers: [] }, completionJudgment: 'NORMAL' });
    expect(rowTitles()).toEqual([t.session.title]);
    cleanup();

    renderPane({
      state: { kind: 'RESOLVED', blockers: ['VARIANCE_REASON_REQUIRED'] },
      completionJudgment: 'OVER',
    });
    expect(rowTitles()).toEqual([t.session.title, input.reason.label]);
    cleanup();

    renderPane();
    expect(rowTitles()).toEqual([t.session.title, input.remainder.legend, input.reason.label]);
  });

  it('남은 일 수를 제목 옆에 적고, 끝낸 줄에는 ✓ 표식을 단다', () => {
    renderPane({
      state: { kind: 'RESOLVED', blockers: ['VARIANCE_REASON_REQUIRED'] },
      draft: { remainderDisposition: 'CARRY_OVER', varianceReasonCode: '', remarks: '' },
    });

    expect(screen.getByRole('status')).toHaveTextContent(t.remaining(1));
    const marks = todoRows().map((row) =>
      row.querySelector('.work-order-close-todo-mark')?.getAttribute('aria-label'),
    );
    expect(marks).toEqual([t.done, t.done, t.pending]);
    expect(screen.getByText(t.session.none)).toBeVisible();
  });

  it('할 일이 모두 끝나면 「모두 끝남」', () => {
    renderPane({
      state: { kind: 'RESOLVED', blockers: [] },
      draft: { remainderDisposition: 'WRITE_OFF', varianceReasonCode: 'reason-first', remarks: '' },
    });

    expect(screen.getByRole('status')).toHaveTextContent(t.allDone);
  });

  it('열린 세션은 세션 줄 안에 단말 · 작업자 · 상태 · 시작을 보이고, 다시 확인 · 강제 종료를 그 줄에서 한다', async () => {
    const user = userEvent.setup();
    const onRecheckSessions = vi.fn();
    const onForceEnd = vi.fn();
    const first = session();
    renderPane({
      state: { kind: 'RESOLVED', blockers: ['OPEN_SESSION'] },
      completionJudgment: 'NORMAL',
      openSessions: [
        first,
        session({
          workSessionId: 8,
          terminalCode: null,
          workerName: null,
          workerNo: null,
          startedAt: '2026-08-23T10:00:00+07:00',
          statusCode: 'RUNNING',
        }),
      ],
      onRecheckSessions,
      onForceEnd,
    });

    const items = within(screen.getByRole('list', { name: sessions.label })).getAllByRole(
      'listitem',
    );
    expect(items[0]).toHaveTextContent('POP-SYN-7');
    expect(items[0]).toHaveTextContent('합성 작업자(900028)');
    expect(items[0]).not.toHaveTextContent(sessions.unknown);
    expect(items[0]).toHaveTextContent(sessions.STOPPED);
    expect(items[0]).toHaveTextContent(t.session.startedAt('2026-08-23 09:00'));
    expect(items[1]?.textContent).toBe(
      `${sessions.unknown}${sessions.RUNNING}${t.session.startedAt('2026-08-23 10:00')}${sessions.forceEnd}`,
    );
    expect(items[1]).toHaveTextContent(sessions.RUNNING);
    expect(
      screen.getByRole('button', { name: sessions.action(messages.workHoldRegister.title) }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: sessions.recheck }));
    expect(onRecheckSessions).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: sessions.forceEndFor('POP-SYN-7') }));
    expect(onForceEnd).toHaveBeenCalledWith(first);
  });

  it('세션 목록을 받지 못했어도 막힘이면 「열린 작업 세션이 있습니다」와 다시 확인', () => {
    renderPane({
      state: { kind: 'RESOLVED', blockers: ['OPEN_SESSION'] },
      completionJudgment: 'NORMAL',
      onRecheckSessions: vi.fn(),
    });

    expect(screen.getByText(t.session.unlisted)).toBeVisible();
    expect(screen.getByRole('button', { name: sessions.recheck })).toBeVisible();
  });

  it('잔량 처리 단추를 누르면 그 값을 넘긴다 — 스스로 값을 갖지 않는다', async () => {
    const callbacks = renderPane();

    const group = screen.getByRole('radiogroup', { name: input.remainder.legend });
    await userEvent
      .setup()
      .click(within(group).getByRole('radio', { name: input.remainder.WRITE_OFF }));

    expect(callbacks.onRemainderDispositionChange).toHaveBeenCalledWith('WRITE_OFF');
    expect(within(group).getByRole('radio', { name: input.remainder.WRITE_OFF })).not.toBeChecked();
  });

  it('이월 옆 ⓘ 는 이월 W/O 가 저절로 생기지 않는다는 것과 어디서 편성할지 적는다', () => {
    renderPane();

    const note = input.remainder.carryOverNote(messages.productionOrder.menuPath);
    expect(
      screen
        .getByRole('radio', { name: input.remainder.CARRY_OVER })
        .closest('.work-order-close-option-info'),
    ).toBe(screen.getByRole('button', { name: note }).closest('.work-order-close-option-info'));
  });

  it('변동 사유는 넘겨받은 차례대로 고르고, 고른 값을 넘긴다', async () => {
    const user = userEvent.setup();
    const callbacks = renderPane({
      draft: { remainderDisposition: null, varianceReasonCode: 'reason-first', remarks: '' },
    });
    const select = screen.getByRole('combobox', { name: input.reason.label });

    expect(select).toHaveAttribute('aria-required');
    expect(select).toHaveTextContent('Synthetic first reason');
    await user.click(select);
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveAccessibleName('Synthetic second reason');
    await user.click(screen.getByRole('option', { name: 'Synthetic second reason' }));

    expect(callbacks.onVarianceReasonCodeChange).toHaveBeenCalledWith('reason-second');
  });

  it('사유가 미리 골라져 있으면 그 사실을 ⓘ 로 적고 바꿀 수 있게 둔다', () => {
    renderPane({
      draft: { remainderDisposition: null, varianceReasonCode: 'reason-first', remarks: '' },
      reasonPrefill: 'SAVED',
    });

    expect(screen.getByRole('button', { name: input.reason.prefilled })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: input.reason.label })).toBeEnabled();
  });

  it('서버가 수량과 날짜로 고른 사유면 저장된 사유와 다른 안내를 ⓘ 로 적는다 (사용자 결정 2026-12-21)', () => {
    renderPane({
      draft: { remainderDisposition: null, varianceReasonCode: 'reason-first', remarks: '' },
      reasonPrefill: 'SUGGESTED',
    });

    expect(screen.getByRole('button', { name: input.reason.suggested })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: input.reason.prefilled })).toBeNull();
  });

  it('소멸을 고르면 소멸 사유 칸이 붙고, 적은 글을 넘긴다(고르지 않아도 되는 칸이라 차례 번호는 없다)', async () => {
    const callbacks = renderPane({
      draft: { remainderDisposition: 'WRITE_OFF', varianceReasonCode: '', remarks: '' },
    });

    const field = screen.getByLabelText(input.remarks.label);
    await userEvent.setup().type(field, '규격');

    expect(callbacks.onRemarksChange.mock.calls[0]?.[0]).toBe('규');
    expect(screen.getByRole('button', { name: input.remarks.help })).toBeInTheDocument();
    const remarksRow = field.closest('li');
    expect(remarksRow?.querySelector('.work-order-close-todo-mark.is-none')).not.toBeNull();
  });

  it.each(['CARRY_OVER', null] as const)('잔량 처리가 %s 이면 소멸 사유 칸이 없다', (value) => {
    renderPane({ draft: { remainderDisposition: value, varianceReasonCode: '', remarks: '' } });

    expect(screen.queryByLabelText(input.remarks.label)).not.toBeInTheDocument();
  });

  it('지금 상태로 마감할 수 없으면 경고 한 줄을 목록 위에 둔다', () => {
    renderPane({
      state: {
        kind: 'RESOLVED',
        blockers: ['STATUS_NOT_CLOSABLE', 'REMAINDER_DISPOSITION_REQUIRED'],
      },
    });

    expect(screen.getByText(messages.workOrderClose.status.notClosable)).toBeVisible();
  });

  it('확인 중이면 상태 표시만, 못 읽었으면 넘겨받은 내용만 보이고 할 일 줄은 없다', () => {
    const { unmount } = render(
      <WorkOrderCloseTodoPane
        state={{ kind: 'CHECKING' }}
        completionJudgment={null}
        draft={{ remainderDisposition: null, varianceReasonCode: '', remarks: '' }}
        reasonOptions={reasonOptions}
        reasonPrefill={null}
        onRemainderDispositionChange={vi.fn()}
        onVarianceReasonCodeChange={vi.fn()}
        onRemarksChange={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('status', { name: messages.workOrderClose.status.loading }),
    ).toBeVisible();
    expect(screen.queryByRole('list')).toBeNull();
    unmount();

    renderPane({ state: { kind: 'UNAVAILABLE', content: <p>SYN-UNAVAILABLE</p> } });
    expect(screen.getByText('SYN-UNAVAILABLE')).toBeVisible();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
