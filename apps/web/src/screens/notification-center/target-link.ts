import { messages } from '@omf-mes/i18n';

import type { NotificationView } from './types';

const t = messages.notificationCenter;

export interface TargetLink {
  to: string;
  label: string;
  shortLabel: string;
}

interface Destination {
  to: (targetId: number) => string;
  action: string;
}

const DESTINATIONS: Record<string, Destination> = {
  APPROVAL_REQUEST: {
    to: (targetId) => `/approval/inbox?rq=${String(targetId)}`,
    action: t.actions.targetActions.approval,
  },
  INBOUND_RECEIPT: {
    to: () => '/logistics/iqc-inspection',
    action: t.actions.targetActions.iqcInspection,
  },
  INBOUND_LOT: {
    to: (targetId) => `/logistics/inbound-schedule?inboundLot=${String(targetId)}`,
    action: t.actions.targetActions.inboundSchedule,
  },
};

const LOT_IN_INBOUND_SCHEDULE: Destination = {
  to: (targetId) => `/logistics/inbound-schedule?lot=${String(targetId)}`,
  action: t.actions.targetActions.inboundSchedule,
};

const EVENT_DESTINATIONS: Record<string, Destination> = {
  'IQC_INSPECTION_REJECTED:LOT': LOT_IN_INBOUND_SCHEDULE,
  'PUTAWAY_PENDING:LOT': LOT_IN_INBOUND_SCHEDULE,
};

export const toTargetLink = (view: NotificationView, title: string): TargetLink | null => {
  const { targetTypeCode, targetId } = view;

  if (targetTypeCode === null || targetId === null) return null;

  const destination =
    EVENT_DESTINATIONS[`${view.eventCode}:${targetTypeCode}`] ?? DESTINATIONS[targetTypeCode];

  if (destination === undefined) return null;

  return {
    to: destination.to(targetId),
    label: t.actions.openTarget(title, destination.action),
    shortLabel: destination.action,
  };
};
