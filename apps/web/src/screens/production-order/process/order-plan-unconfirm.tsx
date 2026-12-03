import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { useMutation } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useState } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest, toApiError } from '../../../patterns/request';
import { apiErrorText } from '../release-runner';

/**
 * 서버에 남기는 까닭 — 계약이 필수로 받지만 사람이 적지 않는다(사용자 지시 2026-12-03 「편성 수정 사유는 입력하지 않아도
 * 됨, 수정하시겠습니까? 확인만」).
 */
const UNCONFIRM_REASON = '편성 수정';

/**
 * [편성 수정] — 이 오더의 편성을 마친(확정) 계획을 모두 다시 고칠 수 있게(작성중) 되돌리고 배포 전 작업지시를 취소한다.
 * 사유 입력 없이 「수정하시겠습니까?」 확인 창만 띄운다.
 */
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
