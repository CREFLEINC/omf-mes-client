import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { useMutation } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText } from '../release-runner';

const UNCONFIRM_REASON = '편성 수정';

export function OrderPlanUnconfirm({
  orderId,
  onDone,
}: {
  orderId: number;
  onDone: () => Promise<void>;
}) {
  const { client } = useApiClient();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(() => createIdempotencyKey());
  const cancel = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}:unconfirm-plans', {
          params: { path: { productionOrderId: orderId }, header: { 'Idempotency-Key': key } },
          body: { reason: UNCONFIRM_REASON },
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
          setKey(createIdempotencyKey());
          cancel.reset();
          setOpen(true);
        }}
      >
        편성 수정
      </Button>
      {open && (
        <Dialog
          className="dialog-icon-edit"
          open
          size="sm"
          title="편성 수정"
          onClose={close}
          footer={
            <>
              <Button variant="outlined" onClick={close} disabled={cancel.isPending}>
                취소
              </Button>
              <Button loading={cancel.isPending} onClick={() => cancel.mutate()}>
                수정
              </Button>
            </>
          }
        >
          <p>
            편성을 마친 계획을 다시 고칠 수 있게 되돌리고, 배포하지 않은 작업지시는 취소합니다.
            수정하시겠습니까?
          </p>
          {cancel.error && (
            <AlertBanner variant="error" title={apiErrorText(toApiError(cancel.error))} />
          )}
        </Dialog>
      )}
    </>
  );
}
