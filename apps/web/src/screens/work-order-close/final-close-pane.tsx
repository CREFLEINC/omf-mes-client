import { AlertBanner, Button, Chip, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DetailHead } from '../../patterns/detail-head';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { lastAttemptText } from './auto-settle-model';
import { AdjustmentDialog, type AdjustTarget } from './adjustment-dialog';
import { AdjustmentList } from './adjustment-list';
import { AdjustmentPlan } from './adjustment-plan';
import { hasPlan, planSignatureOf } from './adjustment-plan-model';
import { WorkOrderFinalCloseDialog } from './final-close-dialog';
import {
  autoFinalizeBlockedByText,
  autoFinalizeText,
  finalizeErrorText,
  finalizedByText,
  hasMaterialToSettle,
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
  canFinalize: boolean;
  actionSlot?: HTMLElement | null;
}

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
  const cancelled = detail.statusCode === 'CANCELLED';
  const nothingToSettle =
    cancelled && !finalized && preview.data !== undefined && !hasMaterialToSettle(preview.data);
  const failure = finalize.error;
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
      {!nothingToSettle && (
        <Chip variant="status" size="sm" status={finalized ? 'idle' : 'warning'}>
          {finalized ? t.chips.finalized : t.chips.notFinalized}
        </Chip>
      )}
      {preview.data !== undefined && !preview.data.reconcileTarget && !nothingToSettle && (
        <Chip variant="status" size="sm" status="idle">
          {t.chips.notReconciled}
        </Chip>
      )}
      {preview.data !== undefined && preview.data.materialInputScan && !cancelled && (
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
  } else if (nothingToSettle) {
    body = <p className="field-note">{t.cancelled.nothing}</p>;
  } else if (finalized) {
    const method = detail.finalizeMethodCode ?? null;
    const doneWip = cancelled ? null : wipReconcileOf(preview.data);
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
            ...(cancelled
              ? []
              : [
                  {
                    key: 'linkMethod',
                    label: t.done.linkMethod,
                    value: preview.data.trackingSystem ? t.methods.INPUT : t.methods.ISSUE,
                  },
                ]),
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
    const reconcileBanners = toReconcileBlockerBanners(data, cancelled);
    const blocked = blockers.length > 0 || reconcileBanners.length > 0;
    const auto = blocked
      ? autoFinalizeBlockedByText(data.autoFinalizeOn, reconcileBanners)
      : autoFinalizeText(detail.closedAt, data.autoFinalizeOn);
    const wip = cancelled ? null : wipReconcileOf(data);
    const notTarget = notTargetTextOf(data);
    const canWrite = canFinalize && data.reconcileTarget;
    const lastAttempt = lastAttemptText(data.lastAutoFinalizeAttempt);
    const note = canFinalize ? auto : t.noPermission;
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
        {lastAttempt !== null && (
          <p className="work-order-close-last-attempt">
            <Icon name="history" size={18} aria-hidden />
            {lastAttempt}
          </p>
        )}
        {notTarget !== null && <p className="field-note">{notTarget}</p>}
        <ReconcileTable preview={data} canWrite={canWrite} onAction={setAdjusting} />
        {wip !== null && (
          <WipReconcileTable
            wip={wip}
            trackingSystem={data.trackingSystem}
            canWrite={canFinalize}
            onConfirm={() => setConfirmingWip(true)}
          />
        )}
        {canWrite && hasPlan(data.adjustmentPlan) && (
          <AdjustmentPlan
            key={planSignatureOf(data.adjustmentPlan)}
            workOrderId={detail.workOrderId}
            preview={data}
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
          cancelled={cancelled}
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
