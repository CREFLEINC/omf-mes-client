import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { compareOperations } from './revision-compare';
import { resolveRoutingStatus } from './routing-status';
import type { RoutingOperation } from './types';

const t = messages.routing;

export interface RoutingAuditEvent {
  auditEventId: number;
  occurredAt: string;
  eventTypeCode: string;
  beforeValue: Record<string, unknown> | null;
  afterValue: Record<string, unknown> | null;
  performedBy: number | null;
}

export interface HistoryChange {
  label: string;
  before?: string;
  after?: string;
  note?: 'added' | 'removed';
}

export interface HistoryRow {
  id: number;
  occurredAt: string;
  performedBy: number | null;
  action: string;
  changes: HistoryChange[];
}

type Fields = Record<string, unknown>;

const EMPTY = t.values.empty;
const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

const plain = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? t.history.yes : t.history.no;
  return String(value);
};

const FIELDS: Record<string, { label: string; format: (value: unknown) => string }> = {
  routingCode: { label: t.fields.routingCode, format: plain },
  routingVersion: {
    label: t.fields.revision,
    format: (value) => (typeof value === 'number' ? t.values.revision(value) : plain(value)),
  },
  statusCode: {
    label: t.fields.status,
    format: (value) =>
      typeof value === 'string' ? resolveRoutingStatus(value).label : plain(value),
  },
  isDefault: { label: t.fields.defaultRevision, format: plain },
  confirmedAt: {
    label: t.fields.confirmedAt,
    format: (value) =>
      typeof value === 'string' ? (formatPlantDateTime(value) ?? plain(value)) : plain(value),
  },
  copiedFromRoutingId: { label: t.history.copiedFrom, format: plain },
};

const actionOf = (event: RoutingAuditEvent, before: Fields, after: Fields): string => {
  if (event.eventTypeCode === 'DELETE') return t.history.discarded;
  if (event.eventTypeCode === 'CREATE') {
    return 'copiedFromRoutingId' in after ? t.history.revised : t.history.created;
  }
  if ('statusCode' in after) {
    const status = resolveRoutingStatus(String(after.statusCode)).status;
    if (status === 'confirmed') return t.history.confirmed;
    if (status === 'obsolete') return t.history.obsoleted;
  }
  if ('isDefault' in after)
    return after.isDefault === true ? t.history.defaultSet : t.history.defaultUnset;
  if ('operations' in after || 'operations' in before) return t.history.operationsSaved;
  if ('dependencies' in after || 'dependencies' in before) return t.history.dependenciesSaved;
  if (Object.keys(after).length > 0) return t.history.headerSaved;
  return t.history.updated;
};

const operationChanges = (
  before: unknown,
  after: unknown,
  processLabel: (processId: string) => string,
): HistoryChange[] => {
  const list = (value: unknown) => (Array.isArray(value) ? (value as RoutingOperation[]) : []);
  const lines = compareOperations(list(before), list(after))
    .filter((row) => row.status !== 'same')
    .flatMap((row): HistoryChange[] => {
      const name = processLabel(String(row.processId));
      if (row.status === 'added' || row.status === 'removed') {
        return [{ label: name, note: row.status }];
      }
      return row.changes.map((change) => ({
        label: t.history.operationField(name, change.label),
        before: change.before,
        after: change.after,
      }));
    });
  return lines.length > 0
    ? lines
    : [
        {
          label: t.history.operationCountLabel,
          before: t.history.countValue(count(before)),
          after: t.history.countValue(count(after)),
        },
      ];
};

export const toHistoryRow = (
  event: RoutingAuditEvent,
  processLabel: (processId: string) => string,
): HistoryRow => {
  const before = event.beforeValue ?? {};
  const after = event.afterValue ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];

  const changes: HistoryChange[] =
    event.eventTypeCode === 'CREATE' || event.eventTypeCode === 'DELETE'
      ? []
      : keys.flatMap((key): HistoryChange[] => {
          if (key === 'operations') return operationChanges(before[key], after[key], processLabel);
          if (key === 'dependencies') {
            return [
              {
                label: t.history.dependencyCountLabel,
                before: t.history.dependencyCountValue(count(before[key])),
                after: t.history.dependencyCountValue(count(after[key])),
              },
            ];
          }
          const field = FIELDS[key] ?? { label: key, format: plain };
          return [
            {
              label: field.label,
              before: field.format(before[key]),
              after: field.format(after[key]),
            },
          ];
        });

  return {
    id: event.auditEventId,
    occurredAt: event.occurredAt,
    performedBy: event.performedBy,
    action: actionOf(event, before, after),
    changes,
  };
};
