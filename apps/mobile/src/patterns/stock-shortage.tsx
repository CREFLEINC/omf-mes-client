import { AlertBanner, Dialog, Icon } from '@crefle/web-ui';
import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useApiClient } from './api-context';
import { Button } from './button';
import { ConfirmDialog } from './confirm-dialog';
import { playErrorTone } from './error-tone';
import { useHeldRequest } from './idempotency';
import { tidy } from './package-qty';
import { isOutcomeUnknown, runRequest, toApiError } from './request';
import { signal } from './scan-feedback';
import { ignoreScannerEnter } from './scanner-enter';
import './confirm-dialog.css';
import './list-box.css';
import './place-dialog.css';
import './stock-shortage.css';

const t = messages.stockShortage;

type Schemas = components['schemas'];

const REASONS: readonly Schemas['StockShortageReasonCode'][] = ['NOT_FOUND', 'DEFECTIVE'];

const useRecordShortage = (refresh: () => Promise<unknown>) => {
  const { client } = useApiClient();
  const attempt = useHeldRequest();

  return useMutation({
    mutationFn: ({
      workerNo,
      request,
    }: {
      workerNo: string;
      request: Schemas['StockShortageCreate'];
    }) => {
      const { idempotencyKey, body } = attempt.take(request.reasonCode, () => request);

      return runRequest(() =>
        client.POST('/inventory/stock-shortages', {
          params: { header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo } },
          body,
        }),
      );
    },
    onSuccess: async () => {
      attempt.drop();
      await refresh();
    },
    onError: attempt.dropIfRefused,
  });
};

const useCancelShortage = () => {
  const { client } = useApiClient();
  const attempt = useHeldRequest();

  return useMutation({
    mutationFn: async ({
      workerNo,
      request,
    }: {
      workerNo: string;
      request: Schemas['StockShortageCancel'];
    }) => {
      const { idempotencyKey, body } = attempt.take('cancel', () => request);

      try {
        await runRequest(() =>
          client.POST('/inventory/stock-shortages:cancel', {
            params: { header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo } },
            body,
          }),
        );
      } catch (cause) {
        if (toApiError(cause).kind !== 'stateLocked') throw cause;
      }
    },
    onSuccess: attempt.drop,
    onError: attempt.dropIfRefused,
  });
};

const messageOf = (error: ApiError): string => {
  if (isOutcomeUnknown(error)) return t.unknown;
  const message =
    'errors' in error ? error.errors[0]?.message : 'message' in error ? error.message : undefined;

  return message === undefined || message === '' ? t.failed : message;
};

const Failure = ({ text }: { text: string }) => (
  <div className="shortage-dialog__error">
    <AlertBanner variant="error" title={text} />
  </div>
);

const Item = ({ code, name }: { code: string; name: string }) => (
  <p className="shortage-dialog__item">
    <strong>{code}</strong>
    <span>{name}</span>
  </p>
);

