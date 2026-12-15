import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { LookupEntry } from './types';

type RoutingOperation = components['schemas']['RoutingOperation'];

const t = messages.itemExtendedAttrs.component;

export interface RoutingRevisionOperations {
  routingVersion: number;
  operations: readonly RoutingOperation[] | null;
}

export interface RoutingOperationOptions {
  entries: LookupEntry[];
  incomplete: boolean;
  processByOperation: ReadonlyMap<string, string>;
}

const EMPTY_OPTIONS: RoutingOperationOptions = {
  entries: [],
  incomplete: false,
  processByOperation: new Map(),
};

export const toRoutingOperationOptions = (
  revisions: readonly RoutingRevisionOperations[],
): RoutingOperationOptions => {
  if (revisions.length === 0) return EMPTY_OPTIONS;

  const entries: LookupEntry[] = [];
  const processByOperation = new Map<string, string>();
  let incomplete = false;

  for (const revision of revisions) {
    if (revision.operations === null) {
      incomplete = true;
      continue;
    }

    revision.operations.forEach((operation, index) => {
      processByOperation.set(String(operation.routingOperationId), String(operation.processId));
      entries.push({
        value: String(operation.routingOperationId),
        label: t.values.routingOperation(
          revision.routingVersion,
          index + 1,
          operation.operationName,
        ),
        isActive: operation.mesManaged,
      });
    });
  }

  return { entries, incomplete, processByOperation };
};
