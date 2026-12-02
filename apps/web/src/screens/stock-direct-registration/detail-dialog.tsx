import { AlertBanner, Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { registrationKeys } from './queries';
import { isLotType, rowStatusOf, type Registration } from './types';

const t = messages.stockDirectRegistration;

type Decision = 'approve' | 'reject';
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];

const approvalPath = (id: number): string => `/app/approval-requests/${String(id)}`;
/** 결재함 목록 · 상세도 같이 새로 — 이 화면에서 결재해도 결재함이 옛 상태를 보이지 않게. */
const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

/**
 * 승인이 반영을 못 하면(위치 사용 중지 · 공정 변경 등) 서버가 칸 오류로 사유를 준다 — 칸이 없는 창이라 사유 그대로 위에 낸다.
 * 경합(VERSION_CONFLICT)과 그 밖은 공용 배너가 말한다.
 */
const DecisionErrorBanner = ({ error }: { error: ApiError | null }) => {
  const reason =
    error !== null && !(error.kind === 'conflict' && error.code === 'VERSION_CONFLICT')
      ? serverReasonOf(error)
      : null;
  return reason === null ? (
    <SaveErrorBanner error={error} />
  ) : (
    <AlertBanner variant="error">{reason}</AlertBanner>
  );
};

export interface DetailDialogProps {
  row: Registration;
  place: string;
  reasonName: string;
  onClose: () => void;
  /** 결재를 마쳤다 — 승인이면 반영된 등록의 LOT 번호를 다시 읽어 알린다. */
  onDecided: (decision: Decision) => void;
}

/**
 * 등록 건 보기 — 누구나 정보를 보고, **지금 차례 결재자(`canDecide`)에게만** [반려] · [승인]이 선다(사용자 결정 2026-12-02).
 * 결재함과 같은 승인 · 반려 경로를 쓴다 — 마지막 승인이면 서버가 같은 트랜잭션에서 LOT · 재고를 만든다.
 */
