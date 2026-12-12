import {
  DIRECTION_END,
  DIRECTION_RESUME,
  DIRECTION_STOP,
  EVENT_TYPE_RESUME,
  EVENT_TYPE_STOP,
} from './codes';
import type { HoldDraft } from './hold-draft';
import type { OutboxDraft } from './outbox';

export interface HoldTarget {
  workOrderId: number;
  workSessionId: number;
  workerNo: string;
}

const toNote = (remarks: string): string | undefined => {
  const trimmed = remarks.trim();

  return trimmed === '' ? undefined : trimmed;
};

export const toStopGroup = (
  draft: HoldDraft,
  occurredAt: string,
  target: HoldTarget,
): OutboxDraft[] | null => {
  const reasonCode = draft.reasonCode;

  if (reasonCode === null || reasonCode === '') return null;

  return [
    {
      kind: 'work-order-hold',
      direction: DIRECTION_STOP,
      ...target,
      body: { reasonCode, occurredAt, note: toNote(draft.remarks) },
    },
    {
      kind: 'session-event',
      direction: DIRECTION_STOP,
      ...target,
      body: { eventTypeCode: EVENT_TYPE_STOP, occurredAt, reasonCode },
    },
  ];
};

export const toResumeGroup = (occurredAt: string, target: HoldTarget): OutboxDraft[] => [
  {
    kind: 'work-order-resume',
    direction: DIRECTION_RESUME,
    ...target,
    body: { occurredAt },
  },
  {
    kind: 'session-event',
    direction: DIRECTION_RESUME,
    ...target,
    body: { eventTypeCode: EVENT_TYPE_RESUME, occurredAt },
  },
];

export const toEndGroup = (endedAt: string, target: HoldTarget): OutboxDraft[] => [
  {
    kind: 'session-end',
    direction: DIRECTION_END,
    ...target,
    body: { endedAt },
  },
];
