import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PuActionBar, PuButton, PuNote } from '../../patterns/pop-uniform';
import type { IssueFailure } from './failure';
import type { IssueUnit } from './issue-unit';

const t = messages.popMaterialLotLabel.bar;
const tReprint = messages.popMaterialLotLabel.reprint;

export type BarState =
  | {
      kind: 'pending';
      count: number;
      unprinted: number;
      unit: IssueUnit;
      lines?: number;
      isBlocked: boolean;
    }
  | {
      kind: 'reprint';
      count: number;
      reasonName: string | null;
      blockedReason: string | null;
      isBlocked: boolean;
      voidCount?: number;
    }
  | {
      kind: 'running';
      supplierName: string | null;
      done: number;
      total: number;
      isStopping: boolean;
    }
  | {
      kind: 'paused';
      done: number;
      total: number;
      remaining: number;
      next: number;
    }
  | {
      kind: 'done';
      isReprint: boolean;
      printed: number;
      unfinished: number;
      headline: IssueFailure | 'stopped' | null;
      retryCount: number;
      needsReasonCount: number;
    };

export interface IssueBarProps {
  state: BarState;
  unitPicker?: ReactNode;
  lead?: string;
  onIssue: () => void;
  onVoid: () => void;
  onStop: () => void;
  onResume: () => void;
  onConfirm: () => void;
  onRetry: () => void;
}

export const IssueBar = ({
  state,
  unitPicker,
  lead,
  onIssue,
  onVoid,
  onStop,
  onResume,
  onConfirm,
  onRetry,
}: IssueBarProps) => {
  const leadText = lead === undefined ? undefined : <span className="pu-lead">{lead}</span>;

  if (state.kind === 'running') {
    return (
      <PuActionBar label={t.label}>
        <PuButton disabled={state.isStopping} onClick={onStop}>
          {t.stop}
        </PuButton>
      </PuActionBar>
    );
  }

  if (state.kind === 'paused') {
    return (
      <PuActionBar label={t.label}>
        <PuButton onClick={onStop}>{t.stop}</PuButton>
        <PuButton variant="primary" icon="print" onClick={onResume}>
          {t.resume(state.next)}
        </PuButton>
      </PuActionBar>
    );
  }

  if (state.kind === 'done') {
    return (
      <PuActionBar label={t.label}>
        <PuButton variant={state.retryCount > 0 ? 'default' : 'primary'} onClick={onConfirm}>
          {t.confirm}
        </PuButton>
        {state.retryCount > 0 ? (
          <PuButton variant="primary" icon="print" onClick={onRetry}>
            {t.retry(state.retryCount)}
          </PuButton>
        ) : null}
      </PuActionBar>
    );
  }

  if (state.kind === 'reprint') {
    const hasSelection = state.count > 0;
    const canSend =
      hasSelection && !state.isBlocked && state.reasonName !== null && state.blockedReason === null;

    return (
      <PuActionBar label={t.label} lead={leadText}>
        {state.voidCount === undefined ? null : (
          <PuButton
            variant="danger"
            icon="trash"
            disabled={state.voidCount === 0 || state.isBlocked}
            onClick={onVoid}
          >
            {state.voidCount > 0 ? t.void(state.voidCount) : t.voidIdle}
          </PuButton>
        )}
        <PuButton variant="primary" icon="print" disabled={!canSend} onClick={onIssue}>
          {hasSelection ? tReprint.action(state.count) : tReprint.actionIdle}
        </PuButton>
      </PuActionBar>
    );
  }

  const hasSelection = state.count > 0;
  const each = state.unit !== null && state.unprinted > state.unit ? state.unit : null;
  const issueLabel =
    state.unprinted === 0
      ? t.issueIdle
      : state.lines === undefined
        ? each === null
          ? t.issue(state.unprinted)
          : t.issueEach(state.unprinted, each)
        : each === null
          ? t.issueLines(state.lines, state.unprinted)
          : t.issueLinesEach(state.lines, state.unprinted, each);

  return (
    <PuActionBar label={t.label} lead={leadText}>
      {unitPicker === undefined ? null : <div className="mll-bar-unit">{unitPicker}</div>}
      <PuButton
        variant="danger"
        icon="trash"
        disabled={!hasSelection || state.isBlocked}
        onClick={onVoid}
      >
        {hasSelection ? t.void(state.count) : t.voidIdle}
      </PuButton>
      <PuButton
        variant="primary"
        icon="print"
        disabled={state.unprinted === 0 || state.isBlocked}
        onClick={onIssue}
      >
        {issueLabel}
      </PuButton>
    </PuActionBar>
  );
};

export const IssueStatusNote = ({ state }: { state: BarState }) => {
  if (state.kind === 'running') {
    const ratio = state.total === 0 ? 0 : Math.round((state.done / state.total) * 100);

    return (
      <PuNote live>
        <span className="mll-progress-line">
          <b>{state.supplierName === null ? t.issueIdle : t.running(state.supplierName)}</b>
          <span
            className="pu-progress mll-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={state.total}
            aria-valuenow={state.done}
          >
            <i style={{ width: `${String(ratio)}%` }} />
          </span>
          <span>{state.isStopping ? t.stopping : t.progress(state.done, state.total)}</span>
        </span>
      </PuNote>
    );
  }

  if (state.kind === 'paused') {
    return (
      <PuNote live>
        <b>{t.paused(state.done, state.total)}</b>
        {' · '}
        <span>{t.pausedNote(state.remaining)}</span>
      </PuNote>
    );
  }

  if (state.kind === 'done') {
    const isClean = state.unfinished === 0;
    const tone = isClean ? 'ok' : state.headline === 'stopped' ? 'info' : 'bad';
    const note =
      state.headline === null
        ? null
        : state.retryCount === 0 && state.needsReasonCount > 0
          ? t.next.needsReason
          : t.next[state.headline];

    return (
      <PuNote tone={tone} live>
        <b>
          {isClean
            ? state.isReprint
              ? t.reprinted(state.printed)
              : t.done(state.printed)
            : state.headline === 'stopped'
              ? t.stopped(state.unfinished)
              : t.failed(state.unfinished)}
        </b>
        {note === null ? null : (
          <>
            {' · '}
            <span>{note}</span>
          </>
        )}
      </PuNote>
    );
  }

  return null;
};
