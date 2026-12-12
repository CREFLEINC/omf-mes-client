import { Button, Checkbox, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { ListEmpty } from '../../patterns/list-empty';
import type { RoleChoice } from './role-assign-draft';

const t = messages.usersRoles;

export interface RoleAssignPaneProps {
  choices: RoleChoice[];
  isLoading: boolean;
  optionsNotice: ReactNode;
  loadError: ReactNode;
  banner: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  onToggle: (roleId: number) => void;
  onSave: () => void;
  onCancel: () => void;
  showActions?: boolean;
}

export const RoleAssignPane = ({
  choices,
  isLoading,
  optionsNotice,
  loadError,
  banner,
  isDirty,
  isSaving,
  onToggle,
  onSave,
  onCancel,
  showActions = true,
}: RoleAssignPaneProps) => {
  const lockedNoteId = useId();
  const hasLocked = choices.some((choice) => choice.isLocked);

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.roleAssign}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (choices.length === 0) {
      return (
        <ListEmpty
          live
          icon="badge"
          title={t.assign.empty.none}
          description={t.assign.empty.noneDescription}
        />
      );
    }

    return (
      <div className="check-group users-roles-role-list">
        {choices.map((choice) => (
          <Checkbox
            key={choice.roleId}
            checked={choice.isSelected}
            disabled={choice.isLocked}
            aria-describedby={choice.isLocked ? lockedNoteId : undefined}
            onChange={() => {
              onToggle(choice.roleId);
            }}
          >
            <span className="role-choice-name">{choice.label}</span>
          </Checkbox>
        ))}
      </div>
    );
  };

  return (
    <section className="pane users-roles-pane" aria-label={t.panes.roleAssign}>
      <h3 className="pane-title">{t.panes.roleAssign}</h3>
      {banner}
      {optionsNotice}

      {listSlot()}

      {hasLocked && (
        <p id={lockedNoteId} className="field-note">
          {t.assign.lockedInactiveNote}
        </p>
      )}

      {showActions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {t.actions.saveRoles}
          </Button>
        </div>
      )}
    </section>
  );
};
