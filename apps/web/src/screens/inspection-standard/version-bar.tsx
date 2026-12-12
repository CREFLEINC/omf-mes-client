import { Button, Chip, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PopoverButton } from '../../patterns/popover-button';
import { resolveVersionStatus } from './plan-version-status';
import { VersionPane, VersionPrimaryAction, type VersionPaneProps } from './version-pane';

const t = messages.inspectionStandard;

export interface VersionBarProps extends VersionPaneProps {
  isListOpen: boolean;
  onListOpenChange: (open: boolean) => void;
  versionActions?: ReactNode;
  onHistory?: () => void;
  onCompare?: () => void;
  title?: ReactNode;
  planActive?: { isActive: boolean; disabled: boolean; onToggle: () => void };
  editing?: { label: string; actions: ReactNode };
}

export const VersionBar = ({
  isListOpen,
  onListOpenChange,
  versionActions,
  onHistory,
  onCompare,
  title,
  editing,
  planActive,
  ...props
}: VersionBarProps) => {
  const {
    versions,
    isLoading,
    loadError,
    selectedVersionId,
    onSelect,
    onCreateVersion,
    banner,
    newRevisionDisabledReason,
    newRevisionNotice,
    isCreating,
    isPublishing,
    onNewRevision,
  } = props;
  const setIsListOpen = onListOpenChange;

  const hasLoadError = loadError !== null && loadError !== undefined;
  const selected = versions.find(
    (version) => version.inspectionPlanVersionId === selectedVersionId,
  );
  const selectedStatus = selected === undefined ? null : resolveVersionStatus(selected.statusCode);

  return (
    <div className="inspection-standard-version-bar">
      {!isListOpen && banner}
      {!isListOpen && hasLoadError && loadError}

      <div
        className="inspection-standard-version-bar-row"
        data-status={
          editing === undefined && selectedStatus !== null ? selectedStatus.status : undefined
        }
      >
        {title !== undefined && <h2 className="inspection-standard-version-title">{title}</h2>}
        {editing !== undefined ? (
          <>
            <Chip variant="status" size="sm" status="warning">
              {editing.label}
            </Chip>
            <div className="inspection-standard-version-actions">{editing.actions}</div>
          </>
        ) : null}
        {editing === undefined && selected !== undefined && selectedStatus !== null && (
          <span className="inspection-standard-version-heading">
            {t.values.version(selected.planVersion)}
            <Chip variant="status" size="sm" status={selectedStatus.tone}>
              {selectedStatus.label}
            </Chip>
          </span>
        )}
        {editing === undefined && (
          <div className="inspection-standard-version-actions">
            <PopoverButton
              className="inspection-standard-version-menu"
              trigger={
                <>
                  <Icon name="layers" size={18} aria-hidden />
                  {t.versionBar.menu}
                  <Icon
                    name="expand_more"
                    size={18}
                    className="inspection-standard-version-menu-chevron"
                  />
                </>
              }
            >
              {(close) => (
                <>
                  <button
                    type="button"
                    className="inspection-standard-version-menu-item"
                    onClick={() => {
                      close();
                      setIsListOpen(true);
                    }}
                  >
                    <Icon name="list" size={20} aria-hidden />
                    {t.versionBar.openList}
                  </button>
                  {onCompare !== undefined && (
                    <button
                      type="button"
                      className="inspection-standard-version-menu-item"
                      onClick={() => {
                        close();
                        onCompare();
                      }}
                    >
                      <Icon name="compare_arrows" size={20} aria-hidden />
                      {t.actions.compareVersions}
                    </button>
                  )}
                  {onHistory !== undefined && (
                    <button
                      type="button"
                      className="inspection-standard-version-menu-item"
                      onClick={() => {
                        close();
                        onHistory();
                      }}
                    >
                      <Icon name="history" size={20} aria-hidden />
                      {t.versionSection.history}
                    </button>
                  )}
                  {planActive !== undefined && (
                    <button
                      type="button"
                      className={`inspection-standard-version-menu-item${planActive.isActive ? ' is-stop' : ''}`}
                      disabled={planActive.disabled}
                      onClick={() => {
                        close();
                        planActive.onToggle();
                      }}
                    >
                      <Icon name={planActive.isActive ? 'block' : 'replay'} size={20} aria-hidden />
                      {planActive.isActive
                        ? t.versionBar.planDeactivate
                        : t.versionBar.planReactivate}
                    </button>
                  )}
                </>
              )}
            </PopoverButton>
            {versionActions}
            {!isLoading &&
              !hasLoadError &&
              selectedStatus?.status !== 'draft' &&
              newRevisionNotice === null && (
                <VersionPrimaryAction
                  emphasized
                  hasVersions={versions.length > 0}
                  newRevisionDisabledReason={newRevisionDisabledReason}
                  newRevisionNotice={newRevisionNotice}
                  isCreating={isCreating}
                  isPublishing={isPublishing}
                  onNewRevision={onNewRevision}
                  onCreateVersion={onCreateVersion}
                />
              )}
          </div>
        )}
      </div>

      {isListOpen && (
        <Dialog
          open
          size="lg"
          aria-label={t.versionBar.openList}
          closeOnBackdropClick={false}
          showCloseButton={false}
          onClose={() => setIsListOpen(false)}
        >
          <div className="inspection-standard-version-dialog">
            <div className="inspection-standard-section-head">
              <h2 className="pane-title">{t.versionBar.openList}</h2>
              {!isLoading && !hasLoadError && newRevisionNotice === null && (
                <VersionPrimaryAction
                  emphasized
                  size="sm"
                  hasVersions={versions.length > 0}
                  newRevisionDisabledReason={newRevisionDisabledReason}
                  newRevisionNotice={newRevisionNotice}
                  isCreating={isCreating}
                  isPublishing={isPublishing}
                  onNewRevision={onNewRevision}
                  onCreateVersion={() => {
                    onCreateVersion();
                    setIsListOpen(false);
                  }}
                />
              )}
            </div>
            <VersionPane
              {...props}
              hideActions
              onSelect={(inspectionPlanVersionId) => {
                onSelect(inspectionPlanVersionId);
                setIsListOpen(false);
              }}
            />
            <div className="inspection-standard-dialog-close">
              {newRevisionNotice !== null && (
                <p className="inspection-standard-notice-label">
                  <Icon name="info" size={18} aria-hidden />
                  {newRevisionNotice}
                </p>
              )}
              <Button variant="outlined" onClick={() => setIsListOpen(false)}>
                {t.versionBar.close}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
