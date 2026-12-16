import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { plantToday, toPlantDateTimeParts } from './plant-time';
import { PuChip, type PuChipTone } from './pop-uniform';

type WorkSession = components['schemas']['WorkSession'];

const t = messages.popUniform.workState;

const RUNNING_STATUS_CODE = 'RUNNING';
const RELEASED_STATUS_CODE = 'RELEASED';

export type PopWorkState =
  | { kind: 'running' | 'stopped'; terminalCode: string | null; startedAt: string }
  | { kind: 'notStarted' | 'none' };

const isOpen = (session: WorkSession): boolean =>
  session.endedAt === undefined || session.endedAt === null || session.endedAt === '';

const latestOf = (sessions: readonly WorkSession[]): WorkSession | null =>
  [...sessions].sort(
    (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
  )[0] ?? null;

export const pickShownSession = (sessions: readonly WorkSession[]): WorkSession | null => {
  const open = sessions.filter(isOpen);

  return (
    latestOf(open.filter((session) => session.statusCode === RUNNING_STATUS_CODE)) ?? latestOf(open)
  );
};

export const isNotStartedWorkOrder = (
  workOrderStatusCode: string | null | undefined,
  hasOpenSession: boolean,
): boolean => (workOrderStatusCode ?? '').trim() === RELEASED_STATUS_CODE && !hasOpenSession;

export const popWorkStateOf = (
  session: WorkSession | null,
  workOrderStatusCode: string | null | undefined,
): PopWorkState => {
  if (session === null) {
    return { kind: isNotStartedWorkOrder(workOrderStatusCode, false) ? 'notStarted' : 'none' };
  }

  const terminalCode = (session.terminalCode ?? '').trim();

  return {
    kind: session.statusCode === RUNNING_STATUS_CODE ? 'running' : 'stopped',
    terminalCode: terminalCode === '' ? null : terminalCode,
    startedAt: session.startedAt,
  };
};

const startedText = (startedAt: string, now: Date): string | null => {
  const parts = toPlantDateTimeParts(startedAt);
  if (parts === null) return null;
  if (parts.date === plantToday(now)) return t.startedAt(parts.time);

  return t.startedAt(`${parts.date.slice(5)} ${parts.time}`);
};

const TONES: Readonly<Record<PopWorkState['kind'], PuChipTone>> = {
  running: 'info',
  stopped: 'warn',
  notStarted: 'warn',
  none: 'idle',
};

export const popWorkStateLabel = t.label;

export const PopWorkStateValue = ({
  state,
  now = new Date(),
}: {
  state: PopWorkState;
  now?: Date;
}): ReactNode => {
  const detail =
    state.kind === 'running' || state.kind === 'stopped'
      ? [state.terminalCode, startedText(state.startedAt, now)]
          .filter((part) => part !== null)
          .join(' ')
      : '';

  return (
    <>
      <PuChip tone={TONES[state.kind]}>{t[state.kind]}</PuChip>
      {detail === '' ? null : ` ${detail}`}
    </>
  );
};
