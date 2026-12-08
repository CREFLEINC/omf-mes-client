import type { ApiError, components } from '@omf-mes/api-client';
import { AlertBanner, Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';
import { useApiClient } from '../../patterns/api-context';
import { InfoTip } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import {
  erpResultMenuPath,
  WorkOrderCloseConfirmDialog,
  type WorkOrderCloseConfirmDetail,
} from './close-confirm-dialog';
import { WorkOrderFinalCloseDialog } from './final-close-dialog';
import { finalizeErrorText, toReconcileBlockerBanners } from './final-close-model';
import { useWorkOrderCloseMutation, useWorkOrderFinalizeMutation } from './mutations';
import { useWorkOrderFinalClosePreview, workOrderCloseDetailPath } from './queries';
import { ReconcileTable } from './reconcile-table';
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
  /**
   * `W-02-05-FINAL` 이 있는가(피처 017). 있으면 「작업지시 마감」 옆에 「마감하고 최종 마감」을 둔다 — 같은 마감 입력으로
   * `:finalize` 하나를 부른다(서버가 POP 마감 효과와 최종 마감을 함께 한다, FR-007). 없으면 보이지 않는다.
   */
  canFinalize?: boolean;
}

/** `:close` 본문을 `:finalize` 본문으로 — 같은 칸만 옮긴다(계약 §1 「:close 와 같은 칸」). */
const toFinalizeBody = (close: WorkOrderClose): WorkOrderClose => ({
  ...(close.remainderDispositionCode === undefined
    ? {}
    : { remainderDispositionCode: close.remainderDispositionCode }),
  ...(close.reasonCode === undefined ? {} : { reasonCode: close.reasonCode }),
  ...(close.remarks === undefined ? {} : { remarks: close.remarks }),
});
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
  const [finalizeConfirmation, setFinalizeConfirmation] = useState<Confirmation | null>(null);
  /*
   * 「마감하고 최종 마감」도 같은 대조를 거친다(020 FR-004 「화면은 미리 막는다」) — 진행 중 W/O 도 서버 미리보기가
   * 대조 칸(`blockers`)을 준다. 대조 막힘이면 결과(대조표 · 막힘 줄)를 보이고 그 단추만 끈다. 미리보기를 못 읽었거나
   * 아직이면 막지 않는다 — 막는 것은 서버다(마감 순간 다시 센다).
   */
  const preview = useWorkOrderFinalClosePreview(
    props.canFinalize === true ? props.workOrderId : null,
  );
  const reconcileBanners =
    props.canFinalize === true && preview.data !== undefined
      ? toReconcileBlockerBanners(preview.data)
      : [];
  const reconcileBlocked = reconcileBanners.length > 0;
  const reconcileId = useId();
  const actionNoteId = useId();
  const finalize = useWorkOrderFinalizeMutation({
    workOrderId: props.workOrderId,
    onSuccess: () => {
      setFinalizeConfirmation(null);
      props.onClearSelection();
      toast.show({
        variant: 'success',
        description: messages.workOrderClose.finalClose.success(props.workOrderNo),
      });
    },
  });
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
  const finalizeErrorCode =
    finalize.error !== null && 'code' in finalize.error ? finalize.error.code : undefined;
  useEffect(() => {
    if (errorCode === 'OPEN_SESSION_EXISTS' || finalizeErrorCode === 'OPEN_SESSION_EXISTS')
      void onReloadSessions();
  }, [errorCode, finalizeErrorCode, onReloadSessions]);
  useEffect(() => {
    if (request !== null || confirmation === null || write.isSaving) return;
    setConfirmation(null);
    write.reset();
  }, [confirmation, request, write.isSaving, write.reset]);
  /* 마감 입력이 그사이 막히면(세션이 열렸다 등) 최종 마감 대화도 닫는다 — 마감과 같은 규칙. */
  useEffect(() => {
    if (request !== null || finalizeConfirmation === null || finalize.isSaving) return;
    setFinalizeConfirmation(null);
    finalize.reset();
  }, [finalizeConfirmation, request, finalize.isSaving, finalize.reset]);
  const closeFinalizeDialog = (): void => {
    setFinalizeConfirmation(null);
    finalize.reset();
  };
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
      {reconcileBlocked && preview.data !== undefined && (
        <div id={reconcileId} className="work-order-final-close-blockers">
          <ReconcileTable preview={preview.data} canWrite={false} onAction={() => undefined} />
          {reconcileBanners.map((banner) => (
            <AlertBanner key={banner.code} variant="error">
              <p>
                <b>{banner.title}</b>
                {` — ${banner.lines[0] ?? ''}`}
              </p>
              {banner.lines.slice(1).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </AlertBanner>
          ))}
          <p className="field-note">{messages.workOrderClose.finalClose.closeAndFinalizeBlocked}</p>
        </div>
      )}
      {/*
       * 단추 줄 — 상세 창 아래에 붙어 늘 보인다(사용자 결정 2026-12-08 안 A). 왼쪽은 남은 일 수 · 마감할 수 있음.
       * 남는 LOT · 폐번 안내는 확인 창에만 둔다(확인 창이 LOT 번호를 줄마다 보인다).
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
          disabled={request === null || write.isSaving || finalize.isSaving}
          onClick={() => {
            if (request === null) return;
            write.reset();
            setConfirmation([request, etags.ifMatch(etagPath), JSON.stringify(request)]);
          }}
        >
          {messages.workOrderClose.confirm.confirm}
        </Button>
        {props.canFinalize === true && (
          <Button
            variant="outlined"
            aria-describedby={reconcileBlocked ? reconcileId : undefined}
            disabled={request === null || reconcileBlocked || write.isSaving || finalize.isSaving}
            onClick={() => {
              if (request === null) return;
              finalize.reset();
              setFinalizeConfirmation([request, etags.ifMatch(etagPath), JSON.stringify(request)]);
            }}
          >
            {messages.workOrderClose.finalClose.closeAndFinalize}
          </Button>
        )}
        {/* 최종 마감하면 더 고칠 수 없다는 것은 단추 옆 ⓘ 로(단추 위 안내문을 걷었다). */}
        {props.canFinalize === true && (
          <InfoTip text={messages.workOrderClose.finalClose.closeAndFinalizeNote} />
        )}
      </div>
      {finalizeConfirmation === null || (request === null && !finalize.isSaving) ? null : (
        <WorkOrderFinalCloseDialog
          workOrderId={props.workOrderId}
          workOrderNo={props.workOrderNo}
          alsoClose
          isSubmitting={finalize.isSaving}
          banner={
            <>
              {finalize.error === null ? null : (
                <AlertBanner variant="error">{finalizeErrorText(finalize.error)}</AlertBanner>
              )}
              <SaveErrorBanner error={toFieldError(finalize.fieldErrors)} />
            </>
          }
          onClose={closeFinalizeDialog}
          onConfirm={() => {
            if (finalize.isSaving) return;
            if (
              request === null ||
              finalizeConfirmation[1] !== etags.ifMatch(etagPath) ||
              JSON.stringify(request) !== finalizeConfirmation[2]
            )
              return closeFinalizeDialog();
            finalize.write(toFinalizeBody(finalizeConfirmation[0]));
          }}
        />
      )}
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
