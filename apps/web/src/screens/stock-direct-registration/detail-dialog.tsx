import { AlertBanner, Button, Chip, Dialog, Icon, TextField } from '@crefle/web-ui';
import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { registrationKeys } from './queries';
import {
  isErpMessageStatus,
  isLotType,
  linkKindOf,
  rowStatusOf,
  STATUS_TONE,
  type LinkKind,
  type Registration,
} from './types';

const t = messages.stockDirectRegistration;

type Decision = 'approve' | 'reject';
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];

const approvalPath = (id: number): string => `/app/approval-requests/${String(id)}`;
/** 결재함 목록 · 상세도 같이 새로 — 이 화면에서 결재해도 결재함이 옛 상태를 보이지 않게. */
const APPROVAL_INBOX_KEY = ['approval-requests'] as const;
/** 결재함 상세와 같은 키 모양(`approval-inbox/queries.ts` `inboxKeys.detail`) — 같은 응답이라 캐시를 함께 쓴다. */
const approvalDetailKey = (id: number) => [...APPROVAL_INBOX_KEY, 'detail', id] as const;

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
  /** 결재를 마쳤다 — 부른 쪽이 결과를 알린다. */
  onDecided: (decision: Decision) => void;
  /** [발주 연결] · [작업지시 연결]을 눌렀다 — 부른 쪽이 연결 창을 연다(omf-all-around#383). */
  onLink: (kind: LinkKind) => void;
}

/**
 * 등록 건 보기 — 누구나 정보를 보고, **지금 차례 결재자(`canDecide`)에게만** [반려] · [승인]이 선다(사용자 결정 2026-12-02).
 * 결재함과 같은 승인 · 반려 경로를 쓴다 — 마지막 승인이면 서버가 같은 트랜잭션에서 LOT · 재고를 만든다.
 */
