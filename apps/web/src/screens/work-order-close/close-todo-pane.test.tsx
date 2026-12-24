import { messages } from '@omf-mes/i18n';
import type { SelectItems } from '@crefle/web-ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WorkOrderCloseTodoPane } from './close-todo-pane';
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

const session = (overrides: Partial<WorkOrderCloseOpenSessionView> = {}) => ({
  workSessionId: 7,
  terminalCode: 'POP-SYN-7',
  workerName: '합성 작업자',
  workerNo: '900028',
  startedAt: '2026-08-23T09:00:00+07:00',
  statusCode: 'STOPPED',
  ...overrides,
});

describe('WorkOrderCloseTodoPane', () => {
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

  it('잔량 처리 단추를 누르면 그 값을 넘긴다 — 스스로 값을 갖지 않는다', async () => {
    const callbacks = renderPane();

    const group = screen.getByRole('radiogroup', { name: input.remainder.legend });
    await userEvent
      .setup()
      .click(within(group).getByRole('radio', { name: input.remainder.WRITE_OFF }));

    expect(callbacks.onRemainderDispositionChange).toHaveBeenCalledWith('WRITE_OFF');
    expect(within(group).getByRole('radio', { name: input.remainder.WRITE_OFF })).not.toBeChecked();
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
});
