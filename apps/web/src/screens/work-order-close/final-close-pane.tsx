import { AlertBanner, Button, Chip, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DetailHead } from '../../patterns/detail-head';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { AdjustmentDialog, type AdjustTarget } from './adjustment-dialog';
import { AdjustmentList } from './adjustment-list';
import { WorkOrderFinalCloseDialog } from './final-close-dialog';
import {
  autoFinalizeBlockedText,
  autoFinalizeText,
  finalizeErrorText,
  finalizedByText,
  isFinalizeConflict,
  notTargetTextOf,
  toFinalCloseBlockers,
  toReconcileBlockerBanners,
  wipReconcileOf,
} from './final-close-model';
import { useWorkOrderFinalizeMutation } from './mutations';
import {
  isWorkOrderFinalized,
  useWorkOrderFinalClosePreview,
  workOrderCloseKeys,
  type WorkOrderCloseDetailFact,
} from './queries';
import { ReconcileTable } from './reconcile-table';
import { WipInputDialog } from './wip-input-dialog';
import { WipReconcileTable } from './wip-reconcile-row';

const t = messages.workOrderClose.finalClose;

export interface WorkOrderFinalClosePaneProps {
  detail: WorkOrderCloseDetailFact;
  /** `W-02-05-FINAL` 이 있는가 — 없으면 표·기록은 보이고 등록·취소·최종 마감 단추가 없다(017 FR-006 · 020 FR-026). */
  canFinalize: boolean;
  /**
   * 단추 줄을 놓을 자리 — 마감된 작업지시 상세 칸 바닥의 단추 줄(마감 전 상세와 같은 자리, 사용자 지시 2026-12-10). 없으면 구역 끝에
   * 그대로 둔다.
   */
  actionSlot?: HTMLElement | null;
}

/**
 * 마감된 W/O 상세의 「최종 마감」 구역(screens/W-02-05 노트 · 017 시안 ② · 020 시안 ②) — 「마감 결과」 바로 아래,
 * 「실적 목록」 위.
 *
 * - 소모 대조표 + 품목별 LOT 표 + 조정 기록. 줄마다 그 줄에 맞는 등록 단추만(020 「정한 것」 ①).
 * - 막힘(빨강): 승인 대기 정정 · 열린 작업 세션(017) · 소모 불일치 · 투입 확인 안 된 LOT(020, 대조 대상만) — 단추를 막는다.
 * - 대조 대상이 아니면(020 전 배포 · 연동) 까닭 한 줄을 보이고 대조로 막지 않는다.
 * - 409 거절은 서버 문구를 구역 위 오류 줄로 보이고 미리보기를 다시 읽는다.
 */
