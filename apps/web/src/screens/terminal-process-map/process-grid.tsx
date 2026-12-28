import { Checkbox, IconButton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { Select } from '../../patterns/select';
import {
  bundleOf,
  FLAG_BUNDLES,
  FLAG_KEYS,
  flagLabel,
  type FlagBundle,
  type FlagKey,
} from './flags';
import type { ProcessRowView } from './types';

const t = messages.terminalProcessMap;

export interface ProcessGridProps {
  rows: ProcessRowView[];
  rowErrors: ReadonlyMap<number, string>;
  disabled: boolean;
  onRemove: (processId: number) => void;
  onBundleChange: (processId: number, bundle: Exclude<FlagBundle, 'custom'>) => void;
  onFlagToggle: (processId: number, key: FlagKey) => void;
  labelOf?: (row: ProcessRowView) => string;
  empty?: ReactNode;
}

export const ProcessGrid = ({
  rows,
  rowErrors,
  disabled,
  onRemove,
  onBundleChange,
  onFlagToggle,
  labelOf = (row) => row.processName,
  empty,
}: ProcessGridProps) => {
  const [customOpen, setCustomOpen] = useState<ReadonlySet<number>>(new Set());
  const bundleOptions = FLAG_BUNDLES.map((bundle) => ({
    value: bundle,
    label: t.grid.bundles[bundle],
  }));
  const columns: Column<ProcessRowView>[] = [
    {
      key: 'process',
      header: t.grid.process,
      align: 'center',
      render: (row) => {
        const error = rowErrors.get(row.processId);
        const label = labelOf(row);
        return error === undefined ? (
          label
        ) : (
          <span className="terminal-map-process-cell">
            {label}
            <span className="field-error">{error}</span>
          </span>
        );
      },
    },
    {
      key: 'functions',
      header: t.grid.functions,
      width: '50%',
      render: (row) => {
        const bundle = bundleOf(row);
        const shown = bundle === 'custom' || customOpen.has(row.processId) ? 'custom' : bundle;
        return (
          <div className="terminal-map-functions">
            <Select
              aria-label={t.grid.functionsOf(labelOf(row))}
              options={bundleOptions}
              value={shown}
              disabled={disabled}
              onChange={(value) => {
                const next = new Set(customOpen);
                if (value === 'custom') {
                  next.add(row.processId);
                } else {
                  next.delete(row.processId);
                  onBundleChange(row.processId, value as Exclude<FlagBundle, 'custom'>);
                }
                setCustomOpen(next);
              }}
            />
            {shown === 'custom' && (
              <div className="terminal-map-function-checks">
                {FLAG_KEYS.map((key) => (
                  <Checkbox
                    key={key}
                    checked={row[key]}
                    disabled={disabled}
                    onChange={() => {
                      onFlagToggle(row.processId, key);
                    }}
                  >
                    {flagLabel(key)}
                  </Checkbox>
                ))}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'remove',
      header: <span className="visually-hidden">{t.grid.manage}</span>,
      width: '64px',
      align: 'center',
      render: (row) => (
        <IconButton
          icon="delete"
          size="sm"
          variant="standard"
          disabled={disabled}
          aria-label={`${labelOf(row)} ${t.grid.remove}`}
          onClick={() => {
            onRemove(row.processId);
          }}
        />
      ),
    },
  ];

  return (
    <div className="inspection-queue-table terminal-map-matrix">
      <Table
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.processId)}
        density="compact"
        empty={empty}
      />
    </div>
  );
};
