import { AlertBanner, Button, Icon, TextField } from '@crefle/web-ui';
import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { registrationKeys } from './queries';

const t = messages.stockDirectRegistration;

export type Decision = 'approve' | 'reject';
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];

const approvalPath = (id: number): string => `/app/approval-requests/${String(id)}`;
export const APPROVAL_INBOX_KEY = ['approval-requests'] as const;
const approvalDetailKey = (id: number) => [...APPROVAL_INBOX_KEY, 'detail', id] as const;

export const DecisionErrorBanner = ({ error }: { error: ApiError | null }) => {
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

export const useApprovalDetail = (requestId: number | null, enabled: boolean) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: approvalDetailKey(requestId ?? -1),
    enabled: enabled && requestId !== null,
    queryFn: ({ signal }) => {
      if (requestId === null) throw new Error('결재 요청이 없는 등록입니다.');
      return runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: requestId } },
          signal,
        }),
      );
    },
  });
};

export const useApprovalDecision = (
  requestId: number | null,
  onDecided: (decision: Decision) => void,
  invalidateKeys: readonly (readonly unknown[])[] = [],
) => {
  const { client } = useApiClient();
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [sent, setSent] = useState<Decision | null>(null);

  const requestIdOrThrow = (): number => {
    if (requestId === null) throw new Error('결재 요청이 없는 등록은 결재하지 않습니다.');
    return requestId;
  };
  const writeOptions = {
    etagPath: requestId === null ? null : approvalPath(requestId),
    invalidateKeys: [registrationKeys.all, APPROVAL_INBOX_KEY, ...invalidateKeys],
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

  return {
    comment,
    setComment: (value: string) => {
      setComment(value);
      if (commentError !== undefined) setCommentError(undefined);
    },
    commentError,
    loadError,
    isSaving,
    preparing,
    approve,
    reject,
    error: active.error,
    decide,
  };
};

export type ApprovalDecision = ReturnType<typeof useApprovalDecision>;

export const DecisionControls = ({
  decision,
  note,
}: {
  decision: ApprovalDecision;
  note: string;
}) => {
  const commentId = useId();
  return (
    <>
      <div className="field-cell">
        <label className="field-label" htmlFor={commentId}>
          {t.decision.commentLabel}
        </label>
        <TextField
          id={commentId}
          fullWidth
          value={decision.comment}
          disabled={decision.isSaving}
          placeholder={t.decision.commentPlaceholder}
          error={decision.commentError}
          onChange={(event) => decision.setComment(event.target.value)}
        />
      </div>
      <div className="stock-direct-registration-approve">
        <p className="iqc-inspection-action-note" data-tone="warning">
          <Icon name="warning" size={14} aria-hidden />
          {note}
        </p>
        <Button
          variant="outlined"
          loading={decision.reject.isSaving || decision.preparing === 'reject'}
          disabled={decision.isSaving || decision.comment.trim() === ''}
          onClick={() => void decision.decide('reject')}
        >
          {t.decision.reject}
        </Button>
        <Button
          loading={decision.approve.isSaving || decision.preparing === 'approve'}
          disabled={decision.isSaving}
          onClick={() => void decision.decide('approve')}
        >
          {t.decision.approve}
        </Button>
      </div>
    </>
  );
};