export const DetailDialog = ({ row, place, reasonName, onClose, onDecided }: DetailDialogProps) => {
  const { client } = useApiClient();
  const commentId = useId();
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [sent, setSent] = useState<Decision | null>(null);
  const requestId = row.approvalRequestId ?? null;
  const canDecide = row.canDecide && requestId !== null;
  const status = rowStatusOf(row);

  const writeOptions = {
    etagPath: requestId === null ? null : approvalPath(requestId),
    invalidateKeys: [registrationKeys.all, APPROVAL_INBOX_KEY],
    knownFields: [],
  };
  const approve = useMasterWrite<{ comment?: string }, ApprovalRequestDetail>({
    ...writeOptions,
    request: (body, headers) =>
      client.POST('/app/approval-requests/{approvalRequestId}:approve', {
        params: {
          path: { approvalRequestId: requestId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    onSuccess: () => onDecided('approve'),
  });
  const reject = useMasterWrite<{ comment: string }, ApprovalRequestDetail>({
    ...writeOptions,
    request: (body, headers) =>
      client.POST('/app/approval-requests/{approvalRequestId}:reject', {
        params: {
          path: { approvalRequestId: requestId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    onSuccess: () => onDecided('reject'),
  });
  const isSaving = approve.isSaving || reject.isSaving;
  const active = sent === 'reject' ? reject : approve;

  const decide = async (decision: Decision): Promise<void> => {
    if (requestId === null) return;
    const text = comment.trim();
    if (decision === 'reject' && text === '') {
      setCommentError(t.decision.rejectCommentRequired);
      return;
    }
    setCommentError(undefined);
    setLoadError(false);
    approve.reset();
    reject.reset();
    setSent(decision);
    try {
      /* 결재 요청의 잠금 토큰(ETag)을 새로 받는다 — 승인 · 반려의 If-Match 가 그 값이다. */
      await runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: requestId } },
        }),
      );
    } catch {
      setLoadError(true);
      return;
    }
    if (decision === 'approve') approve.write(text === '' ? {} : { comment: text });
    else reject.write({ comment: text });
  };

  const lotType = isLotType(row.lotTypeCode) ? t.lotTypes[row.lotTypeCode] : row.lotTypeCode;
  const packageText =
    row.packageCount === null || row.packageCount === undefined
      ? null
      : t.detail.packageText(
          formatQty(row.packageCount),
          row.packageUomCode ?? '',
          row.qtyPerPackage === null || row.qtyPerPackage === undefined
            ? ''
            : formatQty(row.qtyPerPackage),
        );

  return (
    <Dialog
      /* 다른 확인 · 정보 창과 같은 틀(#360) — 제목 앞 아이콘, 바깥 클릭 · X 로 닫지 않고 바닥 단추로만 닫는다. */
      className={canDecide ? 'dialog-icon-check' : 'dialog-icon-info'}
      open
      size="md"
      title={canDecide ? t.detail.decideTitle : t.detail.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      footer={
        canDecide ? (
          /* 되돌릴 수 없다는 한 줄은 단추 줄 왼쪽 끝, 단추는 오른쪽 — 재고조정 반영 확인 창과 같다(#360). */
          <div className="confirm-foot">
            <p className="iqc-inspection-action-note" data-tone="warning">
              <Icon name="warning" size={14} aria-hidden />
              {t.decision.approveNote}
            </p>
            <span className="confirm-foot-actions">
              <Button variant="outlined" disabled={isSaving} onClick={onClose}>
                {t.actions.close}
              </Button>
              {/* 되돌리기 쪽(반려)이 왼쪽, 흔한 길(승인)이 오른쪽 — 결재함과 같은 차례. */}
              <Button
                variant="outlined"
                loading={reject.isSaving}
                disabled={isSaving}
                onClick={() => void decide('reject')}
              >
                {t.decision.reject}
              </Button>
              <Button
                loading={approve.isSaving}
                disabled={isSaving}
                onClick={() => void decide('approve')}
              >
                {t.decision.approve}
              </Button>
            </span>
          </div>
        ) : (
          <Button variant="outlined" onClick={onClose}>
            {t.actions.close}
          </Button>
        )
      }
    >
      {loadError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
      <DecisionErrorBanner error={active.error} />
      <InfoFacts
        rows={[
          [
            { label: t.columns.registrationNo, value: row.registrationNo, isKey: true },
            {
              label: t.columns.status,
              value: status === null ? null : t.status[status],
              isKey: true,
            },
          ],
          [
            { label: t.columns.lotType, value: lotType },
            { label: t.columns.quantity, value: `${formatQty(row.quantity)} ${row.uomCode}` },
            {
              label: row.lotTypeCode === 'MATERIAL' ? t.fields.manufacturedOn : t.fields.producedOn,
              value: row.manufacturedOn ?? null,
            },
            { label: t.detail.package, value: packageText },
          ],
          [
            {
              label: t.fields.item,
              value: <InfoCodeName code={row.itemCode} name={row.itemName} />,
              title: `${row.itemCode} ${row.itemName}`,
            },
          ],
          [{ label: t.columns.place, value: place }],
          [
            { label: t.columns.reason, value: reasonName },
            { label: t.fields.remarks, value: row.remarks ?? null },
          ],
          [
            { label: t.columns.lotNo, value: row.lotNo ?? null },
            { label: t.columns.createdBy, value: row.createdByName ?? null },
            {
              label: t.columns.createdAt,
              value: formatPlantDateTime(row.createdAt) ?? row.createdAt,
            },
          ],
        ]}
      />
      {canDecide && (
        <>
          <div className="field-cell">
            <label className="field-label" htmlFor={commentId}>
              {t.decision.commentLabel}
            </label>
            <TextField
              id={commentId}
              fullWidth
              value={comment}
              disabled={isSaving}
              placeholder={t.decision.commentPlaceholder}
              error={commentError}
              onChange={(event) => {
                setComment(event.target.value);
                if (commentError !== undefined) setCommentError(undefined);
              }}
            />
          </div>
        </>
      )}
    </Dialog>
  );
};
