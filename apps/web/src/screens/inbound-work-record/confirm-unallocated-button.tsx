import { Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { PENDING_COUNTS_KEY } from '../../patterns/pending-counts-key';
import type { WorkRecordDetail } from './forward-contract';
import { classifyFailure, confirmUnallocated } from './mutations';
import { workRecordKeys } from './queries';
import { formatQty } from './types';

const t = messages.inboundWorkRecord;

export const ConfirmUnallocatedButton = ({
  detail,
  disabled,
}: {
  detail: WorkRecordDetail;
  disabled: boolean;
}) => {
  const { client } = useApiClient();
  const toast = useToast();
  const queryClient = useQueryClient();
  const confirm = useMutation({
    mutationFn: () =>
      confirmUnallocated(client, detail.inboundLotId, detail.versionNo, detail.unallocatedQty),
    onSuccess: () =>
      toast.show({
        variant: 'success',
        description: t.detail.excessConfirmed(formatQty(detail.unallocatedQty), detail.uomCode),
      }),
    onError: (cause) =>
      toast.show({
        variant: 'error',
        description:
          classifyFailure(cause).kind === 'other'
            ? t.detail.confirmExcessFailed
            : t.errors.conflict,
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: workRecordKeys.all });
      void queryClient.invalidateQueries({ queryKey: PENDING_COUNTS_KEY });
    },
  });
  return (
    <Button
      variant="outlined"
      disabled={disabled}
      loading={confirm.isPending}
      onClick={() => confirm.mutate()}
    >
      {t.detail.confirmExcess}
    </Button>
  );
};
