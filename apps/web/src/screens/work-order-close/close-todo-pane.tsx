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
  WorkOrderCloseReasonPrefillKind,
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
  completionJudgment: WorkOrderCloseCompletionJudgment | null;
  draft: WorkOrderCloseInputDraft;
  reasonOptions: SelectItems;
  reasonPrefill: WorkOrderCloseReasonPrefillKind | null;
  openSessions?: readonly WorkOrderCloseOpenSessionView[];
  onRecheckSessions?: () => void;
  onForceEnd?: (session: WorkOrderCloseOpenSessionView) => void;
  onRemainderDispositionChange: (value: WorkOrderCloseRemainderDisposition) => void;
  onVarianceReasonCodeChange: (value: string) => void;
  onRemarksChange: (value: string) => void;
}

export const countWorkOrderCloseTodos = (blockers: readonly WorkOrderCloseBlocker[]): number =>
  blockers.filter((blocker) => blocker !== 'STATUS_NOT_CLOSABLE').length;

const TodoRow = ({
  index,
  done,
  title,
  children,
}: {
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

export const WorkOrderCloseTodoPane = ({
  state,
  completionJudgment,
  draft,
  reasonOptions,
  reasonPrefill,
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
                  {reasonPrefill === null ? null : (
                    <InfoTip
                      text={
                        reasonPrefill === 'SAVED' ? input.reason.prefilled : input.reason.suggested
                      }
                    />
                  )}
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
