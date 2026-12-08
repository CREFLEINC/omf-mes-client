import {
  AlertBanner,
  Button,
  Chip,
  Icon,
  IconButton,
  Radio,
  SkeletonText,
  TextArea,
  Tooltip,
  type SelectItems,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type JSX, type ReactNode, useId } from 'react';

import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type {
  WorkOrderCloseInputDraft,
  WorkOrderCloseRemainderDisposition,
} from './close-input-draft';
import type { WorkOrderCloseBlocker, WorkOrderCloseCompletionJudgment } from './close-readiness';
import type { WorkOrderCloseOpenSessionView } from './queries';

const t = messages.workOrderClose.todo;
const input = messages.workOrderClose.input;
const sessionText = messages.workOrderClose.status.sessions;

export type WorkOrderCloseTodoState =
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE'; content: ReactNode }
  | { kind: 'RESOLVED'; blockers: readonly WorkOrderCloseBlocker[] };

export interface WorkOrderCloseTodoPaneProps {
  state: WorkOrderCloseTodoState;
  /** 판정 — 정상이면 세션 줄만, 초과면 + 변동 사유, 미달이면 + 잔량 처리. 판정 전(받는 중 · 실패)이면 null. */
  completionJudgment: WorkOrderCloseCompletionJudgment | null;
  draft: WorkOrderCloseInputDraft;
  reasonOptions: SelectItems;
  /** 사유가 W/O 에 이미 실린 값(LOT 마감 때 고른 것)으로 미리 골라져 있는가 */
  isReasonPrefilled: boolean;
  /** 마감을 막는 열린 세션 — 세션 줄 안에 줄마다 보인다 */
  openSessions?: readonly WorkOrderCloseOpenSessionView[];
  onRecheckSessions?: () => void;
  /** 주면 세션마다 [강제 종료]를 둔다 */
  onForceEnd?: (session: WorkOrderCloseOpenSessionView) => void;
  onRemainderDispositionChange: (value: WorkOrderCloseRemainderDisposition) => void;
  onVarianceReasonCodeChange: (value: string) => void;
  onRemarksChange: (value: string) => void;
}

/** 남은 할 일 수 — 지금 상태에서 마감할 수 없는 것(STATUS_NOT_CLOSABLE)은 할 일이 아니라 세지 않는다. */
export const countWorkOrderCloseTodos = (blockers: readonly WorkOrderCloseBlocker[]): number =>
  blockers.filter((blocker) => blocker !== 'STATUS_NOT_CLOSABLE').length;

const TodoRow = ({
  index,
  done,
  title,
  children,
}: {
  /** 표식에 쓰는 차례 번호. 없으면 표식을 두지 않는다(고를 필요가 없는 칸 — 소멸 사유). */
  index?: number;
  done: boolean;
  title: ReactNode;
  children: ReactNode;
}) => (
  <li className={`work-order-close-todo-row${done ? ' is-done' : ''}`}>
    {index === undefined ? (
      <span className="work-order-close-todo-mark is-none" aria-hidden="true" />
    ) : (
      <span
        className="work-order-close-todo-mark"
        role="img"
        aria-label={done ? t.done : t.pending}
      >
        {done ? <Icon name="check" size={14} /> : String(index)}
      </span>
    )}
    <span className="work-order-close-todo-title">{title}</span>
    <div className="work-order-close-todo-control">{children}</div>
  </li>
);

const Required = () => (
  <span className="required-mark" aria-hidden="true">
    {' *'}
  </span>
);

const sessionStateLabel = (statusCode: string): string =>
  statusCode === 'RUNNING' || statusCode === 'STOPPED'
    ? sessionText[statusCode]
    : sessionText.unknown;

