import { Button, Checkbox, Dialog, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import type { ProcessEntry } from './lookups';

const t = messages.terminalProcessMap;

export interface ProcessPickerDialogProps {
  entries: readonly ProcessEntry[];
  onClose: () => void;
  onConfirm: (entries: ProcessEntry[]) => void;
}

export const ProcessPickerDialog = ({ entries, onClose, onConfirm }: ProcessPickerDialogProps) => {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const allPicked = entries.length > 0 && picked.size === entries.length;

  const toggle = (value: string): void => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const columns: Column<ProcessEntry>[] = [
    {
      key: 'select',
      header: (
        <Checkbox
          aria-label={t.grid.pickAll}
          checked={allPicked}
          indeterminate={picked.size > 0 && !allPicked}
          disabled={entries.length === 0}
          onChange={() => {
            setPicked(allPicked ? new Set() : new Set(entries.map((entry) => entry.value)));
          }}
        />
      ),
      align: 'center',
      width: '64px',
      render: (entry) => (
        <Checkbox
          aria-label={entry.label}
          checked={picked.has(entry.value)}
          onChange={() => {
            toggle(entry.value);
          }}
        />
      ),
    },
    {
      key: 'code',
      header: t.grid.processCode,
      width: '160px',
      align: 'center',
      render: (entry) => entry.code,
    },
    {
      key: 'name',
      header: t.grid.processName,
      render: (entry) => entry.name,
    },
  ];

  return (
    <Dialog
      open
      title={t.grid.add}
      className="dialog-icon-add terminal-map-process-picker"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <span className="field-note">
            {picked.size === 0 ? t.grid.pickNeeded : t.grid.pickedCount(picked.size)}
          </span>
          <Button variant="outlined" onClick={onClose}>
            {t.terminal.cancel}
          </Button>
          <Button
            disabled={picked.size === 0}
            onClick={() => {
              onConfirm(entries.filter((entry) => picked.has(entry.value)));
            }}
          >
            {t.grid.add}
          </Button>
        </>
      }
    >
      <div className="terminal-map-process-picker-table">
        <Table
          columns={columns}
          rows={[...entries]}
          getRowId={(entry) => entry.value}
          density="compact"
        />
      </div>
    </Dialog>
  );
};
