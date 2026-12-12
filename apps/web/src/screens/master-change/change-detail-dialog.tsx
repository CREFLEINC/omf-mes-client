import { Button, DiffRow, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoFacts, InfoLong, type InfoFact } from '../../patterns/info-facts';
import { ListEmpty } from '../../patterns/list-empty';
import { toDiffEntries } from './diff-entries';
import { formatDateTime } from './event-format';
import type { AuditEventView } from './types';

const t = messages.masterChange;

export interface ChangeDetailDialogProps {
  row: AuditEventView | null;
  onClose: () => void;
}

const orEmptyMark = (value: string | null): string => value ?? t.values.empty;

const toRows = (row: AuditEventView): InfoFact[][] => [
  [
    { label: t.table.targetType, value: row.targetTypeCode, isKey: true },
    { label: t.table.targetId, value: String(row.targetId), isKey: true },
    { label: t.table.eventType, value: row.eventTypeCode, isKey: true },
  ],
  [
    { label: t.table.occurredAt, value: orEmptyMark(formatDateTime(row.occurredAt)) },
    {
      label: t.table.performedBy,
      value: orEmptyMark(row.performedBy === null ? null : String(row.performedBy)),
    },
    { label: t.fields.correlationId, value: orEmptyMark(row.correlationId) },
    {
      label: t.diff.terminalId,
      value: orEmptyMark(row.terminalId === null ? null : String(row.terminalId)),
    },
    { label: t.diff.auditEventId, value: String(row.auditEventId) },
  ],
];

export const ChangeDetailDialog = ({ row, onClose }: ChangeDetailDialogProps) => {
  if (row === null) return null;

  const entries = toDiffEntries(row.beforeValue, row.afterValue);

  const diffBody = (): ReactNode => {
    if (entries.length === 0) {
      return <ListEmpty title={t.diff.noValuesTitle} description={t.diff.noValuesDescription} />;
    }

    return entries.map((entry) => (
      <DiffRow
        key={entry.key}
        label={entry.key}
        before={entry.before}
        after={entry.after}
        changed={entry.changed}
        emptyText={t.values.empty}
      />
    ));
  };

  return (
    <Dialog
      className="dialog-icon-compare"
      open
      onClose={onClose}
      title={t.diff.title}
      size="lg"
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <InfoFacts rows={toRows(row)} />
      <InfoLong label={t.diff.reason} value={orEmptyMark(row.reason)} />

      {diffBody()}
    </Dialog>
  );
};
