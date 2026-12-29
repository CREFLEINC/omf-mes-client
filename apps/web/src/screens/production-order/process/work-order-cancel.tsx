import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { fetchCodeValueList } from '../../../patterns/code-value-list';
import { codeValueName } from '../../../patterns/master-name';
import { runRequest, toApiError } from '../../../patterns/request';
import { Select } from '../../../patterns/select';
import { apiErrorText } from '../release-runner';
import type { OrderWorkOrder } from './queries';

const t = messages.erpWorkOrderFlow.process.release.view.cancel;

export const CANCEL_REASON_GROUP = 'WORK_ORDER_CANCEL_REASON';

const CANCELLABLE = new Set(['PLANNED', 'CONFIRMED', 'RELEASED']);
const STARTED = new Set(['IN_PROGRESS', 'SUSPENDED']);

export const cancelBlockedReason = (statusCode: string): string | null =>
  CANCELLABLE.has(statusCode)
    ? null
    : STARTED.has(statusCode)
      ? t.startedBlocked
      : t.finishedBlocked;

export const WorkOrderCancelButton = ({
  workOrder,
  siblingCount,
  onDone,
}: {
  workOrder: OrderWorkOrder;
  siblingCount: number;
  onDone: (workOrderNo: string) => Promise<void>;
}) => {
  const [open, setOpen] = useState(false);
  const blocked = cancelBlockedReason(workOrder.statusCode);
  return (
    <>
      <Button
        size="sm"
        variant="outlined"
        disabled={blocked !== null}
        aria-describedby={
          blocked === null ? undefined : `wo-cancel-blocked-${String(workOrder.workOrderId)}`
        }
        onClick={() => setOpen(true)}
      >
        {t.button}
      </Button>
      {open && (
        <WorkOrderCancelDialog
          workOrder={workOrder}
          siblingCount={siblingCount}
          onClose={() => setOpen(false)}
          onDone={async () => {
            await onDone(workOrder.workOrderNo);
            setOpen(false);
          }}
        />
      )}
    </>
  );
};

export const WorkOrderCancelBlocked = ({ workOrder }: { workOrder: OrderWorkOrder }) => {
  const blocked = cancelBlockedReason(workOrder.statusCode);
  return blocked === null ? null : (
    <p
      id={`wo-cancel-blocked-${String(workOrder.workOrderId)}`}
      className="erp-wo-cancel-blocked"
      role="note"
    >
      {blocked}
    </p>
  );
};

const WorkOrderCancelDialog = ({
  workOrder,
  siblingCount,
  onClose,
  onDone,
}: {
  workOrder: OrderWorkOrder;
  siblingCount: number;
  onClose: () => void;
  onDone: () => Promise<void>;
}) => {
  const { client, etags } = useApiClient();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [key] = useState(() => createIdempotencyKey());
  const path = `/production/work-orders/${String(workOrder.workOrderId)}`;

  const detail = useQuery({
    queryKey: ['work-orders', 'cancel-detail', workOrder.workOrderId],
    gcTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: {
            path: { workOrderId: workOrder.workOrderId },
            query: { withPreIssuedLots: true },
          },
          signal,
        }),
      ),
  });
  const reasons = useQuery({
    queryKey: ['code-values', CANCEL_REASON_GROUP],
    queryFn: (context) =>
      fetchCodeValueList(context, client, { codeGroupCode: CANCEL_REASON_GROUP }),
  });
  const options = (reasons.data?.items ?? [])
    .filter((value) => value.isActive)
    .map((value) => ({ value: value.code, label: codeValueName(CANCEL_REASON_GROUP, value) }));

  const cancel = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/production/work-orders/{workOrderId}:cancel', {
          params: {
            path: { workOrderId: workOrder.workOrderId },
            header: { 'Idempotency-Key': key, 'If-Match': etags.ifMatch(path) ?? '' },
          },
          body: { reasonCode: reason },
        }),
      ),
    onSuccess: onDone,
  });

  const slotCount = detail.data?.preIssuedLots?.slotCount;
  const close = () => {
    if (!cancel.isPending) onClose();
  };
  const ready = reason !== '' && detail.isSuccess && !cancel.isPending;

  return (
    <Dialog
      open
      size="md"
      className="dialog-icon-edit erp-wo-cancel-dialog"
      title={t.title}
      closeOnBackdropClick={false}
      onClose={close}
      footer={
        <>
          <Button variant="outlined" onClick={close} disabled={cancel.isPending}>
            {t.close}
          </Button>
          <Button
            loading={cancel.isPending}
            disabled={!ready}
            onClick={() => {
              if (ready) cancel.mutate();
            }}
          >
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="erp-wo-cancel-content">
        <dl className="erp-wo-cancel-facts">
          <div>
            <dt>{t.workOrder}</dt>
            <dd className="mono-cell">{workOrder.workOrderNo}</dd>
          </div>
          <div>
            <dt>{messages.erpWorkOrderFlow.process.release.view.columns.operation}</dt>
            <dd>{workOrder.operationName || '—'}</dd>
          </div>
        </dl>
        <ul className="erp-wo-cancel-effects">
          <li>{t.onlyThis}</li>
          {slotCount !== 0 && (
            <li>{slotCount === undefined ? t.lotsUnknown : t.lots(slotCount)}</li>
          )}
          <li>{t.issued}</li>
          <li>{t.sharedRequest}</li>
          <li>{siblingCount > 0 ? t.planStays(siblingCount) : t.planFrees}</li>
          <li>{t.irreversible}</li>
        </ul>
        <div className="field-cell">
          <label className="field-label" htmlFor={reasonId}>
            {t.reason}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </label>
          <Select
            id={reasonId}
            size="md"
            aria-label={t.reason}
            placeholder={t.reasonPlaceholder}
            options={options}
            value={reason === '' ? null : reason}
            disabled={cancel.isPending}
            onChange={(value) => setReason(value)}
          />
        </div>
        {detail.isError && (
          <AlertBanner variant="error" title={apiErrorText(toApiError(detail.error))} />
        )}
        {reasons.isError && (
          <AlertBanner variant="error" title={apiErrorText(toApiError(reasons.error))} />
        )}
        {cancel.isError && (
          <AlertBanner variant="error" title={apiErrorText(toApiError(cancel.error))} />
        )}
      </div>
    </Dialog>
  );
};
