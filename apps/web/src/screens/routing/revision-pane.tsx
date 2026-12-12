import { Button, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { DisabledAction } from './disabled-action';
import { resolveRoutingStatus } from './routing-status';
import type { Routing } from './types';

const t = messages.routing;

export interface RevisionPaneProps {
  revisions: Routing[];
  isLoading: boolean;
  isItemSelected: boolean;
  selectedRoutingId: number | null;
  onViewDetail: (row: Routing) => void;
  loadError: ReactNode;
  newRevisionDisabledReason: string | null;
  isCreating: boolean;
  isPublishing: boolean;
  onNewRevision: () => void;
  onCreateRouting: () => void;
  banner: ReactNode;
  showActions?: boolean;
  onSetDefault?: (row: Routing) => void;
}

export interface RevisionActionsProps {
  hasRevisions: boolean;
  newRevisionDisabledReason: string | null;
  isCreating: boolean;
  isPublishing: boolean;
  onNewRevision: () => void;
  onCreateRouting: () => void;
}

export const RevisionActions = ({
  hasRevisions,
  newRevisionDisabledReason,
  isCreating,
  isPublishing,
  onNewRevision,
  onCreateRouting,
}: RevisionActionsProps) => {
  if (!hasRevisions) {
    return (
      <div className="field-cell">
        <Button variant="outlined" disabled={isCreating} onClick={onCreateRouting}>
          {t.actions.createRouting}
        </Button>
      </div>
    );
  }

  if (newRevisionDisabledReason !== null) {
    return (
      <DisabledAction label={t.actions.newRevision} reason={newRevisionDisabledReason} quiet />
    );
  }

  return (
    <div className="field-cell">
      <Button variant="outlined" disabled={isPublishing} onClick={onNewRevision}>
        {t.actions.newRevision}
      </Button>
    </div>
  );
};

export const RevisionPane = ({
  revisions,
  isLoading,
  isItemSelected,
  selectedRoutingId,
  onViewDetail,
  loadError,
  newRevisionDisabledReason,
  isCreating,
  isPublishing,
  onNewRevision,
  onCreateRouting,
  banner,
  showActions = true,
  onSetDefault,
}: RevisionPaneProps) => {
  const defaultSelectId = useId();
  const columns: Column<Routing>[] = [
    {
      key: 'routingVersion',
      header: t.fields.revision,
      width: '96px',
      render: (row) => (
        <button
          type="button"
          className="inspection-standard-plan-open routing-revision-open"
          aria-label={t.actions.viewDetailLabel(t.values.revision(row.routingVersion))}
          aria-current={row.routingId === selectedRoutingId ? 'true' : undefined}
          onClick={() => onViewDetail(row)}
        >
          {t.values.revision(row.routingVersion)}
        </button>
      ),
    },
    { key: 'routingCode', header: t.fields.routingCode },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '96px',
      render: (row) => {
        const status = resolveRoutingStatus(row.statusCode);

        return (
          <Chip variant="status" size="sm" status={status.tone}>
            {status.label}
          </Chip>
        );
      },
    },
    {
      key: 'confirmedAt',
      header: t.fields.confirmedAt,
      align: 'center',
      width: '160px',
      render: (row) => formatPlantDateTime(row.confirmedAt) ?? t.values.empty,
    },
  ];

  const ordered = useColumnOrder('omf-mes:routing:revision-columns:order', columns);
  const resizable = useColumnWidths('omf-mes:routing:revision-columns', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const listSlot = (): ReactNode => {
    if (!isItemSelected) {
      return <EmptyState size="sm" title={t.empty.itemNotSelected} />;
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.revisions}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (revisions.length === 0) {
      return (
        <div className="routing-detail-empty">
          <EmptyState
            size="sm"
            live
            icon={<PaneEmptyIcon name="layers" />}
            title={t.empty.revisionNoneTitle}
            description={t.empty.revisionNoneDescription}
          />
        </div>
      );
    }

    return (
      <div
        ref={fit.ref}
        className="inspection-queue-table inspection-standard-plan-rows inspection-standard-table-box wide-table routing-revision-rows"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target as Element;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.routing-revision-open')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={revisions}
          getRowId={(row) => String(row.routingId)}
        />
      </div>
    );
  };

  const hasRevisions = revisions.length > 0;
  const confirmedRevisions = revisions.filter(
    (row) => resolveRoutingStatus(row.statusCode).status === 'confirmed',
  );
  const defaultRevision = revisions.find((row) => row.isDefault === true) ?? null;

  return (
    <section className="pane routing-revision-pane" aria-label={t.panes.revision}>
      {banner}

      {isItemSelected && showActions && (
        <div className="filter-bar">
          <RevisionActions
            hasRevisions={hasRevisions}
            newRevisionDisabledReason={newRevisionDisabledReason}
            isCreating={isCreating}
            isPublishing={isPublishing}
            onNewRevision={onNewRevision}
            onCreateRouting={onCreateRouting}
          />
        </div>
      )}

      {onSetDefault !== undefined &&
        isItemSelected &&
        !isLoading &&
        (loadError === null || loadError === undefined) &&
        hasRevisions && (
          <div className="routing-default-line">
            <label className="field-label" htmlFor={defaultSelectId}>
              {t.values.defaultSelect}
            </label>
            <Select
              id={defaultSelectId}
              options={confirmedRevisions.map((row) => ({
                value: String(row.routingId),
                label: t.values.revision(row.routingVersion),
              }))}
              value={defaultRevision === null ? null : String(defaultRevision.routingId)}
              placeholder={
                confirmedRevisions.length === 0 ? t.values.defaultNoConfirmed : t.values.defaultNone
              }
              disabled={confirmedRevisions.length === 0}
              onChange={(value) => {
                const row = confirmedRevisions.find((entry) => String(entry.routingId) === value);
                if (row !== undefined && row.isDefault !== true) onSetDefault(row);
              }}
            />
          </div>
        )}

      {listSlot()}
    </section>
  );
};
