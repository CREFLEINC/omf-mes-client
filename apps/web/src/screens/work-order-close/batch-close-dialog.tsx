import { Button, type Column, Dialog, Icon, Radio, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { Select } from '../../patterns/select';
import {
  type BatchCloseInput,
  type BatchCloseOutcome,
  type BatchCloseTarget,
  countBatchJudgments,
  isBatchCloseInputComplete,
  useWorkOrderBatchClose,
} from './batch-close';
import { fetchWorkOrderCloseOpenSession, workOrderCloseKeys } from './queries';

const t = messages.workOrderClose.batch;

type CheckState = 'checking' | 'ready' | 'working' | 'unknown';

interface CheckedTarget extends BatchCloseTarget {
  state: CheckState;
}

export interface WorkOrderBatchCloseDialogProps {
  targets: readonly BatchCloseTarget[];
  reasonOptions: readonly { value: string; label: string }[];
  /** 닫는다. 마감을 마쳤으면 마감하지 못한 작업지시 번호들을 넘긴다(목록에 체크된 채 남긴다). */
  onClose: (failedIds: readonly number[] | null) => void;
}

/**
 * 일괄 마감 확인 창(사용자 결정 2026-12-10 안 B). 열 때 작업지시마다 열린 작업이 있는지 확인하고, 작업 중이거나 확인하지 못한
 * 것은 이번 마감에서 뺀다. 미달 · 초과가 있으면 변동 사유를, 미달이 있으면 잔량 처리를 한 번 골라 모두에 적용한다.
 * 마치면 같은 창이 결과로 바뀐다.
 */
export const WorkOrderBatchCloseDialog = ({
  targets,
  reasonOptions,
  onClose,
}: WorkOrderBatchCloseDialogProps) => {
  const { client } = useApiClient();
  const run = useWorkOrderBatchClose();
  const remainderName = useId();
  const reasonId = useId();
  const [input, setInput] = useState<BatchCloseInput>({ reasonCode: '', remainder: null });
  const [progress, setProgress] = useState<number | null>(null);
  const [outcomes, setOutcomes] = useState<BatchCloseOutcome[] | null>(null);
  const sessions = useQueries({
    queries: targets.map((target) => ({
      queryKey: workOrderCloseKeys.openSession(target.workOrderId),
      queryFn: () => fetchWorkOrderCloseOpenSession(client, target.workOrderId),
    })),
  });
  const checked: CheckedTarget[] = targets.map((target, index) => {
    const session = sessions[index];
    const state: CheckState =
      session === undefined || session.isPending
        ? 'checking'
        : session.isError
          ? 'unknown'
          : session.data.hasOpenSession
            ? 'working'
            : 'ready';
    return { ...target, state };
  });
  const ready = checked.filter((target) => target.state === 'ready');
  const isChecking = checked.some((target) => target.state === 'checking');
  const excluded = checked.filter(
    (target) => target.state === 'working' || target.state === 'unknown',
  ).length;
  const counts = countBatchJudgments(ready);
  const isRunning = progress !== null && outcomes === null;
  const canConfirm =
    !isChecking && ready.length > 0 && isBatchCloseInputComplete(ready, input) && !isRunning;

  if (outcomes !== null) {
    const done = outcomes.filter((outcome) => outcome.ok).length;
    const failed = outcomes.filter((outcome) => !outcome.ok);
    const resultColumns: Column<BatchCloseOutcome>[] = [
      { key: 'workOrderNo', header: t.resultColumns.workOrderNo, render: (row) => row.workOrderNo },
      {
        key: 'result',
        header: t.resultColumns.result,
        render: (row) =>
          row.ok ? t.done : <span className="work-order-batch-failed">{row.message}</span>,
      },
    ];
    return (
      <Dialog
        size="md"
        closeOnBackdropClick={false}
        footer={
          <Button onClick={() => onClose(failed.map((outcome) => outcome.workOrderId))}>
            {t.ok}
          </Button>
        }
        open
        showCloseButton={false}
        title={t.resultTitle}
        onClose={() => onClose(failed.map((outcome) => outcome.workOrderId))}
      >
        <div className="work-order-batch-dialog">
          <dl className="work-order-batch-counts">
            <div>
              <dt>{t.resultDone}</dt>
              <dd>{t.count(done)}</dd>
            </div>
            <div data-tone={failed.length > 0 ? 'error' : undefined}>
              <dt>{t.resultFailed}</dt>
              <dd>{t.count(failed.length)}</dd>
            </div>
          </dl>
          <Table
            density="compact"
            caption={<span className="work-order-close-table-caption">{t.resultTitle}</span>}
            columns={resultColumns}
            rows={outcomes}
            getRowId={(row) => String(row.workOrderId)}
            sort={null}
          />
          {failed.length === 0 ? null : <p className="field-note">{t.failedNote}</p>}
        </div>
      </Dialog>
    );
  }

  const columns: Column<CheckedTarget>[] = [
    { key: 'workOrderNo', header: t.columns.workOrderNo, render: (row) => row.workOrderNo },
    {
      key: 'judgment',
      header: t.columns.judgment,
      align: 'center',
      render: (row) => row.judgmentLabel,
    },
    {
      key: 'achievement',
      header: messages.workOrderClose.candidateList.fields.achievementRate,
      align: 'end',
      render: (row) => row.achievementLabel,
    },
    {
      key: 'state',
      header: t.columns.state,
      align: 'center',
      render: (row) => (
        <span className="work-order-batch-state" data-state={row.state}>
          {t.states[row.state]}
        </span>
      ),
    },
  ];
  const remainder = messages.workOrderClose.input.remainder;

  return (
    <Dialog
      size="md"
      className="dialog-icon-lock"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button disabled={isRunning} variant="outlined" onClick={() => onClose(null)}>
            {t.cancel}
          </Button>
          <Button
            disabled={!canConfirm && !isRunning}
            loading={isRunning}
            onClick={() => {
              if (!canConfirm) return;
              setProgress(0);
              void run(ready, input, setProgress).then(setOutcomes);
            }}
          >
            {isRunning
              ? t.running(progress, ready.length)
              : isChecking
                ? t.states.checking
                : t.close(ready.length)}
          </Button>
        </>
      }
      open
      showCloseButton={false}
      title={t.dialogTitle(targets.length)}
      onClose={() => {
        if (!isRunning) onClose(null);
      }}
    >
      <div className="work-order-batch-dialog">
        <p>{t.question}</p>
        <Table
          density="compact"
          caption={
            <span className="work-order-close-table-caption">{t.dialogTitle(targets.length)}</span>
          }
          columns={columns}
          rows={checked}
          getRowId={(row) => String(row.workOrderId)}
          sort={null}
        />
        {excluded === 0 ? null : <p className="field-note">{t.excluded(excluded)}</p>}
        {!isChecking && ready.length === 0 ? <p className="field-note">{t.nothing}</p> : null}
        {counts.UNDER + counts.OVER === 0 ? null : (
          <fieldset className="work-order-batch-input" disabled={isRunning}>
            <legend>{t.commonInput(counts.UNDER, counts.OVER)}</legend>
            <div className="work-order-batch-input-row">
              <label htmlFor={reasonId}>{messages.workOrderClose.input.reason.label}</label>
              <Select
                aria-required
                id={reasonId}
                options={[...reasonOptions]}
                placeholder={messages.workOrderClose.input.reason.placeholder}
                value={input.reasonCode === '' ? null : input.reasonCode}
                onChange={(value) => setInput((current) => ({ ...current, reasonCode: value }))}
              />
            </div>
            {counts.UNDER === 0 ? null : (
              <div className="work-order-batch-input-row">
                <span id={`${remainderName}-label`}>{remainder.legend}</span>
                <div
                  role="radiogroup"
                  aria-labelledby={`${remainderName}-label`}
                  className="work-order-close-todo-options"
                >
                  {(['CARRY_OVER', 'WRITE_OFF'] as const).map((value) => (
                    <Radio
                      key={value}
                      checked={input.remainder === value}
                      name={remainderName}
                      value={value}
                      onChange={() => setInput((current) => ({ ...current, remainder: value }))}
                    >
                      {remainder[value]}
                    </Radio>
                  ))}
                  <span className="field-note">{t.remainderNote}</span>
                </div>
              </div>
            )}
          </fieldset>
        )}
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {messages.workOrderClose.confirm.irreversible}
        </p>
      </div>
    </Dialog>
  );
};
