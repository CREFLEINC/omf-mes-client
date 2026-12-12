import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { Location } from './types';

const t = messages.warehouseLocation.deactivate;

export interface DeactivateConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
  mode?: 'deactivate' | 'activate';
  location?: { target: Pick<Location, 'locationCode' | 'aliasName'>; count: number } | undefined;
  warehouse?: { code: string; name: string } | undefined;
  notice?: ReactNode;
  confirmDisabled?: boolean;
}

export const DeactivateConfirmDialog = ({
  open,
  onClose,
  onConfirm,
  isSaving,
  banner,
  mode = 'deactivate',
  location,
  warehouse,
  notice,
  confirmDisabled = false,
}: DeactivateConfirmDialogProps) => {
  const deactivating = mode === 'deactivate';
  const copy = deactivating ? t : messages.warehouseLocation.activate;
  const hasTarget = location !== undefined || warehouse !== undefined;
  const tone = deactivating ? 'warning' : 'info';
  const body =
    warehouse !== undefined
      ? {
          code: warehouse.code,
          name: warehouse.name,
          question: copy.warehouseQuestion,
          note: deactivating ? t.warehouseLine : null,
        }
      : location !== undefined
        ? {
            code: location.target.locationCode,
            name: location.target.aliasName,
            question: copy.question,
            note: deactivating || location.count > 1 ? copy.count(location.count) : null,
          }
        : null;
  const note = body === null ? (deactivating ? t.description : null) : body.note;
  const alias = body?.name?.trim() ?? '';

  return (
    <Dialog
      className={`location-dialog ${deactivating ? 'dialog-icon-block' : 'dialog-icon-restart'}`}
      open={open}
      onClose={onClose}
      size="sm"
      title={warehouse === undefined ? copy.title : copy.warehouseTitle}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            leadingIcon={
              !hasTarget ? undefined : (
                <Icon name={deactivating ? 'block' : 'restart_alt'} size={18} />
              )
            }
            loading={isSaving}
            disabled={isSaving || confirmDisabled}
            onClick={onConfirm}
          >
            {copy.confirm}
          </Button>
        </>
      }
    >
      {banner}
      <div className="users-roles-worker-dialog">
        {body !== null && (
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">{copy.caption}</span>
            <strong>{body.code}</strong>
            {alias !== '' && <span>{alias}</span>}
            {warehouse !== undefined && notice}
          </div>
        )}
        <p>{body === null ? copy.question : body.question}</p>
        {note !== null && (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone={tone}>
            <Icon name={tone} size={16} aria-hidden />
            {note}
          </p>
        )}
      </div>
    </Dialog>
  );
};
