import { Button, Chip, type ChipStatus, Dialog, Icon, TextArea, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type JSX, useEffect, useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { workOrderCloseKeys, type WorkOrderCloseOpenSessionView } from './queries';

type WorkSessionForceEnd = components['schemas']['WorkSessionForceEnd'];

const t = messages.workOrderClose.forceEnd;
const REASON_MAX_LENGTH = 500;
const sessionText = messages.workOrderClose.status.sessions;

export interface SessionForceEndDialogProps {
  session: WorkOrderCloseOpenSessionView;
  onClose: () => void;
}

const terminalOf = (session: WorkOrderCloseOpenSessionView): string =>
  session.terminalCode ?? sessionText.unknown;

export const SessionForceEndDialog = ({
  session,
  onClose,
}: SessionForceEndDialogProps): JSX.Element => {
  const { client } = useApiClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const write = useMasterWrite<WorkSessionForceEnd, components['schemas']['WorkSession']>({
    request: (body, headers) =>
      client.POST('/production/work-sessions/{workSessionId}:force-end', {
        params: {
          path: { workSessionId: session.workSessionId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [workOrderCloseKeys.all],
    knownFields: ['reason'],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.done(terminalOf(session)) });
      onClose();
    },
  });
  const queryClient = useQueryClient();
  const isAlreadyEnded = write.error?.kind === 'stateLocked';
  const handledAlreadyEnded = useRef(false);
  useEffect(() => {
    if (!isAlreadyEnded || handledAlreadyEnded.current) return;
    handledAlreadyEnded.current = true;
    void queryClient.invalidateQueries({ queryKey: workOrderCloseKeys.all });
    toast.show({ variant: 'info', description: t.alreadyEnded(terminalOf(session)) });
    onClose();
  }, [isAlreadyEnded, onClose, queryClient, session, toast]);
  const noteId = useId();
  const trimmed = reason.trim();
  const blockedReason =
    trimmed === ''
      ? t.reasonRequired
      : trimmed.length > REASON_MAX_LENGTH
        ? t.reasonTooLong(REASON_MAX_LENGTH)
        : null;
  const tooLongNote = trimmed.length > REASON_MAX_LENGTH ? blockedReason : null;
  const worker =
    session.workerName === null || session.workerNo === null
      ? sessionText.unknown
      : sessionText.workerValue(session.workerName, session.workerNo);
  const [stateLabel, stateTone]: [string, ChipStatus] =
    session.statusCode === 'RUNNING'
      ? [t.RUNNING, 'info']
      : session.statusCode === 'STOPPED'
        ? [sessionText.STOPPED, 'warning']
        : [sessionText.unknown, 'idle'];

  return (
    <Dialog
      open
      className="session-force-end-dialog dialog-icon-cancel"
      title={t.title}
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={() => {
        if (!write.isSaving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={write.isSaving} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            variant="filled"
            aria-describedby={tooLongNote === null ? undefined : noteId}
            disabled={blockedReason !== null || write.isSaving}
            loading={write.isSaving}
            onClick={() => write.write({ reason: trimmed })}
          >
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog session-force-end-body">
        <SaveErrorBanner error={write.error} />
        <InfoFacts
          rows={[
            [
              { label: sessionText.terminal, value: terminalOf(session) },
              { label: sessionText.worker, value: worker },
              {
                label: t.startedAt,
                value: formatPlantDateTime(session.startedAt) ?? sessionText.unknown,
              },
              {
                label: sessionText.state,
                value: (
                  <Chip size="sm" variant="status" status={stateTone}>
                    {stateLabel}
                  </Chip>
                ),
              },
            ],
          ]}
        />
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.notify}
        </p>
        <p>
          {t.effectBefore}
          <strong>{t.effectAction}</strong>
          {t.effectAfter}
          <br />
          {t.effectKept}
        </p>
        <TextArea
          className={trimmed === '' ? 'session-force-end-reason-empty' : undefined}
          label={t.reason}
          placeholder={t.reasonPlaceholder}
          value={reason}
          rows={2}
          fullWidth
          required
          maxLength={REASON_MAX_LENGTH}
          helperText={write.fieldErrors.reason === undefined ? t.reasonHelp : undefined}
          error={write.fieldErrors.reason}
          onChange={(event) => {
            setReason(event.target.value);
            write.clearFieldError('reason');
          }}
        />
        {tooLongNote !== null && (
          <p className="field-note" id={noteId}>
            {tooLongNote}
          </p>
        )}
      </div>
    </Dialog>
  );
};
