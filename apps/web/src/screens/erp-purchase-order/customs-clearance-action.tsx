import { AlertBanner, Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError, toApiError } from '../../patterns/request';
import { CustomsCandidatePicker } from './customs-candidate-picker';
import {
  CUSTOMS_RESULT,
  customsErrorMessage,
  summarizeCustomsResult,
  useFetchCustomsClearances,
} from './customs-clearance';

const t = messages.erpPurchaseOrder;

export const CustomsClearanceAction = ({
  purchaseOrderId,
  onFetched,
}: {
  purchaseOrderId: number;
  onFetched?: () => void;
}) => {
  const toast = useToast();
  const fetch = useFetchCustomsClearances();
  const multiple = (fetch.data?.lines ?? []).filter(
    (line) => line.result === CUSTOMS_RESULT.multiple,
  );

  return (
    <>
      <Button
        size="sm"
        variant="outlined"
        loading={fetch.isPending}
        disabled={fetch.isPending}
        onClick={() => {
          fetch.reset();
          fetch.mutate(purchaseOrderId, {
            onSuccess: (result) => {
              toast.show({ variant: 'success', description: summarizeCustomsResult(result) });
              onFetched?.();
            },
          });
        }}
      >
        {t.customs.fetch}
      </Button>
      {(fetch.isError || multiple.length > 0) && (
        <div className="erp-po-customs-result">
          {fetch.isError && (
            <AlertBanner variant="error" title={t.customs.fetchFailedTitle}>
              {customsErrorMessage(
                toApiError(fetch.error),
                fetch.error instanceof ApiRequestError ? fetch.error.httpStatus : undefined,
              )}
            </AlertBanner>
          )}
          {multiple.length > 0 && (
            <CustomsCandidatePicker
              lines={multiple.map((line) => ({
                purchaseOrderLineId: line.purchaseOrderLineId,
                label: t.customs.multipleLineLabel(line.lineNo),
                candidates: line.candidates,
              }))}
              {...(onFetched === undefined ? {} : { onSelected: () => onFetched() })}
            />
          )}
        </div>
      )}
    </>
  );
};
