import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { INBOUND_INVALIDATE } from './inbound-queries';

export const PlanUpdateNotice = ({
  requestId,
  dirty = false,
  enabled = true,
}: {
  requestId: number;
  dirty?: boolean;
  enabled?: boolean;
}) => {
  const { client } = useApiClient();
  const queries = useQueryClient();
  const [asking, setAsking] = useState(false);
  const t = messages.partsIqcInspection.planUpdate;
  const check = useQuery({
    queryKey: ['inspection-plan-update', requestId],
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}/plan-update', {
          params: { path: { inspectionRequestId: requestId } },
          signal,
        }),
      ),
    staleTime: 0,
  });
  const apply = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/quality/inspection-requests/{inspectionRequestId}:apply-latest-plan', {
          params: {
            path: { inspectionRequestId: requestId },
            header: { 'Idempotency-Key': createIdempotencyKey() },
          },
          body: {
            versionNo: check.data!.versionNo,
            inspectionPlanVersionId: check.data!.latestVersionId!,
          },
        }),
      ),
    onSuccess: async () => {
      setAsking(false);
      await Promise.all(
        [...INBOUND_INVALIDATE, ['inspection-plan-update', requestId]].map((queryKey) =>
          queries.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: () => {
      void check.refetch();
    },
  });
  if (enabled && check.isError)
    return (
      <AlertBanner
        variant="warning"
        title={t.checkFailed}
        action={
          <Button
            size="sm"
            variant="outlined"
            onClick={() => {
              void check.refetch();
            }}
          >
            {t.retry}
          </Button>
        }
      />
    );
  const data = check.data;
  if (
    !enabled ||
    data === undefined ||
    data.latestVersionId === null ||
    data.latestVersionId === data.currentVersionId
  )
    return null;
  const blocked = dirty || !data.available;
  return (
    <>
      <AlertBanner
        variant="info"
        title={t.title}
        action={
          <Button
            size="sm"
            variant="outlined"
            disabled={blocked || apply.isPending}
            onClick={() => setAsking(true)}
          >
            {t.apply}
          </Button>
        }
      >
        <p>{t.versions(data.currentPlanVersion, data.latestPlanVersion)}</p>
        {dirty ? <p>{t.unsaved}</p> : data.blockedReason === null ? null : <p>{t.resultsExist}</p>}
        {apply.isError ? <p role="alert">{t.failed}</p> : null}
      </AlertBanner>
      {asking ? (
        <Dialog
          open
          size="sm"
          title={t.confirmTitle}
          onClose={() => {
            if (!apply.isPending) setAsking(false);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                disabled={apply.isPending}
                onClick={() => setAsking(false)}
              >
                {t.keep}
              </Button>
              <Button disabled={blocked || apply.isPending} onClick={() => apply.mutate()}>
                {t.apply}
              </Button>
            </>
          }
        >
          <p>{t.versions(data.currentPlanVersion, data.latestPlanVersion)}</p>
          <p>{t.description}</p>
          {apply.isError ? <p role="alert">{t.failed}</p> : null}
        </Dialog>
      ) : null}
    </>
  );
};
