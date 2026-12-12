import { Button, Chip, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { PartnerRoleOption } from './partner-role-draft';

const t = messages.commonCode.partnerRole;

export interface PartnerRoleConfirmDialogProps {
  released: PartnerRoleOption[];
  willHaveNoRole: boolean;
  isSaving: boolean;
  banner: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}

export const PartnerRoleConfirmDialog = ({
  released,
  willHaveNoRole,
  isSaving,
  banner,
  onConfirm,
  onClose,
}: PartnerRoleConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-cancel"
    open
    onClose={onClose}
    size="sm"
    title={t.dialog.title}
    closeOnBackdropClick={false}
    showCloseButton={false}
    footer={
      <>
        <Button variant="outlined" disabled={isSaving} onClick={onClose}>
          {t.dialog.keepEditing}
        </Button>
        <Button disabled={isSaving} loading={isSaving} onClick={onConfirm}>
          {t.dialog.confirm}
        </Button>
      </>
    }
  >
    {banner}

    <div className="users-roles-worker-dialog">
      <div className="users-roles-worker-block">
        <span className="users-roles-worker-block-caption">{t.dialog.lead}</span>
        <ul>
          {released.map((role) => (
            <li key={role.roleTypeCode}>
              {role.label}
              {!role.isKnown && (
                <>
                  {' '}
                  <Chip variant="status" status="warning" size="sm">
                    {t.unknownBadge}
                  </Chip>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p>{t.dialog.question}</p>
      {willHaveNoRole && (
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.dialog.noneLeft}
        </p>
      )}
    </div>
  </Dialog>
);
