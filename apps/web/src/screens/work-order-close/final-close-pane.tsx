import {
  AlertBanner,
  Button,
  Chip,
  EmptyState,
  SkeletonText,
  Table,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { WorkOrderFinalCloseDialog } from './final-close-dialog';
import {
  autoFinalizeText,
  finalCloseLeadOf,
  finalCloseSourceOf,
  finalizeErrorText,
  finalizedByText,
  formatFinalCloseQty,
  isFinalizeConflict,
  isRequiredUnconvertible,
  toFinalCloseBlockers,
  toFinalCloseNotices,
} from './final-close-model';
import { useWorkOrderFinalizeMutation } from './mutations';
import {
  isWorkOrderFinalized,
  useWorkOrderFinalClosePreview,
  workOrderCloseKeys,
  type WorkOrderCloseDetailFact,
  type WorkOrderFinalClosePreviewMaterial,
} from './queries';

const t = messages.workOrderClose.finalClose;

/** 자재 표 — BOM 자재 품목마다 한 줄. 단위는 자재 LOT 재고 단위. 값은 서버 미리보기 그대로다. */
const MaterialTable = ({
  materials,
}: {
  materials: readonly WorkOrderFinalClosePreviewMaterial[];
}) => {
  const qty = (row: WorkOrderFinalClosePreviewMaterial, value: number | null): string =>
    value === null ? '—' : formatFinalCloseQty(value, row.uomCode);
  const columns: Column<WorkOrderFinalClosePreviewMaterial>[] = [
    {
      key: 'itemCode',
      header: t.columns.material,
      render: (row) => (
        <span className="work-order-final-close-item">
          <b>{row.itemCode}</b>
          <span className="field-note">{row.itemName}</span>
        </span>
      ),
    },
    { key: 'source', header: t.columns.source, render: (row) => t.sources[row.source] },
    {
      key: 'issueQty',
      header: t.columns.issue,
      align: 'end',
      render: (row) => qty(row, row.issueQty),
    },
    {
      key: 'inputQty',
      header: t.columns.input,
      align: 'end',
      render: (row) => {
        const inputQty = row.inputQty ?? null;
        return inputQty === null ? t.values.scanOff : qty(row, inputQty);
      },
    },
    {
      key: 'returnQty',
      header: t.columns.returned,
      align: 'end',
      render: (row) => qty(row, row.returnQty),
    },
    {
      key: 'usedQty',
      header: t.columns.used,
      align: 'end',
      render: (row) => qty(row, row.usedQty),
    },
    {
      key: 'requiredQty',
      header: t.columns.required,
      align: 'end',
      render: (row) =>
        isRequiredUnconvertible(row) ? (
          <Chip variant="status" size="sm" status="warning">
            {t.values.unconvertible}
          </Chip>
        ) : (
          qty(row, row.requiredQty ?? null)
        ),
    },
    {
      key: 'leftoverQty',
      header: t.columns.leftover,
      align: 'end',
      render: (row) =>
        row.leftoverQty > 0 ? (
          <span className="work-order-final-close-warn">{qty(row, row.leftoverQty)}</span>
        ) : (
          qty(row, row.leftoverQty)
        ),
    },
  ];

  return (
    <div className="wide-table work-order-close-table work-order-final-close-table">
      <Table
        density="compact"
        caption={<span className="visually-hidden">{t.pane}</span>}
        columns={columns}
        rows={[...materials]}
        getRowId={(row) => String(row.itemId)}
        sort={null}
        empty={<EmptyState size="sm" title={t.dialog.noProductionLots} />}
      />
    </div>
  );
};

export interface WorkOrderFinalClosePaneProps {
  detail: WorkOrderCloseDetailFact;
  /** `W-02-05-FINAL` 이 있는가 — 없으면 표·안내는 보이고 단추 자리에 권한 안내(FR-006). */
  canFinalize: boolean;
}

/**
 * 마감된 W/O 상세의 「최종 마감」 구역(screens/W-02-05 노트 · 시안 ②) — 「마감 결과」 바로 아래, 「실적 목록」 위.
 *
 * - 안내(노랑)는 막지 않는다 — 반납하지 않은 자재 · 스캔 부족 · 투입·출고 기록 없음 · 환산 불가(두 경우).
 * - 막힘(빨강)은 승인 대기 정정 · 열린 작업 세션 — 단추를 막는다.
 * - 409 거절(이미 최종 마감 · 승인 대기 정정 · 열린 세션)은 서버 문구를 구역 위 오류 줄로 보이고 미리보기를 다시 읽는다.
 */
export const WorkOrderFinalClosePane = ({ detail, canFinalize }: WorkOrderFinalClosePaneProps) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const preview = useWorkOrderFinalClosePreview(detail.workOrderId);
  const blockersId = useId();
  const [confirming, setConfirming] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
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
    </div>
  );

  let body: ReactNode;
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
    const source = finalCloseSourceOf(preview.data.materials);
    const method = detail.finalizeMethodCode ?? null;
    body = (
      <>
        <dl className="work-order-close-confirm-details">
          <div>
            <dt>{t.done.finalizedAt}</dt>
            <dd>{formatPlantDateTime(detail.finalizedAt) ?? t.done.unknown}</dd>
          </div>
          <div>
            <dt>{t.done.finalizedBy}</dt>
            <dd>{finalizedByText(detail)}</dd>
          </div>
          <div>
            <dt>{t.done.method}</dt>
            <dd>{method === null ? t.done.unknown : t.done.byMethod[method]}</dd>
          </div>
        </dl>
        <p className="field-note">
          {t.done.note(source === null ? t.dialog.mixedMethod : t.methods[source])}
        </p>
        <MaterialTable materials={preview.data.materials} />
        <AlertBanner variant="info">{t.done.after}</AlertBanner>
      </>
    );
  } else {
    const notices = toFinalCloseNotices(preview.data.materials);
    const blockers = toFinalCloseBlockers(preview.data);
    const auto = autoFinalizeText(detail.closedAt, preview.data.autoFinalizeOn);
    const [first] = notices;
    body = (
      <>
        <p className="field-note">{finalCloseLeadOf(preview.data.materials)}</p>
        <MaterialTable materials={preview.data.materials} />
        <p className="field-note">{t.usedNote}</p>
        {first !== undefined && (
          <details className="work-order-final-close-notices" aria-label={t.notices.label}>
            <summary>
              {t.notices.summary(notices.length, `${first.title} ${first.itemCode}`)}
            </summary>
            <AlertBanner variant="warning">
              <ul>
                {notices.map((notice) => (
                  <li key={`${notice.kind}-${notice.itemCode}`}>
                    <b>{notice.title}</b>
                    {` · ${notice.detail}`} {/* ui-check-ignore: C-13 승인 시안 ② 안내 줄 */}
                  </li>
                ))}
              </ul>
            </AlertBanner>
          </details>
        )}
        {blockers.length > 0 && (
          <AlertBanner variant="error" id={blockersId}>
            {blockers.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </AlertBanner>
        )}
        {auto !== null && <AlertBanner variant="info">{auto}</AlertBanner>}
        <div className="work-order-close-actions">
          {canFinalize ? (
            <Button
              aria-describedby={blockers.length > 0 ? blockersId : undefined}
              disabled={blockers.length > 0 || finalize.isSaving}
              onClick={() => {
                finalize.reset();
                setRejection(null);
                setConfirming(true);
              }}
            >
              {t.action}
            </Button>
          ) : (
            <span className="field-note">{t.noPermission}</span>
          )}
        </div>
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
      {confirming && (
        <WorkOrderFinalCloseDialog
          workOrderId={detail.workOrderId}
          workOrderNo={detail.workOrderNo}
          alsoClose={false}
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
