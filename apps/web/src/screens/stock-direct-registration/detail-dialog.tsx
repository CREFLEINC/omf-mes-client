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
import { LinkButton } from './link-button';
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
const APPROVAL_INBOX_KEY = ['approval-requests'] as const;
const approvalDetailKey = (id: number) => [...APPROVAL_INBOX_KEY, 'detail', id] as const;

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
  onDecided: (decision: Decision) => void;
  onLink: (kind: LinkKind) => void;
}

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
  const rejection = useQuery({
    queryKey: approvalDetailKey(requestId ?? -1),
    enabled: status === 'REJECTED' && requestId !== null,
    queryFn: () => {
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
            {linkKind !== null && (
              <LinkButton row={row} kind={linkKind} onClick={() => onLink(linkKind)} />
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
