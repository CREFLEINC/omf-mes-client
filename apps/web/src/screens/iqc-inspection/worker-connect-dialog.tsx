import { Button, Dialog, TextField, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { sessionKeys } from '../../patterns/session';
import { describeLoadError } from '../users-roles/load-error-banner';
import { FieldLabel } from './field-label';

type AppUserWorker = components['schemas']['AppUserWorker'];

const t = messages.usersRoles.workerLink;

const WORKER_FIELD = 'workerId';

export interface WorkerConnectDialogProps {
  appUserId: number;
  onClose: () => void;
}

export const WorkerConnectDialog = ({ appUserId, onClose }: WorkerConnectDialogProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputId = useId();
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [workerNo, setWorkerNo] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const write = useMasterWrite<number, AppUserWorker>({
    request: (workerId, headers) =>
      client.PUT('/app/users/{appUserId}/worker', {
        params: { path: { appUserId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { workerId },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [WORKER_FIELD],
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
      // ui-check-ignore: C-13 사용자 관리의 연결 알림과 같은 「사번 · 이름」 표기
      const summary = `${saved.workerNo ?? ''} · ${saved.workerName ?? ''}`;
      toast.show({ variant: 'success', description: t.linkedToast(summary) });
      onClose();
    },
  });

  const inputError = localError ?? write.fieldErrors[WORKER_FIELD];
  const isBusy = isLookingUp || write.isSaving;

  useEffect(() => {
    if (inputError === undefined) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputError]);

  const close = (): void => {
    if (!isBusy) onClose();
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = workerNo.trim();
    if (trimmed === '') {
      setLocalError(t.workerNoRequired);
      return;
    }
    setLocalError(null);
    write.reset();
    setIsLookingUp(true);
    try {
      const found = await runRequest(() =>
        client.GET('/mdm/workers', {
          params: { query: { workerNo: trimmed, includeInactive: false, page: 1, size: 2 } },
        }),
      ).then((response) => response.items.find((worker) => worker.workerNo === trimmed));
      if (found === undefined) {
        setLocalError(t.notFound);
        return;
      }
      if (found.appUserId != null && found.appUserId !== appUserId) {
        setLocalError(t.linkedElsewhere);
        return;
      }
      write.write(found.workerId);
    } catch (error) {
      setLocalError(describeLoadError(toApiError(error)));
    } finally {
      setIsLookingUp(false);
    }
  };

  return (
    <Dialog
      className="dialog-icon-link"
      open
      onClose={close}
      size="sm"
      title={t.connect}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <>
          <Button type="button" variant="outlined" disabled={isBusy} onClick={close}>
            {messages.common.cancel}
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={isBusy}
            disabled={isBusy || workerNo.trim() === ''}
          >
            {t.submitConnect}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="users-roles-worker-dialog"
        onSubmit={(event) => void submit(event)}
      >
        {write.error !== null && <SaveErrorBanner error={write.error} />}
        <div className="users-roles-worker-dialog-field">
          <FieldLabel htmlFor={inputId} label={t.inputLabel} required />
          <TextField
            ref={inputRef}
            id={inputId}
            aria-required="true"
            fullWidth
            autoFocus
            placeholder={t.inputPlaceholder}
            value={workerNo}
            onChange={(event) => {
              setWorkerNo(event.target.value);
              setLocalError(null);
              if (write.error !== null) write.reset();
            }}
            disabled={isBusy}
            error={inputError}
          />
        </div>
      </form>
    </Dialog>
  );
};
