import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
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
      align: 'center',
      render: (row) => t.values.revision(row.routingVersion),
    },
    {
      key: 'routingCode',
      header: t.fields.routingCode,
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.routingCode}>
          {row.routingCode}
        </CutHint>
      ),
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      width: '96px',
      align: 'center',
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
      <ListTable
        label={t.panes.revision}
        storageKey="omf-mes:routing:revision-columns"
        fitContent
        columns={columns}
        rows={revisions}
        getRowId={(row) => String(row.routingId)}
        pick={{
          currentId: selectedRoutingId === null ? null : String(selectedRoutingId),
          label: (row) => t.actions.viewDetailLabel(t.values.revision(row.routingVersion)),
          onPick: onViewDetail,
        }}
      />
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
              size="sm"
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
