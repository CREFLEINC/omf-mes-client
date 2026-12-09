import type { ApiError, components } from '@omf-mes/api-client';
import { Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';
import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner } from '../../patterns/master';
import {
  erpResultMenuPath,
  WorkOrderCloseConfirmDialog,
  type WorkOrderCloseConfirmDetail,
} from './close-confirm-dialog';
import { useWorkOrderCloseMutation } from './mutations';
import { workOrderCloseDetailPath } from './queries';
type WorkOrderClose = components['schemas']['WorkOrderClose'];
type Confirmation = [body: WorkOrderClose, etag: string | undefined, signature: string];
export interface WorkOrderCloseExecutionProps {
  workOrderId: number;
  workOrderNo: string;
  request: WorkOrderClose | null;
  details: readonly WorkOrderCloseConfirmDetail[];
  /** 남은 할 일 수(「마감 전 할 일」과 같은 셈). 판정 전이면 null. */
  remainingCount: number | null;
  /** 마감 조건(세션 · 사유 목록 · 남는 LOT)을 확인하는 중인가 */
  isChecking: boolean;
  /** 확인 팝업 몫 — 남는 LOT 번호는 따로 줄마다, 나머지 안내는 `confirmWarnings`. */
  openLotNos: readonly string[];
  confirmWarnings: readonly string[];
  onClearSelection: () => void;
  onReloadCandidates: () => Promise<unknown>;
  onReloadDetail: () => Promise<unknown>;
  onReloadSessions: () => Promise<unknown>;
}

const toFieldError = (fieldErrors: Record<string, string>): ApiError | null => {
  const errors = Object.entries(fieldErrors).map(([field, message]) =>
    Object.assign({ scope: 'field' as const, code: 'SERVER_VALIDATION' }, { field, message }),
  );
  return errors.length === 0 ? null : { kind: 'validation', errors };
};
export const WorkOrderCloseExecution = (props: WorkOrderCloseExecutionProps) => {
  const toast = useToast();
  const { etags } = useApiClient();
  const etagPath = workOrderCloseDetailPath(props.workOrderId);
  const request = props.request;
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const actionNoteId = useId();
  const write = useWorkOrderCloseMutation({
    workOrderId: props.workOrderId,
    onSuccess: () => {
      setConfirmation(null);
      props.onClearSelection();
      toast.show({
        variant: 'success',
        description: messages.workOrderClose.closeSuccess(props.workOrderNo, erpResultMenuPath()),
      });
    },
  });
  /* 그사이 다른 단말이 세션을 열었으면 상태 칸이 그 세션을 보이도록 다시 읽는다. */
  const { onReloadSessions } = props;
  const errorCode = write.error !== null && 'code' in write.error ? write.error.code : undefined;
  useEffect(() => {
    if (errorCode === 'OPEN_SESSION_EXISTS') void onReloadSessions();
  }, [errorCode, onReloadSessions]);
  useEffect(() => {
    if (request !== null || confirmation === null || write.isSaving) return;
    setConfirmation(null);
    write.reset();
  }, [confirmation, request, write.isSaving, write.reset]);
  const closeDialog = (): void => {
    setConfirmation(null);
    write.reset();
  };
  const reload = (): void => {
    closeDialog();
    props.onClearSelection();
    void Promise.all([props.onReloadCandidates(), props.onReloadDetail()]);
  };
  const actionNote =
    request !== null
      ? messages.workOrderClose.actionBar.ready
      : props.remainingCount !== null && props.remainingCount > 0
        ? messages.workOrderClose.todo.remaining(props.remainingCount)
        : props.isChecking
          ? messages.workOrderClose.actionBar.checking
          : null;
  return (
    <>
      {/*
       * 단추 줄 — 상세 창 아래에 붙어 늘 보인다(사용자 결정 2026-12-08 안 A). 왼쪽은 남은 일 수 · 마감할 수 있음.
       * 「마감하고 최종 마감」 단추는 뺐다(사용자 결정 2026-12-10 안 D) — 자재 정산은 마감 뒤 마감 상태 보기에서 하거나
       * 공장 설정 일수가 지나면 자동으로 된다. 남는 LOT · 폐번 안내는 확인 창에만 둔다.
       */}
      <div className="work-order-close-actions">
        {actionNote === null ? null : (
          <span
            aria-live="polite"
            className={`work-order-close-action-note${request === null ? '' : ' is-ready'}`}
            id={actionNoteId}
            role="status"
          >
            {actionNote}
          </span>
        )}
        <Button
          /* 막혀 있으면 왼쪽 「남은 일 N개」가 그 까닭이다(C-4). */
          aria-describedby={request === null && actionNote !== null ? actionNoteId : undefined}
          disabled={request === null || write.isSaving}
          onClick={() => {
            if (request === null) return;
            write.reset();
            setConfirmation([request, etags.ifMatch(etagPath), JSON.stringify(request)]);
          }}
        >
          {messages.workOrderClose.confirm.confirm}
        </Button>
      </div>
      {confirmation === null || (request === null && !write.isSaving) ? null : (
        <WorkOrderCloseConfirmDialog
          workOrderNo={props.workOrderNo}
          details={props.details}
          openLotNos={props.openLotNos}
          warnings={props.confirmWarnings}
          banner={
            <>
              <SaveErrorBanner error={write.error} onReload={reload} />
              <SaveErrorBanner error={toFieldError(write.fieldErrors)} />
            </>
          }
          isSubmitting={write.isSaving}
          onClose={closeDialog}
          onConfirm={() => {
            if (write.isSaving) return;
            if (
              request === null ||
              confirmation[1] !== etags.ifMatch(etagPath) ||
              JSON.stringify(request) !== confirmation[2]
            )
              return closeDialog();
            write.write(confirmation[0]);
          }}
        />
      )}
    </>
  );
};