export const DetailDialog = ({
  row,
  place,
  reasonName,
  onClose,
  onDecided,
  onLink,
}: DetailDialogProps) => {
  const { client } = useApiClient();
  const commentId = useId();
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [sent, setSent] = useState<Decision | null>(null);
  const requestId = row.approvalRequestId ?? null;
  const canDecide = row.canDecide && requestId !== null;
  const status = rowStatusOf(row);
  /* 반려된 건은 결재 요청에서 반려한 차례의 의견을 읽어 「반려 사유」로 보인다(사용자 지시 2026-12-02). */
  const rejection = useQuery({
    queryKey: approvalDetailKey(requestId ?? -1),
    enabled: status === 'REJECTED' && requestId !== null,
    queryFn: () => {
      /* 없는 번호를 0으로 메우지 않는다(`queries.ts` 와 같은 원칙) — `enabled` 가 막아 닿지 않는다. */
      if (requestId === null) throw new Error('결재 요청이 없는 등록입니다.');
      return runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: requestId } },
        }),
      );
    },
  });
  const rejectReason =
    rejection.data?.steps.find((step) => step.decisionCode === 'REJECTED')?.decisionComment ?? null;

  /* 승인 · 반려는 결재 차례(`canDecide`)일 때만 서고 그때는 번호가 있다 — 없는 번호를 0으로 메우지 않는다. */
  const requestIdOrThrow = (): number => {
    if (requestId === null) throw new Error('결재 요청이 없는 등록은 결재하지 않습니다.');
    return requestId;
  };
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
          path: { approvalRequestId: requestIdOrThrow() },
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
          path: { approvalRequestId: requestIdOrThrow() },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    onSuccess: () => onDecided('reject'),
  });
  /*
   * 잠금 토큰(ETag)을 받는 동안에도 단추를 잠근다 — 그 사이 두 번 누르면 승인 · 반려가 두 번 나가고, [닫기]를 누르면 창은
   * 닫혔는데 결재는 나갔다(PR #1857 리뷰). 같은 순간의 두 번째 누름은 상태가 그려지기 전이라 ref 로 막는다.
   */
  const [preparing, setPreparing] = useState<Decision | null>(null);
  const preparingRef = useRef(false);
  const isSaving = approve.isSaving || reject.isSaving || preparing !== null;
  const active = sent === 'reject' ? reject : approve;

  const decide = async (decision: Decision): Promise<void> => {
    if (requestId === null || preparingRef.current) return;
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
    preparingRef.current = true;
    setPreparing(decision);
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
    } finally {
      preparingRef.current = false;
      setPreparing(null);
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
  const linkKind = linkKindOf(row);
  /* 이은 등록은 무엇에 언제 이었고 ERP 로 어디까지 갔는지 보인다(omf-all-around#383). */
  const linkedRow =
    row.linkedAt === null || row.linkedAt === undefined
      ? null
      : [
          row.lotTypeCode === 'MATERIAL'
            ? {
                label: t.detail.linkedPurchaseOrder,
                value:
                  row.erpPurchaseOrderNo === null || row.erpPurchaseOrderNo === undefined
                    ? null
                    : t.detail.purchaseOrderLine(
                        row.erpPurchaseOrderNo,
                        String(row.purchaseOrderLineNo ?? ''),
                      ),
              }
            : { label: t.detail.linkedProductionOrder, value: row.erpOrderNo ?? null },
          { label: t.detail.linkedAt, value: formatPlantDateTime(row.linkedAt) ?? row.linkedAt },
          {
            label: t.detail.erpStatus,
            value: isErpMessageStatus(row.erpMessageStatusCode)
              ? t.erpStatus[row.erpMessageStatusCode]
              : (row.erpMessageStatusCode ?? null),
          },
        ];

  return (
    <Dialog
      /* 다른 확인 · 정보 창과 같은 틀(#360) — 제목 앞 아이콘, 바깥 클릭 · X 로 닫지 않고 바닥 단추로만 닫는다. */
      className={canDecide ? 'dialog-icon-check' : 'dialog-icon-info'}
      open
      size={canDecide ? 'lg' : 'md'}
      title={canDecide ? t.detail.decideTitle : t.detail.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      footer={
        canDecide ? (
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {t.actions.close}
          </Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onClose}>
              {t.actions.close}
            </Button>
            {/* 반영된 자재 · 생산 등록을 아직 잇지 않았으면 연결 단추(omf-all-around#383). */}
            {linkKind !== null && (
              <Button onClick={() => onLink(linkKind)}>
                {linkKind === 'purchaseOrder'
                  ? t.actions.linkPurchaseOrder
                  : t.actions.linkProductionOrder}
              </Button>
            )}
          </>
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
              /* 상태는 목록과 같은 표식(사용자 지시 2026-12-02). */
              value:
                status === null ? null : (
                  <Chip variant="status" size="sm" status={STATUS_TONE[status]}>
                    {t.status[status]}
                  </Chip>
                ),
              isKey: true,
            },
          ],
          ...(status === 'REJECTED'
            ? [[{ label: t.detail.rejectReason, value: rejectReason }]]
            : []),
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
          ...(linkedRow === null ? [] : [linkedRow]),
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
          {/*
           * 결재 의견 아래 한 줄 — 왼쪽 되돌릴 수 없다는 안내, 오른쪽 [반려] · [승인](사용자 지시 2026-12-02). 바닥 줄은 [닫기].
           * [반려]는 결재 의견을 적었을 때만 켠다.
           */}
          <div className="stock-direct-registration-approve">
            <p className="iqc-inspection-action-note" data-tone="warning">
              <Icon name="warning" size={14} aria-hidden />
              {t.decision.approveNote}
            </p>
            <Button
              variant="outlined"
              loading={reject.isSaving || preparing === 'reject'}
              disabled={isSaving || comment.trim() === ''}
              onClick={() => void decide('reject')}
            >
              {t.decision.reject}
            </Button>
            <Button
              loading={approve.isSaving || preparing === 'approve'}
              disabled={isSaving}
              onClick={() => void decide('approve')}
            >
              {t.decision.approve}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
};
