import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import {
  PuButton,
  PuChip,
  PuEmpty,
  PuKv,
  PuNote,
  PuSection,
  type PuFold,
} from '../../patterns/pop-uniform';
import { elapsedMinutes, toDateTimeLabel, toDurationLabel } from './formatting';
import { sessionStatusName } from './hold-reasons';
import type { WorkSessionView } from './types';

const t = messages.workHoldRegister;

export interface SessionPanelProps {
  session: WorkSessionView | null;
  isPending: boolean;
  error: ReactNode;
  now: Date;
  canEnd: boolean;
  isStopped: boolean;
  onEnd: () => void;
  fold: PuFold;
  history: ReactNode;
}

const statusChip = (statusCode: string) => {
  const tone = statusCode === 'RUNNING' ? 'info' : statusCode === 'STOPPED' ? 'warn' : 'idle';

  return <PuChip tone={tone}>{sessionStatusName(statusCode)}</PuChip>;
};

export const SessionPanel = ({
  session,
  isPending,
  error,
  now,
  canEnd,
  isStopped,
  onEnd,
  fold,
  history,
}: SessionPanelProps) => {
  const labelId = useId();
  const hasError = error !== null && error !== undefined && error !== false;

  const body = (() => {
    if (hasError) return error;
    if (isPending) return <p className="pu-help">{t.session.loading}</p>;
    /* 세션이 없으면 빈 구획 모양 — 막힌 사유는 「중단 등록」 구획 위 주의 줄이 말한다. */
    if (session === null) return <PuEmpty icon="clock" title={t.session.empty} />;

    const startedLabel = toDateTimeLabel(session.startedAt) ?? session.startedAt;
    const minutes = elapsedMinutes(session.startedAt, now);
    const elapsedLabel = minutes === null ? null : toDurationLabel(minutes);

    return (
      <>
        <PuKv
          items={[
            { label: t.session.startedLabel, value: startedLabel },
            { label: t.session.elapsedLabel, value: elapsedLabel ?? t.session.unknownValue },
          ]}
        />
        <hr className="pu-sep" />
        {history}
        <div className="wh-end">
          <PuButton disabled={!canEnd} onClick={onEnd}>
            {t.end.action}
          </PuButton>
          {!canEnd && isStopped && <PuNote tone="warn">{t.end.blocked}</PuNote>}
        </div>
      </>
    );
  })();

  return (
    <PuSection
      className="wh-session"
      labelId={labelId}
      bodyClassName="wh-session-body"
      title={t.session.sectionLabel}
      fold={fold}
      meta={
        session === null || hasError ? undefined : (
          <>
            <span>{t.session.sessionNo(session.sessionNo)}</span>
            {statusChip(session.statusCode)}
          </>
        )
      }
    >
      {body}
    </PuSection>
  );
};
