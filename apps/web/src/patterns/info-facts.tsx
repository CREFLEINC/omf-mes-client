import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { ItemSpecSuffix } from './item-spec';

import { ListEmpty } from './list-empty';
import { ListTable } from './list-table';

export interface InfoFact {
  label: string;
  value: ReactNode;
  isKey?: boolean;
  title?: string;
}

const EMPTY_MARK = '—';

const isBlank = (value: ReactNode): boolean =>
  value === null ||
  value === undefined ||
  value === false ||
  (typeof value === 'string' && (value.trim() === '' || value === EMPTY_MARK || value === '-'));

export const InfoEmpty = () => <span className="info-fact-empty">{EMPTY_MARK}</span>;

export const InfoCodeName = ({ code, name }: { code: string; name?: string | null }) => (
  <>
    {code}
    {name !== undefined && name !== null && name !== '' && (
      <span className="parts-iqc-fact-sub">
        {name}
        <ItemSpecSuffix of={{ itemCode: code }} />
      </span>
    )}
  </>
);

export const InfoLines = ({ lines }: { lines: ReactNode[] }) => (
  <span className="info-fact-lines">
    {lines.map((line, index) => (
      <span className="info-fact-line" key={index}>
        {line}
      </span>
    ))}
  </span>
);

export const InfoQty = ({ value, unit }: { value: number | string; unit?: string | null }) => {
  const num = typeof value === 'number' ? value : Number(value);
  const text =
    Number.isFinite(num) && String(value).trim() !== ''
      ? num.toLocaleString('ko-KR')
      : String(value);

  return (
    <>
      {text}
      {unit !== undefined && unit !== null && unit !== '' && (
        <span className="info-fact-unit">{unit}</span>
      )}
    </>
  );
};

const FactItem = ({ fact }: { fact: InfoFact }) => {
  const blank = isBlank(fact.value);
  const title = fact.title ?? (typeof fact.value === 'string' && !blank ? fact.value : undefined);

  return (
    <div className="parts-iqc-fact info-fact">
      <dt className="field-label">{fact.label}</dt>
      <dd
        className={fact.isKey === true ? 'info-fact-value is-key' : 'info-fact-value'}
        title={title}
      >
        {blank ? <InfoEmpty /> : fact.value}
      </dd>
    </div>
  );
};

export interface InfoFactsProps {
  rows: InfoFact[][];
  className?: string;
}

export const toFactRows = (facts: readonly { label: string; value: ReactNode }[]): InfoFact[][] => {
  const [first, ...rest] = facts;
  if (first === undefined) return [];
  return [
    [{ label: first.label, value: first.value, isKey: true }],
    rest.map(({ label, value }) => ({ label, value })),
  ];
};

export const InfoFacts = ({ rows, className }: InfoFactsProps) => (
  <div className={className === undefined ? 'info-facts' : `info-facts ${className}`}>
    {rows
      .filter((row) => row.length > 0)
      .map((row, index) => (
        <dl className="info-facts-row" key={index}>
          {row.map((fact) => (
            <FactItem fact={fact} key={fact.label} />
          ))}
        </dl>
      ))}
  </div>
);

export const InfoLong = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="info-long">
    <div className="field-label">{label}</div>
    <div className="info-long-value">{isBlank(value) ? <InfoEmpty /> : value}</div>
  </div>
);

export const InfoGroupTitle = ({ children }: { children: ReactNode }) => (
  <h3 className="info-group-title">{children}</h3>
);

export interface InfoTableProps<T> {
  title: string;
  note?: ReactNode;
  storageKey: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  emptyTitle: ReactNode;
  isBusy?: boolean;
}

export const InfoTable = <T,>({
  title,
  note,
  storageKey,
  columns,
  rows,
  getRowId,
  emptyTitle,
  isBusy,
}: InfoTableProps<T>) => (
  <div className="info-table-block">
    <div className="info-table-head">
      <h3 className="info-table-title">{title}</h3>
      <span className="info-table-count">{messages.common.paneList.count(rows.length)}</span>
      {note !== undefined && <span className="info-table-note">{note}</span>}
    </div>
    <ListTable
      label={title}
      className="info-table"
      storageKey={storageKey}
      scrollX={false}
      columns={columns}
      rows={rows}
      getRowId={getRowId}
      empty={<ListEmpty title={emptyTitle} />}
      busy={isBusy}
    />
  </div>
);
