import { AlertBanner, Button, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError, toApiError } from '../../patterns/request';
import {
  CUSTOMS_RESULT,
  customsErrorMessage,
  formatCustomsClearance,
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
            <AlertBanner variant="warning" title={t.customs.multipleTitle}>
              <ul className="erp-po-customs-candidates">
                {multiple.map((line) => (
                  <li key={line.purchaseOrderLineId}>
                    {t.customs.multipleLine(
                      line.lineNo,
                      line.candidates
                        .map(
                          (candidate) =>
                            formatCustomsClearance(
                              candidate.customsClearanceNo,
                              candidate.customsClearanceSeq,
                            ) ?? t.values.missing,
                        )
                        .join(', '),
                    )}
                  </li>
                ))}
              </ul>
            </AlertBanner>
          )}
        </div>
      )}
    </>
  );
};
