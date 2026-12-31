import { createIdempotencyKey, type ApiError, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { PENDING_COUNTS_KEY } from '../../patterns/pending-counts-key';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import {
  ApiRequestError,
  runRequest,
  runRequestWithResponse,
  toApiError,
} from '../../patterns/request';
import { isOutcomeUnknown } from '../pop-scan-issue/model';
import { disposalRequestKeys, issueDetailPath } from './queries';
import {
  toBusinessDate,
  withOccurrence,
  type ApprovalRequestCreate,
  type GoodsIssueDraft,
} from './request-draft';

type GoodsIssue = components['schemas']['GoodsIssue'];
type PostRequest = components['schemas']['PostRequest'];

const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

const missingSubmitTokenError = (): ApiError => ({
  kind: 'validation',
  errors: [
    {
      scope: 'screen',
      code: 'SUBMIT_TOKEN_MISSING',
      message: messages.productDisposalRequest.errors.submitTokenMissing,
    },
  ],
});

export interface DisposalRequestPayload {
  issue: GoodsIssueDraft;
  approval: ApprovalRequestCreate;
}

const INLINE_FIELDS: readonly string[] = ['reasonCode', 'reason'];

const NO_INLINE_FIELDS: readonly string[] = [];

export interface DisposalRequestOptions {
  onSuccess: (goodsIssueId: number) => void;
}

export const approvalKeyOf = (issueKey: string): string => {
  const digits = issueKey.toLowerCase().replace(/-/g, '');
  const rotated = [...digits]
    .map((digit, index) =>
      index === 12 || index === 16 ? digit : ((parseInt(digit, 16) + 1) % 16).toString(16),
    )
    .join('');

  return [
    rotated.slice(0, 8),
    rotated.slice(8, 12),
    rotated.slice(12, 16),
    rotated.slice(16, 20),
    rotated.slice(20),
  ].join('-');
};

const useSendAtFirstTime = () => {
  const held = useRef<{ key: string; at: Date } | null>(null);

  return async <T>(key: string, send: (at: Date) => Promise<T>): Promise<T> => {
    if (held.current?.key !== key) held.current = { key, at: new Date() };

    try {
      return await send(held.current.at);
    } catch (cause) {
      if (!isOutcomeUnknown(toApiError(cause))) held.current = null;
      throw cause;
    }
  };
};

export const useDisposalRequestMutation = (
  options: DisposalRequestOptions,
): MasterWriteResult<DisposalRequestPayload> => {
  const { client } = useApiClient();
  const sendAtFirstTime = useSendAtFirstTime();

  return useMasterWrite<DisposalRequestPayload, GoodsIssue>({
    request: async (body, headers) => {
      const created = await sendAtFirstTime(headers['Idempotency-Key'], (at) =>
        runRequestWithResponse(() =>
          client.POST('/logistics/goods-issues', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: withOccurrence(body.issue, at),
          }),
        ),
      );

      const { goodsIssue } = created.data;

      const ifMatch = created.response.headers.get('etag');

      if (ifMatch === null) throw new ApiRequestError(missingSubmitTokenError());

      const submitted = await client.POST(
        '/logistics/goods-issues/{goodsIssueId}:request-approval',
        {
          params: {
            path: { goodsIssueId: goodsIssue.goodsIssueId },
            header: {
              'Idempotency-Key': approvalKeyOf(headers['Idempotency-Key']),
              'If-Match': ifMatch,
            },
          },
          body: body.approval,
        },
      );

      if (submitted.error !== undefined) return { ...submitted, data: undefined };

      return { ...created, data: goodsIssue };
    },
    etagPath: null,
    invalidateKeys: [disposalRequestKeys.all, APPROVAL_INBOX_KEY],
    knownFields: INLINE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (data) => options.onSuccess(data.goodsIssueId),
  });
};

