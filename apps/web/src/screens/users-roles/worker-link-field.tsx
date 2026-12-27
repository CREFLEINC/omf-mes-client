import { Button, Chip, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { sessionKeys } from '../../patterns/session';
import { FieldLabel } from './field-label';
import { describeLoadError, LoadErrorBanner } from './load-error-banner';

type AppUserWorker = components['schemas']['AppUserWorker'];

const t = messages.usersRoles.workerLink;

export const workerLinkKey = (appUserId: number) =>
  ['users-roles-users', 'worker', appUserId] as const;

const workerDetailKey = (workerId: number) =>
  ['users-roles-users', 'worker-detail', workerId] as const;

const WORKER_FIELD = 'workerId';

type PickMode = 'connect' | 'change';

type ApiClient = ReturnType<typeof useApiClient>['client'];

export const findLinkableWorker = async (
  client: ApiClient,
  workerNo: string,
  appUserId: number | null,
): Promise<{ workerId: number } | { error: string }> => {
  try {
    const response = await runRequest(() =>
      client.GET('/mdm/workers', {
        params: { query: { workerNo, includeInactive: false, page: 1, size: 2 } },
      }),
    );
    const found = response.items.find((worker) => worker.workerNo === workerNo);
    if (found === undefined) return { error: t.noActiveWorker };
    if (found.appUserId != null && found.appUserId !== appUserId)
      return { error: t.linkedElsewhere };
    return { workerId: found.workerId };
  } catch (error) {
    return { error: describeLoadError(toApiError(error)) };
  }
};

export const WorkerNoError = ({ message }: { message: string }) => (
  <span
    className="iqc-inspection-action-note users-roles-dialog-note users-roles-worker-no-error"
    data-tone="warning"
  >
    <Icon name="warning" size={16} aria-hidden />
    {message}
  </span>
);

export interface WorkerLinkFieldProps {
  appUserId: number;
  departmentLabel: (departmentId: number) => string;
}

const departmentMeta = (department: string): { label: string; value: string }[] => {
  const [code, ...rest] = department.split(' · ');
  if (rest.length === 0) return [{ label: t.metaLabels.department, value: department }];
  return [
    { label: t.metaLabels.departmentCode, value: code ?? '' },
    { label: t.metaLabels.departmentName, value: rest.join(' · ') },
  ];
};

const WorkerBlock = ({
  name,
  meta,
  caption,
}: {
  name: string;
  meta: readonly { label: string; value: string }[];
  caption?: string;
}) => (
  <div className="users-roles-worker-block">
    {caption !== undefined && <span className="users-roles-worker-block-caption">{caption}</span>}
    <strong>{name}</strong>
    <div className="users-roles-worker-block-meta">
      {meta.map(({ label, value }) => (
        <span key={label} className="users-roles-worker-link-meta">
          <span className="users-roles-worker-link-meta-label">{label}</span>
          {value}
        </span>
      ))}
    </div>
  </div>
);

export const WorkerLinkField = ({ appUserId, departmentLabel }: WorkerLinkFieldProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputId = useId();
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickMode, setPickMode] = useState<PickMode | null>(null);
  const [workerNo, setWorkerNo] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isUnlinkOpen, setIsUnlinkOpen] = useState(false);

  const link = useQuery({
    queryKey: workerLinkKey(appUserId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/users/{appUserId}/worker', { params: { path: { appUserId } }, signal }),
      ),
  });

  const current = link.data;
  const linkedId = current?.workerId ?? null;

  const detail = useQuery({
    queryKey: workerDetailKey(linkedId ?? 0),
    enabled: linkedId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/workers/{workerId}', {
          params: { path: { workerId: linkedId ?? 0 } },
          signal,
        }),
      ),
  });

  const departmentId = detail.data?.worker.departmentId ?? null;
  const department = departmentId === null ? t.noDepartment : departmentLabel(departmentId);

  const write = useMasterWrite<number | null, AppUserWorker>({
    request: (workerId, headers) =>
      client.PUT('/app/users/{appUserId}/worker', {
        params: { path: { appUserId }, header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { workerId },
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [WORKER_FIELD],
    onSuccess: (saved) => {
      queryClient.setQueryData(workerLinkKey(appUserId), saved);
      void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
      setPickMode(null);
      setIsUnlinkOpen(false);
      toast.show({
        variant: 'success',
        description:
          saved.workerId === null
            ? t.unlinkedToast
            : t.linkedToast(`${saved.workerNo ?? ''} · ${saved.workerName ?? ''}`),
      });
    },
  });

  const inputError = localError ?? write.fieldErrors[WORKER_FIELD];
  const isBusy = isLookingUp || write.isSaving;

  useEffect(() => {
    if (inputError === undefined) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputError]);

  const openPick = (mode: PickMode): void => {
    write.reset();
    setWorkerNo('');
    setLocalError(null);
    setPickMode(mode);
  };

  const closePick = (): void => {
    if (isBusy) return;
    write.reset();
    setPickMode(null);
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
      const result = await findLinkableWorker(client, trimmed, appUserId);
      if ('error' in result) {
        setLocalError(result.error);
        return;
      }
      write.write(result.workerId);
    } finally {
      setIsLookingUp(false);
    }
  };

  const isLinked = current !== undefined && linkedId !== null;
  const linkedName = current?.workerName ?? '';
  const linkedNo = current?.workerNo ?? '';

  return (
    <section className="users-roles-worker-link" aria-label={t.title}>
      <div className="users-roles-worker-link-head">
        <h3 className="users-roles-worker-link-title">
          {current !== undefined && linkedId === null ? t.titleUnlinked : t.title}
        </h3>
        {current !== undefined && (
          <div className="users-roles-worker-link-actions">
            {isLinked ? (
              <>
                <Button
                  variant="outlined"
                  size="sm"
                  className="app-button-neutral"
                  leadingIcon={<Icon name="manage_accounts" size={18} />}
                  onClick={() => {
                    openPick('change');
                  }}
                >
                  {t.change}
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  className="app-button-neutral"
                  leadingIcon={<Icon name="link_off" size={18} />}
                  onClick={() => {
                    write.reset();
                    setIsUnlinkOpen(true);
                  }}
                >
                  {t.unlink}
                </Button>
              </>
            ) : (
              <Button
                variant="outlined"
                size="sm"
                className="app-button-neutral"
                leadingIcon={<Icon name="link" size={18} />}
                onClick={() => {
                  openPick('connect');
                }}
              >
                {t.connect}
              </Button>
            )}
          </div>
        )}
      </div>

      {link.isError && <LoadErrorBanner error={link.error} onRetry={() => void link.refetch()} />}

      {current !== undefined && (
        <>
          <div className="users-roles-worker-link-row">
            <div className="users-roles-worker-link-summary">
              <Chip variant="status" size="sm" status={isLinked ? 'success' : 'idle'}>
                {isLinked ? t.linked : t.unlinked}
              </Chip>
              {isLinked ? (
                <>
                  <strong>{linkedName}</strong>
                  {[
                    { label: t.metaLabels.workerNo, value: linkedNo },
                    ...departmentMeta(department),
                  ].map(({ label, value }) => (
                    <span key={label} className="users-roles-worker-link-meta">
                      <span className="users-roles-worker-link-meta-label">{label}</span>
                      {value}
                    </span>
                  ))}
                </>
              ) : (
                <span
                  className="iqc-inspection-action-note users-roles-dialog-note"
                  data-tone="info"
                >
                  <Icon name="info" size={16} aria-hidden />
                  {t.hintUnlinked}
                </span>
              )}
            </div>
          </div>
        </>
      )}

      <Dialog
        className={pickMode === 'change' ? 'dialog-icon-edit' : 'dialog-icon-link'}
        open={pickMode !== null}
        onClose={closePick}
        size="md"
        title={pickMode === 'change' ? t.change : t.connect}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          pickMode !== null && (
            <>
              <Button type="button" variant="outlined" disabled={isBusy} onClick={closePick}>
                {messages.common.cancel}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={isBusy}
                disabled={isBusy || workerNo.trim() === ''}
              >
                {pickMode === 'change' ? t.submitChange : t.submitConnectDialog}
              </Button>
            </>
          )
        }
      >
        {pickMode !== null && (
          <form
            id={formId}
            className="users-roles-worker-dialog"
            onSubmit={(event) => void submit(event)}
          >
            {write.error !== null && <SaveErrorBanner error={write.error} />}
            {pickMode === 'change' && (
              <WorkerBlock
                caption={t.currentCaption}
                name={linkedName}
                meta={[
                  { label: t.metaLabels.workerNo, value: linkedNo },
                  ...departmentMeta(department),
                ]}
              />
            )}
            <div className="users-roles-worker-dialog-field">
              <FieldLabel
                htmlFor={inputId}
                label={pickMode === 'change' ? t.inputLabelChange : t.inputLabelConnect}
                required
              />
              <TextField
                ref={inputRef}
                id={inputId}
                fullWidth
                autoFocus
                aria-required="true"
                placeholder={
                  pickMode === 'change' ? t.inputPlaceholderChange : t.inputPlaceholderConnect
                }
                value={workerNo}
                onChange={(event) => {
                  setWorkerNo(event.target.value);
                  setLocalError(null);
                  if (write.error !== null) write.reset();
                }}
                disabled={isBusy}
                error={
                  inputError === undefined || inputError === null ? undefined : (
                    <WorkerNoError message={inputError} />
                  )
                }
              />
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        className="dialog-icon-unlink"
        open={isUnlinkOpen}
        onClose={() => {
          if (!write.isSaving) setIsUnlinkOpen(false);
        }}
        size="md"
        title={t.unlinkConfirmTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          isUnlinkOpen && (
            <>
              <Button
                variant="outlined"
                disabled={write.isSaving}
                onClick={() => {
                  setIsUnlinkOpen(false);
                }}
              >
                {messages.common.cancel}
              </Button>
              <Button
                loading={write.isSaving}
                disabled={write.isSaving}
                onClick={() => {
                  write.write(null);
                }}
              >
                {t.unlink}
              </Button>
            </>
          )
        }
      >
        {isUnlinkOpen && (
          <div className="users-roles-worker-dialog">
            {write.error !== null && <SaveErrorBanner error={write.error} />}
            <WorkerBlock
              caption={t.unlinkCaption}
              name={linkedName}
              meta={[
                { label: t.metaLabels.workerNo, value: linkedNo },
                ...departmentMeta(department),
              ]}
            />
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.unlinkImpact}
            </p>
          </div>
        )}
      </Dialog>
    </section>
  );
};
