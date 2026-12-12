import { Button, type Column, EmptyState, Icon, type SortState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import './erp-data-parts.css';

export const ERP_DATA_ORIENTATION_KEY = 'omf-mes:erp-data:split-orientation';

export const ErpFilterActions = ({
  onReset,
  showReset,
}: {
  onReset: () => void;
  showReset: boolean;
}) => (
  <div className="filter-actions field-cell-unlabeled">
    <Button type="submit">{messages.common.search}</Button>
    {showReset && (
      <Button variant="outlined" onClick={onReset}>
        {messages.common.reset}
      </Button>
    )}
  </div>
);

export interface ErpListTableProps<T> {
  label: string;
  storageKey: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  pick?: {
    currentId: string | null;
    onPick: (row: T) => void;
    onUnpick?: () => void;
    columnKey?: string;
  };
  empty?: ReactNode;
  className?: string;
  sort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
  scrollX?: boolean;
}

const cellText = <T,>(row: T, key: string): ReactNode => {
  const value = (row as Record<string, unknown>)[key];
  return value === null || value === undefined ? '' : String(value as string | number);
};

export const ErpListTable = <T,>({
  label,
  storageKey,
  columns,
  rows,
  getRowId,
  pick,
  empty,
  className,
  scrollX = false,
  sort,
  onSortChange,
}: ErpListTableProps<T>) => {
  const pickKey = pick === undefined ? undefined : (pick.columnKey ?? columns[0]?.key);
  const picked =
    pick === undefined
      ? columns
      : columns.map((column): Column<T> =>
          column.key !== pickKey
            ? column
            : {
                ...column,
                render: (row, index) => {
                  const id = getRowId(row);
                  return (
                    <button
                      type="button"
                      className="users-roles-row-pick"
                      aria-current={pick.currentId === id ? 'true' : undefined}
                      onClick={() => {
                        if (pick.currentId === id && pick.onUnpick !== undefined) pick.onUnpick();
                        else pick.onPick(row);
                      }}
                    >
                      {column.render?.(row, index) ?? cellText(row, column.key)}
                    </button>
                  );
                },
              },
        );
  const ordered = useColumnOrder(`${storageKey}:order`, picked);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: scrollX });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <div
      ref={fit.ref}
      className={`users-roles-list inspection-queue-table erp-data-list${className === undefined ? '' : ` ${className}`}`}
      style={resizable.style}
      onClick={(event) => {
        if (pick === undefined) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest('button, a, input, select, textarea') !== null) return;
        target
          .closest('tbody tr')
          ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
          ?.click();
      }}
    >
      <Table
        density="compact"
        caption={<span className="erp-data-table-caption">{label}</span>}
        columns={fit.columns}
        rows={rows}
        getRowId={getRowId}
        {...(empty === undefined ? {} : { empty })}
        {...(onSortChange === undefined ? {} : { sort: sort ?? null, onSortChange })}
      />
    </div>
  );
};

export const ErpPickEmpty = ({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description?: string;
}) => (
  <EmptyState
    size="sm"
    className="users-roles-pick-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name={icon} size={20} />
      </span>
    }
    title={title}
    {...(description === undefined ? {} : { description })}
  />
);

export interface ErpDetailField {
  key: string;
  label: string;
  value: ReactNode;
}

export const ErpDetailFields = ({
  title,
  fields,
}: {
  title?: string;
  fields: readonly ErpDetailField[];
}) => (
  <div className="erp-data-detail">
    {title !== undefined && <h2 className="pane-title">{title}</h2>}
    <dl className="parts-iqc-facts iqc-inbound-facts erp-data-detail-fields">
      {fields.map((field) => (
        <div className="parts-iqc-fact" key={field.key}>
          <dt className="field-label">{field.label}</dt>
          <dd>{field.value}</dd>
        </div>
      ))}
    </dl>
  </div>
);