export const useDisposalPostMutation = (
  options: DisposalPostOptions,
): MasterWriteResult<DisposalPostPayload> => {
  const { client } = useApiClient();
  const sendAtFirstTime = useSendAtFirstTime();

  return useMasterWrite<DisposalPostPayload, GoodsIssue>({
    request: (body, headers) => {
      if (options.goodsIssueId === null) {
        throw new Error('전기할 전표를 고르기 전에는 전기하지 않습니다.');
      }

      const header = {
        'Idempotency-Key': headers['Idempotency-Key'],
        'If-Match': requireIfMatch(headers),
      };

      return sendAtFirstTime(headers['Idempotency-Key'], (at) =>
        runRequestWithResponse(() =>
          client.POST('/logistics/goods-issues/{goodsIssueId}:post', {
            params: { path: { goodsIssueId: body.goodsIssueId }, header },
            body: withPostOccurrence(at),
          }),
        ),
      );
    },
    etagPath: options.goodsIssueId === null ? null : issueDetailPath(options.goodsIssueId),
    invalidateKeys: [disposalRequestKeys.all],
    knownFields: NO_INLINE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: () => options.onSuccess(),
  });
};

export interface DisposalPostPayload {
  goodsIssueId: number;
}

const withPostOccurrence = (now: Date): PostRequest => ({
  businessDate: toBusinessDate(now),
  occurredAt: now.toISOString(),
});

export interface DisposalPostOptions {
  goodsIssueId: number | null;
  onSuccess: () => void;
}

export interface DisposalResubmitPayload {
  goodsIssueId: number;
  approval: ApprovalRequestCreate;
}