export const ShortageControls = ({
  item,
  shown,
  disabled,
  onToggle,
  onOpen,
}: {
  item: string;
  shown: boolean;
  disabled: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) => (
  <>
    <button
      type="button"
      className="shortage-tap"
      aria-label={t.card(item)}
      aria-pressed={shown}
      onClick={onToggle}
    />
    {shown ? (
      <Button
        className="shortage-open"
        disabled={disabled} // ui-check-ignore: C-4 전송 대기와 통신 끊김은 카드 아래 안내에 이미 보인다
        onClick={onOpen}
      >
        {t.name}
      </Button>
    ) : null}
  </>
);

export interface ShortageTarget {
  warehouseId: number;
  locationId: number;
  place: string;
  itemId: number;
  itemCode: string;
  itemName: string;
}

export const RecordShortageDialog = ({
  target: { warehouseId, locationId, place, itemId, itemCode, itemName },
  pickingOrderId,
  workerNo,
  qtyTextOf,
  onCancel,
  onRefresh,
  onRecorded,
}: {
  target: ShortageTarget;
  pickingOrderId: number;
  workerNo: string;
  qtyTextOf: (qty: number) => string;
  onCancel: () => void;
  onRefresh: () => Promise<unknown>;
  onRecorded: (qty: number) => void;
}) => {
  const { client } = useApiClient();
  const record = useRecordShortage(onRefresh);
  const available = useQuery({
    queryKey: ['stock-shortage-qty', itemId, warehouseId, locationId],
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal: aborted }) => {
      const { summary } = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { itemId, warehouseId, locationId, groupBy: 'LOCATION', size: 1 } },
          signal: aborted,
        }),
      );

      return summary.availableQty;
    },
  });
  const qty = available.isSuccess && !available.isFetching ? available.data : null;
  const failure = record.error === null ? null : toApiError(record.error);

  const cancel = () => {
    if (record.isPending) return;
    if (failure !== null && isOutcomeUnknown(failure)) void onRefresh();
    onCancel();
  };

  const submit = (reasonCode: Schemas['StockShortageReasonCode'], expectedQty: number) => {
    record.mutate(
      { workerNo, request: { locationId, itemId, reasonCode, expectedQty, pickingOrderId } },
      {
        onSuccess: ({ lots }) => {
          onRecorded(tidy(lots.reduce((sum, lot) => sum + lot.qty, 0)));
        },
        onError: (cause) => {
          playErrorTone();
          if (isOutcomeUnknown(toApiError(cause))) return;
          void onRefresh();
          void available.refetch();
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={cancel}
      onKeyDown={ignoreScannerEnter}
      title={t.title}
      size="sm"
      className="confirm-dialog"
      showCloseButton={false}
      footer={
        <Button
          variant="outlined"
          size="lg"
          className="confirm-dialog__action"
          disabled={record.isPending}
          onClick={cancel}
        >
          {t.cancel}
        </Button>
      }
    >
      <Item code={itemCode} name={itemName} />
      <p className="shortage-dialog__place">{qty === null ? place : t.at(place, qtyTextOf(qty))}</p>
      <ul className="list-box list-box--rows">
        {REASONS.map((reasonCode) => (
          <li key={reasonCode}>
            <button
              type="button"
              className="pick-place__open"
              disabled={qty === null || qty <= 0 || record.isPending}
              onClick={() => {
                if (qty !== null) submit(reasonCode, qty);
              }}
            >
              <strong>{t.reasons[reasonCode]}</strong>
              <Icon name="chevron_right" size={20} />
            </button>
          </li>
        ))}
      </ul>
      {available.isError && !available.isFetching ? (
        <Failure text={t.loadFailed} />
      ) : failure === null ? null : (
        <Failure text={messageOf(failure)} />
      )}
    </Dialog>
  );
};

export const FoundShortageDialog = ({
  lotId,
  locationId,
  itemCode,
  itemName,
  place,
  qtyText,
  workerNo,
  onClose,
  onReleased,
}: {
  lotId: number;
  locationId: number;
  itemCode: string;
  itemName: string;
  place: string;
  qtyText: string;
  workerNo: string | null;
  onClose: () => void;
  onReleased: () => void;
}) => {
  const release = useCancelShortage();

  useEffect(() => {
    signal('warn');
  }, []);

  return (
    <ConfirmDialog
      open
      title={t.found.title}
      cancelLabel={t.found.close}
      cancelDisabled={release.isPending}
      proceedLabel={t.found.proceed}
      proceedDisabled={release.isPending || workerNo === null}
      onCancel={() => {
        if (!release.isPending) onClose();
      }}
      onProceed={() => {
        if (workerNo === null) return;
        release.mutate(
          { workerNo, request: { lotId, locationId } },
          { onSuccess: onReleased, onError: playErrorTone },
        );
      }}
      onKeyDown={ignoreScannerEnter}
    >
      <Item code={itemCode} name={itemName} />
      <p className="shortage-dialog__place">{t.found.at(place, qtyText)}</p>
      <p className="shortage-dialog__ask">{t.found.ask}</p>
      {release.error === null ? null : <Failure text={messageOf(toApiError(release.error))} />}
    </ConfirmDialog>
  );
};