export const WorkOrderFinalClosePane = ({
  detail,
  canFinalize,
  actionSlot,
}: WorkOrderFinalClosePaneProps) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const preview = useWorkOrderFinalClosePreview(detail.workOrderId);
  const blockersId = useId();
  const actionNoteId = useId();
  const [confirming, setConfirming] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<AdjustTarget | null>(null);
  /* [반제품 투입 확인] 창(피처 018 FR-008b). */
  const [confirmingWip, setConfirmingWip] = useState(false);
  const finalize = useWorkOrderFinalizeMutation({
    workOrderId: detail.workOrderId,
    onSuccess: () => {
      setConfirming(false);
      setRejection(null);
      toast.show({ variant: 'success', description: t.success(detail.workOrderNo) });
    },
  });
  const finalized = isWorkOrderFinalized(detail);
  const failure = finalize.error;
  /* 다시 읽으면 바뀌는 거절은 대화를 닫고 구역 위에 — 그 밖(권한·검증·통신)은 대화 안에 남긴다. */
  const { reset } = finalize;
  useEffect(() => {
    if (failure === null || !isFinalizeConflict(failure)) return;
    setConfirming(false);
    setRejection(finalizeErrorText(failure));
    reset();
    void queryClient.invalidateQueries({ queryKey: workOrderCloseKeys.all });
  }, [failure, reset, queryClient]);

  const head = (
    <div className="work-order-close-title-row">
      <h2 className="pane-title">{t.pane}</h2>
      <Chip variant="status" size="sm" status={finalized ? 'idle' : 'warning'}>
        {finalized ? t.chips.finalized : t.chips.notFinalized}
      </Chip>
      {preview.data !== undefined && !preview.data.reconcileTarget && (
        <Chip variant="status" size="sm" status="idle">
          {t.chips.notReconciled}
        </Chip>
      )}
      {preview.data !== undefined && preview.data.materialInputScan && (
        <Chip variant="status" size="sm" status="idle">
          {t.chips.scanProcess}
        </Chip>
      )}
    </div>
  );

  let body: ReactNode;
  let actions: ReactNode = null;
  if (preview.data === undefined) {
    body = preview.isError ? (
      <AlertBanner
        variant="error"
        action={<Button onClick={() => void preview.refetch()}>{messages.common.retry}</Button>}
      >
        {t.loadFailed}
      </AlertBanner>
    ) : (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  } else if (finalized) {
    const method = detail.finalizeMethodCode ?? null;
    const doneWip = wipReconcileOf(preview.data);
    body = (
      <>
        <DetailHead
          label={t.pane}
          className="work-order-close-head"
          cells={[
            {
              key: 'finalizedAt',
              label: t.done.finalizedAt,
              value: formatPlantDateTime(detail.finalizedAt) ?? t.done.unknown,
            },
            { key: 'finalizedBy', label: t.done.finalizedBy, value: finalizedByText(detail) },
            {
              key: 'method',
              label: t.done.method,
              value: method === null ? t.done.unknown : t.done.byMethod[method],
            },
            {
              key: 'linkMethod',
              label: t.done.linkMethod,
              value: preview.data.trackingSystem ? t.methods.INPUT : t.methods.ISSUE,
            },
          ]}
        />
        <ReconcileTable preview={preview.data} canWrite={false} onAction={() => undefined} />
        {doneWip !== null && (
          <WipReconcileTable
            wip={doneWip}
            trackingSystem={preview.data.trackingSystem}
            canWrite={false}
            onConfirm={() => undefined}
          />
        )}
        <AdjustmentList workOrderId={detail.workOrderId} canWrite={false} />
      </>
    );
  } else {
    const data = preview.data;
    const blockers = toFinalCloseBlockers(data);
    const reconcileBanners = toReconcileBlockerBanners(data);
    const blocked = blockers.length > 0 || reconcileBanners.length > 0;
    const auto =
      reconcileBanners.length > 0
        ? autoFinalizeBlockedText(
            data.autoFinalizeOn,
            reconcileBanners.some((banner) => banner.code === 'WIP_INPUT_SHORTAGE'),
          )
        : autoFinalizeText(detail.closedAt, data.autoFinalizeOn);
    const wip = wipReconcileOf(data);
    const notTarget = notTargetTextOf(data);
    const canWrite = canFinalize && data.reconcileTarget;
    const note = canFinalize ? auto : t.noPermission;
    /* 단추 줄 — 왼쪽은 자동 정산 날짜(막혔으면 빠진다는 말), 오른쪽은 [자재 정산]. 마감 전 상세의 단추 줄과 같은 모양. */
    const actionBar = (
      <>
        {note !== null && (
          <span
            id={actionNoteId}
            className={`work-order-close-action-note${blocked && canFinalize ? '' : ' is-info'}`}
          >
            {note}
          </span>
        )}
        {canFinalize && (
          <Button
            aria-describedby={
              [blocked ? blockersId : null, note === null ? null : actionNoteId]
                .filter((id) => id !== null)
                .join(' ') || undefined
            }
            disabled={blocked || finalize.isSaving}
            onClick={() => {
              finalize.reset();
              setRejection(null);
              setConfirming(true);
            }}
          >
            {t.action}
          </Button>
        )}
      </>
    );
    actions =
      actionSlot === undefined || actionSlot === null ? (
        <div className="work-order-close-actions">{actionBar}</div>
      ) : (
        createPortal(actionBar, actionSlot)
      );
    body = (
      <>
        {notTarget !== null && <p className="field-note">{notTarget}</p>}
        <ReconcileTable preview={data} canWrite={canWrite} onAction={setAdjusting} />
        {/* 반제품 대조 — 자재 소모 대조표 아래 따로 작은 표(피처 018 시안 ③). 앞 공정이 없으면 없다. */}
        {wip !== null && (
          <WipReconcileTable
            wip={wip}
            trackingSystem={data.trackingSystem}
            canWrite={canFinalize}
            onConfirm={() => setConfirmingWip(true)}
          />
        )}
        {(blockers.length > 0 || reconcileBanners.length > 0) && (
          <div id={blockersId} className="work-order-final-close-blockers">
            {reconcileBanners.map((banner) => (
              <AlertBanner key={banner.code} variant="error">
                <p>
                  <b>{banner.title}</b>
                </p>
                {banner.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </AlertBanner>
            ))}
            {blockers.length > 0 && (
              <AlertBanner variant="error">
                {blockers.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </AlertBanner>
            )}
          </div>
        )}
        <AdjustmentList workOrderId={detail.workOrderId} canWrite={canWrite} />
      </>
    );
  }

  return (
    <section className="pane work-order-final-close-pane" aria-label={t.pane}>
      {head}
      {rejection !== null && (
        <AlertBanner
          variant="error"
          onDismiss={() => setRejection(null)}
          dismissLabel={messages.common.close}
        >
          {rejection}
        </AlertBanner>
      )}
      {body}
      {actions}
      {adjusting !== null && (
        <AdjustmentDialog
          workOrderId={detail.workOrderId}
          workOrderNo={detail.workOrderNo}
          target={adjusting}
          onClose={() => setAdjusting(null)}
        />
      )}
      {confirmingWip && preview.data?.wipReconcile != null && !finalized && (
        <WipInputDialog
          workOrderId={detail.workOrderId}
          workOrderNo={detail.workOrderNo}
          wip={preview.data.wipReconcile}
          onClose={() => setConfirmingWip(false)}
        />
      )}
      {confirming && (
        <WorkOrderFinalCloseDialog
          workOrderId={detail.workOrderId}
          workOrderNo={detail.workOrderNo}
          isSubmitting={finalize.isSaving}
          banner={
            failure === null || isFinalizeConflict(failure) ? null : (
              <AlertBanner variant="error">{finalizeErrorText(failure)}</AlertBanner>
            )
          }
          onClose={() => {
            setConfirming(false);
            finalize.reset();
          }}
          onConfirm={() => {
            if (finalize.isSaving) return;
            finalize.write({});
          }}
        />
      )}
    </section>
  );
};
