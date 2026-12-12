import { messages } from '@omf-mes/i18n';

import { screenPathOf, type ScreenRouteTable } from './screen-routes';
import { readableName, type ApprovalTarget } from './types';

const t = messages.approvalInbox;

export type TargetOpenBlock =
  { kind: 'notOpenable' } | { kind: 'noScreenId' } | { kind: 'unmapped' };

export type TargetOpenState = { kind: 'open'; path: string } | TargetOpenBlock;

export const judgeTargetOpen = (
  target: ApprovalTarget,
  approvalRequestId: number,
  routes: ScreenRouteTable,
): TargetOpenState => {
  if (!target.openable) return { kind: 'notOpenable' };

  const screenId = target.screenId ?? '';

  if (screenId === '') return { kind: 'noScreenId' };

  const path = screenPathOf(screenId, approvalRequestId, routes);

  return path === null ? { kind: 'unmapped' } : { kind: 'open', path };
};

export const describeTargetName = (target: ApprovalTarget): string =>
  readableName(target.displayName, t.values.unknownTarget);
