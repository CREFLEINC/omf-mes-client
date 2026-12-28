import {
  Button,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import type { PagedSource } from '../../patterns/select';
import type { ApproverOption } from './approver-options';
import { DisabledAction } from './disabled-action';
import { describeApprover } from './lookups';
import { SelectField } from './select-field';
import {
  duplicateApproverIds,
  stepAddBlockedReason,
  stepRemoveBlockedReason,
  type StepDraft,
} from './step-draft';

const t = messages.approvalRoute;

export const STEP_COLUMN_WIDTH = {
  stepNo: '12%',
  approverStatus: '18%',
  rowActions: '24%',
} as const;

export interface StepPaneProps {
  drafts: StepDraft[] | null;
  isLoading: boolean;
  loadError: ReactNode;
  banner: ReactNode;
  approverSource: PagedSource;
  isLocked: boolean;
  saveDisabledReason: string | null;
  onAdd: (approver: ApproverOption) => void;
  onRemove: (draftId: string) => void;
  onReorder: (from: number, to: number) => void;
  onSave: () => void;
}

export const StepPane = ({
  drafts,
  isLoading,
  loadError,
  banner,
  approverSource,
  isLocked,
  saveDisabledReason,
  onAdd,
  onRemove,
  onReorder,
  onSave,
}: StepPaneProps) => {
  const [selectedApprover, setSelectedApprover] = useState<ApproverOption | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const removeReasonId = useId();

  const addDisabledReason = stepAddBlockedReason(selectedApprover);
  const removeDisabledReason = stepRemoveBlockedReason(drafts?.length ?? 0);
  const duplicated = duplicateApproverIds(drafts ?? []);

  const columns: Column<StepDraft>[] = [
    {
      key: 'stepNo',
      header: t.fields.stepNo,
      width: STEP_COLUMN_WIDTH.stepNo,
      align: 'center',
      render: (_step, index) => String(index + 1),
    },
    {
      key: 'approver',
      header: t.fields.approver,
      align: 'center',
      render: (step) => (
        <>
          <span>{describeApprover(step)}</span>
          {!step.approverIsActive && (
            <span className="field-error">{t.notes.approverInactiveWarning}</span>
          )}
          {step.approverUserId !== null && duplicated.has(step.approverUserId) && (
            <span className="field-note">{t.notes.approverDuplicateWarning}</span>
          )}
        </>
      ),
    },
    {
      key: 'approverStatus',
      header: t.fields.approverStatus,
      width: STEP_COLUMN_WIDTH.approverStatus,
      align: 'center',
      render: (step) => <UsageChip isActive={step.approverIsActive} />,
    },
    {
      key: 'rowActions',
      header: t.fields.stepRowActions,
      width: STEP_COLUMN_WIDTH.rowActions,
      align: 'center',
      render: (step, index) => (
        <span className="approval-route-step-actions">
          <IconButton
            icon="arrow_upward"
            size="sm"
            aria-label={t.actions.moveUp}
            disabled={isLocked || index === 0}
            onClick={() => {
              onReorder(index, index - 1);
            }}
          />
          <IconButton
            icon="arrow_downward"
            size="sm"
            aria-label={t.actions.moveDown}
            disabled={isLocked || index === (drafts?.length ?? 0) - 1}
            onClick={() => {
              onReorder(index, index + 1);
            }}
          />
          <span
            className="approval-route-step-remove-tip"
            title={removeDisabledReason ?? undefined}
          >
            <IconButton
              icon="delete"
              size="sm"
              aria-label={t.actions.removeStep(index + 1)}
              disabled={isLocked || removeDisabledReason !== null}
              aria-describedby={removeDisabledReason === null ? undefined : removeReasonId}
              onClick={() => {
                if (removeDisabledReason !== null) return;

                onRemove(step.draftId);
              }}
            />
          </span>
        </span>
      ),
    },
  ];

  const stepsSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading || drafts === null) {
      return (
        <div role="status" aria-label={t.loading.steps}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <Table
        density="compact"
        columns={columns}
        rows={drafts}
        getRowId={(step) => step.draftId}
        empty={
          <EmptyState
            size="sm"
            live
            title={t.empty.noStepsTitle}
            description={t.empty.noStepsDescription}
          />
        }
      />
    );
  };

  const handleAdd = (): void => {
    if (selectedApprover === null) return;

    onAdd(selectedApprover);
    setSelectedApprover(null);
    setIsAdding(false);
  };

  const handleCancelAdd = (): void => {
    setSelectedApprover(null);
    setIsAdding(false);
  };

  return (
    <section className="pane approval-route-steps" aria-label={t.panes.steps}>
      <div className="pane-heading-row approval-route-steps-heading">
        <h2 className="pane-title">{t.panes.steps}</h2>
        {drafts !== null && drafts.length > 0 && (
          <span className="po-board-list-count">{t.values.stepCountOf(drafts.length)}</span>
        )}
        {drafts !== null && drafts.length > 0 && removeDisabledReason !== null && (
          <span id={removeReasonId} className="visually-hidden">
            {removeDisabledReason}
          </span>
        )}
        {drafts !== null && (
          <Button
            className="approval-route-steps-add"
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="add" size={18} />}
            disabled={isLocked}
            aria-expanded={isAdding}
            onClick={() => {
              setIsAdding(true);
            }}
          >
            {t.actions.addStep}
          </Button>
        )}
      </div>
      <div className="banner-slot">{banner}</div>

      {stepsSlot()}

      {drafts !== null && isAdding && (
        <div className="filter-bar approval-route-step-add">
          <SelectField
            className="approval-route-approver-field"
            required
            label={t.fields.approverSelect}
            placeholder={t.fields.approverPlaceholder}
            options={[]}
            paged={approverSource}
            value={selectedApprover?.value ?? ''}
            disabled={isLocked}
            onChange={() => undefined}
            onOptionChange={(option) => setSelectedApprover(option.data as ApproverOption)}
          />

          <div className="field-cell field-cell-unlabeled approval-route-step-add-actions">
            <Button disabled={isLocked || addDisabledReason !== null} onClick={handleAdd}>
              {t.actions.confirmAddStep}
            </Button>
            <Button variant="outlined" disabled={isLocked} onClick={handleCancelAdd}>
              {messages.common.cancel}
            </Button>
          </div>
        </div>
      )}

      {drafts !== null && (
        <div className="form-actions">
          {saveDisabledReason === null ? (
            <Button variant="filled" loading={isLocked} disabled={isLocked} onClick={onSave}>
              {t.actions.saveSteps}
            </Button>
          ) : saveDisabledReason === t.actionReasons.stepSaveNoChanges ? (
            <Button variant="filled" disabled>
              {t.actions.saveSteps}
            </Button>
          ) : (
            <DisabledAction
              variant="filled"
              label={t.actions.saveSteps}
              reason={saveDisabledReason}
            />
          )}
        </div>
      )}
    </section>
  );
};
