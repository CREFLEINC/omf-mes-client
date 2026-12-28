import { AlertBanner, Button, Dialog, Icon, useToast } from '@crefle/web-ui';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import { invalidateOtherScreensAfterLocationWrite, locationKeys } from './queries';
import type { Location } from './types';

const t = messages.warehouseLocation.deleteLocation;

export interface LocationDeleteDialogProps {
  target: Location | null;
  count: number;
  onClose: () => void;
  onDeleted: () => void;
}

const failureReason = (error: unknown): string => {
  const apiError = toApiError(error);
  switch (apiError.kind) {
    case 'validation':
    case 'stateLocked':
      return apiError.errors[0]?.message ?? messages.httpError.title;
    case 'conflict':
      return apiError.message;
    case 'http':
      return apiError.message ?? messages.httpError.title;
    case 'network':
      return messages.httpError.offline;
  }
};

export const LocationDeleteDialog = ({
  target,
  count,
  onClose,
  onDeleted,
}: LocationDeleteDialogProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const alias = target?.aliasName?.trim() ?? '';

  const close = () => {
    if (saving) return;
    setFailure(null);
    onClose();
  };

  const confirm = async () => {
    if (target === null) return;
    setSaving(true);
    setFailure(null);
    try {
      await runRequest(() =>
        client.DELETE('/mdm/locations/{locationId}', {
          params: {
            path: { locationId: target.locationId },
            header: { 'Idempotency-Key': createIdempotencyKey() },
          },
        }),
      );
      await queryClient.invalidateQueries({ queryKey: locationKeys.all });
      invalidateOtherScreensAfterLocationWrite(queryClient);
      toast.show({ variant: 'success', description: t.deleted });
      onDeleted();
      onClose();
    } catch (error) {
      setFailure(failureReason(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      className="location-dialog dialog-icon-delete"
      open={target !== null}
      onClose={close}
      size="sm"
      title={t.title}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" disabled={saving} onClick={close}>
            {messages.common.cancel}
          </Button>
          <Button
            className="location-danger-filled"
            leadingIcon={<Icon name="delete" size={18} />}
            loading={saving}
            disabled={saving}
            onClick={() => void confirm()}
          >
            {t.confirm}
          </Button>
        </>
      }
    >
      {failure !== null && <AlertBanner variant="error" title={failure} />}
      {target !== null && (
        <div className="users-roles-worker-dialog">
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">{t.caption}</span>
            <strong>{target.locationCode}</strong>
            {alias !== '' && <span>{alias}</span>}
          </div>
          <p>{t.question}</p>
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {t.count(count)}
          </p>
        </div>
      )}
    </Dialog>
  );
};