/**
 * 마감 전 할 일(사용자 결정 2026-12-08 안 A) — 예전 「마감 입력」 · 「현재 입력 상태」 두 구획을 한 목록으로 합쳤다.
 *
 * 막힘 하나가 한 줄이고 그 줄에서 바로 처리한다(세션 [강제 종료] · 잔량 처리 · 변동 사유). 끝낸 줄에는 ✓ 가 붙는다 — 막힘 문구가
 * 「위 「잔량 처리」에서 고르세요」처럼 다른 곳을 가리키지 않는다. 판정은 머리 표의 칩 하나로 두고 여기서 되풀이하지 않는다.
 */
export const WorkOrderCloseTodoPane = ({
  state,
  completionJudgment,
  draft,
  reasonOptions,
  isReasonPrefilled,
  openSessions = [],
  onRecheckSessions,
  onForceEnd,
  onRemainderDispositionChange,
  onVarianceReasonCodeChange,
  onRemarksChange,
}: WorkOrderCloseTodoPaneProps): JSX.Element => {
  const headingId = useId();
  const reasonId = useId();
  const remarksId = useId();
  const remainderGroupName = useId();
  const blockers = state.kind === 'RESOLVED' ? state.blockers : [];
  const remaining = countWorkOrderCloseTodos(blockers);
  const hasOpenSession = blockers.includes('OPEN_SESSION');
  let order = 0;
  const next = (): number => {
    order += 1;
    return order;
  };

  return (
    <section aria-labelledby={headingId} className="work-order-close-todo">
      <div className="work-order-close-todo-head">
        <h3 id={headingId}>{t.pane}</h3>
        {state.kind === 'RESOLVED' ? (
          <span
            aria-live="polite"
            className={`work-order-close-todo-count${remaining === 0 ? ' is-done' : ''}`}
            role="status"
          >
            {remaining === 0 ? t.allDone : t.remaining(remaining)}
          </span>
        ) : null}
      </div>
      {state.kind === 'CHECKING' ? (
        <div aria-label={messages.workOrderClose.status.loading} role="status">
          <SkeletonText lines={3} />
        </div>
      ) : null}
      {state.kind === 'UNAVAILABLE' ? state.content : null}
      {state.kind === 'RESOLVED' && blockers.includes('STATUS_NOT_CLOSABLE') ? (
        <AlertBanner variant="warning">{messages.workOrderClose.status.notClosable}</AlertBanner>
      ) : null}
      {state.kind === 'RESOLVED' && completionJudgment !== null ? (
        <ol className="work-order-close-todo-list">
          <TodoRow index={next()} done={!hasOpenSession} title={t.session.title}>
            {!hasOpenSession ? (
              <span className="work-order-close-todo-muted">{t.session.none}</span>
            ) : (
              <>
                {openSessions.length === 0 ? (
                  <span>{t.session.unlisted}</span>
                ) : (
                  <ul aria-label={sessionText.label} className="work-order-close-todo-sessions">
                    {openSessions.map((session) => {
                      const terminal = session.terminalCode ?? sessionText.unknown;
                      return (
                        <li key={session.workSessionId}>
                          <span className="work-order-close-todo-terminal">{terminal}</span>
                          {/* 주작업자를 모르면(역할이 없던 옛 세션) 자리를 비운다 — 「확인할 수 없음」을 적지 않는다(사용자 지시 2026-12-08). */}
                          {session.workerName === null || session.workerNo === null ? null : (
                            <span>
                              {sessionText.workerValue(session.workerName, session.workerNo)}
                            </span>
                          )}
                          <Chip variant="status" status="info" size="sm">
                            {sessionStateLabel(session.statusCode)}
                          </Chip>
                          <span className="work-order-close-todo-muted">
                            {t.session.startedAt(
                              formatPlantDateTime(session.startedAt) ?? sessionText.unknown,
                            )}
                          </span>
                          {onForceEnd === undefined ? null : (
                            <Button
                              variant="outlined"
                              size="sm"
                              aria-label={sessionText.forceEndFor(terminal)}
                              onClick={() => onForceEnd(session)}
                            >
                              {sessionText.forceEnd}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <span className="work-order-close-todo-actions">
                  {/* 다시 확인은 아이콘 단추(사용자 지시 2026-12-08) — 이름은 말풍선과 보조기기로 읽힌다. */}
                  {onRecheckSessions === undefined ? null : (
                    <Tooltip content={sessionText.recheck}>
                      <IconButton
                        icon="refresh"
                        size="sm"
                        aria-label={sessionText.recheck}
                        onClick={onRecheckSessions}
                      />
                    </Tooltip>
                  )}
                  {/* 어디서 끝내는지는 ⓘ 로 — 줄 아래에 안내문을 펴 두지 않는다. */}
                  <InfoTip text={sessionText.action(messages.workHoldRegister.title)} />
                </span>
              </>
            )}
          </TodoRow>
          {completionJudgment === 'UNDER' ? (
            <TodoRow
              index={next()}
              done={draft.remainderDisposition !== null}
              title={
                <span id={`${remainderGroupName}-label`}>
                  {input.remainder.legend}
                  <Required />
                </span>
              }
            >
              <div
                role="radiogroup"
                aria-labelledby={`${remainderGroupName}-label`}
                className="work-order-close-todo-options"
              >
                {/* 이월 W/O 가 저절로 생기지 않는다는 것은 「이월」 바로 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */}
                <span className="work-order-close-option-info">
                  <Radio
                    checked={draft.remainderDisposition === 'CARRY_OVER'}
                    name={remainderGroupName}
                    value="CARRY_OVER"
                    onChange={() => onRemainderDispositionChange('CARRY_OVER')}
                  >
                    {input.remainder.CARRY_OVER}
                  </Radio>
                  <InfoTip
                    text={input.remainder.carryOverNote(messages.productionOrder.menuPath)}
                  />
                </span>
                <Radio
                  checked={draft.remainderDisposition === 'WRITE_OFF'}
                  name={remainderGroupName}
                  value="WRITE_OFF"
                  onChange={() => onRemainderDispositionChange('WRITE_OFF')}
                >
                  {input.remainder.WRITE_OFF}
                </Radio>
              </div>
            </TodoRow>
          ) : null}
          {/* 소멸은 다른 전표를 만들지 않는다 — 고른 이유는 마감 비고(remarks)와 처분 코드에만 남는다. 고르지 않아도 된다. */}
          {completionJudgment === 'UNDER' && draft.remainderDisposition === 'WRITE_OFF' ? (
            <TodoRow
              done={draft.remarks.trim() !== ''}
              title={
                <InfoLabel
                  htmlFor={remarksId}
                  label={input.remarks.label}
                  info={input.remarks.help}
                />
              }
            >
              <TextArea
                id={remarksId}
                value={draft.remarks}
                rows={2}
                fullWidth
                placeholder={input.remarks.placeholder}
                onChange={(event) => onRemarksChange(event.target.value)}
              />
            </TodoRow>
          ) : null}
          {completionJudgment !== 'NORMAL' ? (
            <TodoRow
              index={next()}
              done={draft.varianceReasonCode !== ''}
              title={
                <span className="work-order-close-todo-label">
                  <label htmlFor={reasonId}>{input.reason.label}</label>
                  <Required />
                  {/* LOT 마감 때 고른 사유로 미리 골라 둔 사실은 ⓘ 로(칸 아래 안내문 금지). */}
                  {isReasonPrefilled ? <InfoTip text={input.reason.prefilled} /> : null}
                </span>
              }
            >
              <Select
                aria-required
                disabled={reasonOptions.length === 0}
                id={reasonId}
                options={reasonOptions}
                placeholder={input.reason.placeholder}
                value={draft.varianceReasonCode === '' ? null : draft.varianceReasonCode}
                onChange={onVarianceReasonCodeChange}
              />
            </TodoRow>
          ) : null}
        </ol>
      ) : null}
    </section>
  );
};
