import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { useMutation } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText } from '../release-runner';

export function OrderPlanUnconfirm({
  orderId,
  onDone,
}: {
  orderId: number;
  onDone: () => Promise<void>;
}) {
  const { client } = useApiClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(() => createIdempotencyKey());
  const cancel = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}:unconfirm-plans', {
          params: { path: { productionOrderId: orderId }, header: { 'Idempotency-Key': key } },
          body: { reason: reason.trim() },
        }),
      ),
    onSuccess: async () => {
      await onDone();
      setOpen(false);
    },
  });
  const close = () => {
    if (!cancel.isPending) setOpen(false);
  };
  return (
    <>
      <Button
        variant="outlined"
        onClick={() => {
          setReason('');
          setKey(createIdempotencyKey());
          cancel.reset();
          setOpen(true);
        }}
      >
        확정 취소
      </Button>
      {open && (
        <Dialog
          className="dialog-icon-cancel"
          open
          title="생산계획 확정 취소"
          onClose={close}
          footer={
            <>
              <Button variant="outlined" onClick={close} disabled={cancel.isPending}>
                닫기
              </Button>
              <Button disabled={!reason.trim() || cancel.isPending} onClick={() => cancel.mutate()}>
                확정 취소
              </Button>
            </>
          }
        >
          <p>이 오더의 확정 계획 전체를 작성중으로 돌리고 미배포 작업지시를 취소합니다.</p>
          <TextField
            label="취소 사유"
            value={reason}
            required
            maxLength={500}
            fullWidth
            disabled={cancel.isPending}
            onChange={(event) => {
              setReason(event.target.value);
              setKey(createIdempotencyKey());
            }}
          />
          {cancel.error && (
            <AlertBanner variant="error" title={apiErrorText(toApiError(cancel.error))} />
          )}
        </Dialog>
      )}
    </>
  );
}
