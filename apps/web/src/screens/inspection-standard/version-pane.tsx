import { Button, Chip, type Column, EmptyState, Icon, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DisabledAction } from './disabled-action';
import { resolveVersionStatus } from './plan-version-status';
import type { InspectionPlanVersion } from './types';

const t = messages.inspectionStandard;

export interface VersionPrimaryActionProps {
  hasVersions: boolean;
  newRevisionDisabledReason: string | null;
  newRevisionNotice: string | null;
  isCreating: boolean;
  isPublishing: boolean;
  onNewRevision: () => void;
  onCreateVersion: () => void;
  emphasized?: boolean;
  size?: 'sm' | 'md';
}

export const VersionPrimaryAction = ({
  hasVersions,
  newRevisionDisabledReason,
  newRevisionNotice,
  isCreating,
  isPublishing,
  onNewRevision,
  onCreateVersion,
  emphasized = false,
  size = 'md',
}: VersionPrimaryActionProps) => {
  const variant = emphasized ? 'filled' : 'outlined';
  const icon = <Icon name="add" size={18} />;

  if (!hasVersions) {
    return (
      <div className="field-cell">
        <Button
          variant={variant}
          size={size}
          leadingIcon={icon}
          disabled={isCreating}
          onClick={onCreateVersion}
        >
          {t.actions.createVersion}
        </Button>
      </div>
    );
  }

  if (newRevisionNotice !== null) {
    return (
      <span className="field-note inspection-standard-new-revision-notice">
        <Icon name="info" size={18} aria-hidden />
        {newRevisionNotice}
      </span>
    );
  }

  if (newRevisionDisabledReason !== null) {
    return <DisabledAction label={t.actions.newRevision} reason={newRevisionDisabledReason} />;
  }

  return (
    <div className="field-cell">
      <Button
        variant={variant}
        size={size}
        leadingIcon={icon}
        disabled={isPublishing}
        onClick={onNewRevision}
      >
        {t.actions.newRevision}
      </Button>
    </div>
  );
};

export interface VersionPaneProps {
  versions: InspectionPlanVersion[];
  isLoading: boolean;
  isPlanSelected: boolean;
  selectedVersionId: number | null;
  onSelect: (inspectionPlanVersionId: number) => void;
  loadError: ReactNode;
  newRevisionDisabledReason: string | null;
  newRevisionNotice: string | null;
  isCreating: boolean;
  isPublishing: boolean;
  onNewRevision: () => void;
  onCreateVersion: () => void;
  banner: ReactNode;
  hideActions?: boolean;
}

export const VersionPane = ({
  versions,
  isLoading,
  isPlanSelected,
  selectedVersionId,
  onSelect,
  loadError,
  newRevisionDisabledReason,
  newRevisionNotice,
  isCreating,
  isPublishing,
  onNewRevision,
  onCreateVersion,
  banner,
  hideActions = false,
}: VersionPaneProps) => {
  const columns: Column<InspectionPlanVersion>[] = [
    {
      key: 'planVersion',
      header: t.fields.planVersion,
      render: (row) => (
        <button
          type="button"
          className="inspection-standard-plan-open"
          aria-current={row.inspectionPlanVersionId === selectedVersionId ? 'true' : undefined}
          onClick={() => onSelect(row.inspectionPlanVersionId)}
        >
          {t.values.version(row.planVersion)}
        </button>
      ),
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      render: (row) => {
        const status = resolveVersionStatus(row.statusCode);

        return (
          <span className="inspection-standard-status-cell">
            <Chip variant="status" status={status.tone}>
              {status.label}
            </Chip>
          </span>
        );
      },
    },
  ];

  const hasLoadError = loadError !== null && loadError !== undefined;

  const listSlot = (): ReactNode => {
    if (!isPlanSelected) {
      return <EmptyState size="sm" title={t.empty.planNotSelected} />;
    }

    if (hasLoadError) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.versions}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        className="inspection-queue-table inspection-standard-plan-rows"
        onClick={(event) => {
          const target = event.target as Element;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.inspection-standard-plan-open')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={columns}
          rows={versions}
          getRowId={(row) => String(row.inspectionPlanVersionId)}
          empty={
            <EmptyState
              size="sm"
              live
              title={t.empty.versionNoneTitle}
              description={t.empty.versionNoneDescription}
            />
          }
        />
      </div>
    );
  };

  const hasVersions = versions.length > 0;

  return (
    <section className="pane" aria-label={t.panes.version}>
      {banner}

      {!hideActions && isPlanSelected && !isLoading && !hasLoadError && (
        <div className="filter-bar">
          <VersionPrimaryAction
            hasVersions={hasVersions}
            newRevisionDisabledReason={newRevisionDisabledReason}
            newRevisionNotice={newRevisionNotice}
            isCreating={isCreating}
            isPublishing={isPublishing}
            onNewRevision={onNewRevision}
            onCreateVersion={onCreateVersion}
          />
        </div>
      )}

      {listSlot()}
    </section>
  );
};
