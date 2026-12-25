import type { Column } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import { InfoTable } from '../../patterns/info-facts';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

export const DetailSection = ({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <section aria-label={title} className="work-order-progress-section">
    <div className="info-table-head">
      <h3 className="info-table-title">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);

export interface DetailTableProps<T> {
  title: string;
  storageKey: string;
  columns: Column<T>[];
  rows: readonly T[];
  getRowId: (row: T) => string;
  loadingText: string;
  emptyText: string;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
}

export const DetailTable = <T,>({
  title,
  storageKey,
  columns,
  rows,
  getRowId,
  loadingText,
  emptyText,
  isPending,
  error,
  onRetry,
}: DetailTableProps<T>) => {
  if (error !== null && error !== undefined) {
    return (
      <DetailSection title={title}>
        <LoadErrorAlert error={error} onRetry={onRetry} />
      </DetailSection>
    );
  }

  if (isPending) {
    return (
      <DetailSection title={title}>
        <p role="status" className="field-note">
          {loadingText}
        </p>
      </DetailSection>
    );
  }

  if (rows.length === 0) {
    return (
      <DetailSection title={title}>
        <p className="field-note">{emptyText}</p>
      </DetailSection>
    );
  }

  return (
    <InfoTable
      title={title}
      storageKey={storageKey}
      columns={columns}
      rows={[...rows]}
      getRowId={getRowId}
      emptyTitle={emptyText}
    />
  );
};
