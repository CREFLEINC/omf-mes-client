import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { useMutation } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText } from '../release-runner';

// 서버에 이력 사유로 저장되는 값이라 언어와 무관하게 고정한다.
const UNCONFIRM_REASON = '편성 수정';
const t = messages.erpWoPlanning.unconfirm;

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
        {t.button}
      </Button>
      {open && (
        <Dialog
          className="dialog-icon-edit"
          open
          size="sm"
          title={t.button}
          onClose={close}
          footer={
            <>
              <Button variant="outlined" onClick={close} disabled={cancel.isPending}>
                {messages.erpWoPlanning.common.cancel}
              </Button>
              <Button loading={cancel.isPending} onClick={() => cancel.mutate()}>
                {t.confirm}
              </Button>
            </>
          }
        >
          <p>{t.body}</p>
          {cancel.error && (
            <AlertBanner variant="error" title={apiErrorText(toApiError(cancel.error))} />
          )}
        </Dialog>
      )}
    </>
  );
}