export const useDisposalResubmitMutation = (options: {
  goodsIssueId: number | null;
  onSuccess: () => void;
}): MasterWriteResult<DisposalResubmitPayload> => {
  const { client } = useApiClient();

  return useMasterWrite<DisposalResubmitPayload, unknown>({
    request: (body, headers) =>
      client.POST('/logistics/goods-issues/{goodsIssueId}:request-approval', {
        params: {
          path: { goodsIssueId: body.goodsIssueId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: body.approval,
      }),
    etagPath: options.goodsIssueId === null ? null : issueDetailPath(options.goodsIssueId),
    invalidateKeys: [disposalRequestKeys.all, APPROVAL_INBOX_KEY],
    knownFields: INLINE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: () => options.onSuccess(),
  });
};

export interface DisposalBatchItem {
  decisionId: number;
  label: string;
  payload: DisposalRequestPayload;
}

export type DisposalBatchOutcome =
  | { decisionId: number; label: string; kind: 'done'; goodsIssueNo: string }
  | { decisionId: number; label: string; kind: 'createFailed'; error: ApiError }
  | {
      decisionId: number;
      label: string;
      kind: 'submitFailed';
      goodsIssueNo: string;
      error: ApiError;
    };

interface BatchKey {
  signature: string;
  key: string;
  at: Date;
}

export const useDisposalBatchRequest = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const keys = useRef(new Map<number, BatchKey>());
  const [isRunning, setIsRunning] = useState(false);
  const [outcomes, setOutcomes] = useState<DisposalBatchOutcome[] | null>(null);

  const keyOf = (item: DisposalBatchItem): BatchKey => {
    const signature = JSON.stringify(item.payload);
    const kept = keys.current.get(item.decisionId);
    if (kept !== undefined && kept.signature === signature) return kept;

    const fresh = { signature, key: createIdempotencyKey(), at: new Date() };
    keys.current.set(item.decisionId, fresh);
    return fresh;
  };

  const sendOne = async (item: DisposalBatchItem): Promise<DisposalBatchOutcome> => {
    const { key, at } = keyOf(item);
    const base = { decisionId: item.decisionId, label: item.label };

    let goodsIssue: GoodsIssue;
    let ifMatch: string | null;
    try {
      const created = await runRequestWithResponse(() =>
        client.POST('/logistics/goods-issues', {
          params: { header: { 'Idempotency-Key': key } },
          body: withOccurrence(item.payload.issue, at),
        }),
      );
      goodsIssue = created.data.goodsIssue;
      ifMatch = created.response.headers.get('etag');
    } catch (cause) {
      return { ...base, kind: 'createFailed', error: toApiError(cause) };
    }

    keys.current.delete(item.decisionId);

    try {
      if (ifMatch === null) throw new ApiRequestError(missingSubmitTokenError());
      await runRequest(() =>
        client.POST('/logistics/goods-issues/{goodsIssueId}:request-approval', {
          params: {
            path: { goodsIssueId: goodsIssue.goodsIssueId },
            header: { 'Idempotency-Key': approvalKeyOf(key), 'If-Match': ifMatch },
          },
          body: item.payload.approval,
        }),
      );
    } catch (cause) {
      return {
        ...base,
        kind: 'submitFailed',
        goodsIssueNo: goodsIssue.goodsIssueNo,
        error: toApiError(cause),
      };
    }

    return { ...base, kind: 'done', goodsIssueNo: goodsIssue.goodsIssueNo };
  };

  const run = async (items: readonly DisposalBatchItem[]): Promise<DisposalBatchOutcome[]> => {
    setIsRunning(true);
    setOutcomes(null);
    const results: DisposalBatchOutcome[] = [];
    try {
      for (const item of items) results.push(await sendOne(item));
    } finally {
      setIsRunning(false);
      setOutcomes(results);
      void queryClient.invalidateQueries({ queryKey: disposalRequestKeys.all });
      void queryClient.invalidateQueries({ queryKey: APPROVAL_INBOX_KEY });
      void queryClient.invalidateQueries({ queryKey: PENDING_COUNTS_KEY });
    }
    return results;
  };

  return {
    run,
    isRunning,
    outcomes,
    reset: () => {
      setOutcomes(null);
    },
  };
};

export interface DisposalPostOutcome {
  goodsIssueId: number;
  goodsIssueNo: string;
  error: ApiError | null;
}

export const useDisposalBatchPost = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const keys = useRef(new Map<number, { key: string; at: Date }>());
  const [isRunning, setIsRunning] = useState(false);
  const [outcomes, setOutcomes] = useState<DisposalPostOutcome[] | null>(null);

  const sendOne = async (issue: {
    goodsIssueId: number;
    goodsIssueNo: string;
  }): Promise<DisposalPostOutcome> => {
    const { goodsIssueId, goodsIssueNo } = issue;
    const kept = keys.current.get(goodsIssueId) ?? { key: createIdempotencyKey(), at: new Date() };
    keys.current.set(goodsIssueId, kept);

    try {
      const detail = await runRequestWithResponse(() =>
        client.GET('/logistics/goods-issues/{goodsIssueId}', {
          params: { path: { goodsIssueId } },
        }),
      );
      const ifMatch = detail.response.headers.get('etag');
      if (ifMatch === null) {
        throw new ApiRequestError({
          kind: 'validation',
          errors: [
            {
              scope: 'screen',
              code: 'POST_TOKEN_MISSING',
              message: messages.productDisposalRequest.issue.tokenFailed,
            },
          ],
        });
      }
      await runRequest(() =>
        client.POST('/logistics/goods-issues/{goodsIssueId}:post', {
          params: {
            path: { goodsIssueId },
            header: { 'Idempotency-Key': kept.key, 'If-Match': ifMatch },
          },
          body: withPostOccurrence(kept.at),
        }),
      );
    } catch (cause) {
      return { goodsIssueId, goodsIssueNo, error: toApiError(cause) };
    }

    keys.current.delete(goodsIssueId);
    return { goodsIssueId, goodsIssueNo, error: null };
  };

  const run = async (
    issues: readonly { goodsIssueId: number; goodsIssueNo: string }[],
  ): Promise<DisposalPostOutcome[]> => {
    setIsRunning(true);
    setOutcomes(null);
    const results: DisposalPostOutcome[] = [];
    try {
      for (const issue of issues) results.push(await sendOne(issue));
    } finally {
      setIsRunning(false);
      setOutcomes(results);
      void queryClient.invalidateQueries({ queryKey: disposalRequestKeys.all });
    }
    return results;
  };

  return { run, isRunning, outcomes, reset: () => setOutcomes(null) };
};
