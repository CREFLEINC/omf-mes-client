import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite } from '../../patterns/master';
import {
  applyKeypadKey,
  PuBigQty,
  PuButton,
  PuDialog,
  PuField,
  PuKeypad,
  PuNote,
} from '../../patterns/pop-uniform';
import { serverReasonOf } from '../../patterns/server-reason';
import { CARRIED_LOT_KEY } from './carried-lot';
import { productionFlowKeys } from './flow-queries';
import { formatQty, GOOD_QTY_MAX_LENGTH, parseGoodQty, quantityInput } from './quantity-draft';
import { productionResultKeys } from './queries';

type LotResize = components['schemas']['WorkOrderLotResize'];
type LotResizeResult = components['schemas']['WorkOrderLotResizeResponse'];

const t = messages.productionResult.flow.lotResize;
const LOT_QUERY_KEYS = [productionFlowKeys.all, productionResultKeys.all, CARRIED_LOT_KEY];

export interface LotResizeDialogProps {
  workOrderId: number;
  workerNo: string;
  currentLotId: number | null;
  lotSize: number;
  filledQty: number;
  suggestedQty: number | null;
  uomLabel: string;
  decimal: boolean;
  round: number;
  openCount: number;
  openCountAt: (lotSize: number) => number;
  onResized: (lotSize: number) => void;
  onCancel: () => void;
}

export const LotResizeDialog = ({
  workOrderId,
  workerNo,
  currentLotId,
  lotSize,
  filledQty,
  suggestedQty,
  uomLabel,
  decimal,
  round,
  openCount,
  openCountAt,
  onResized,
  onCancel,
}: LotResizeDialogProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const inputId = useId();
  const [value, setValue] = useState(suggestedQty === null ? '' : String(suggestedQty));
  const resize = useMasterWrite<LotResize, LotResizeResult>({
    request: (body, headers) =>
      client.POST('/production/work-orders/{workOrderId}/lots:resize', {
        params: {
          path: { workOrderId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: LOT_QUERY_KEYS,
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: (result) => onResized(result.lotSize),
  });

  const resizeError = resize.error;
  useEffect(() => {
    if (resizeError === null) return;
    for (const queryKey of LOT_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey });
  }, [resizeError, queryClient]);

  const withUnit = (qty: number): string => `${formatQty(qty)} ${uomLabel}`.trim();
  const nextSize = parseGoodQty(value);
  const isBelowFilled = nextSize !== null && nextSize > 0 && nextSize < filledQty;
  const canSubmit =
    nextSize !== null && nextSize > 0 && nextSize !== lotSize && !isBelowFilled && !resize.isSaving;
  const change = (next: string): void => {
    setValue(next);
    resize.reset();
  };
  const submit = (): void => {
    if (!canSubmit) return;
    resize.write({
      lotSize: nextSize,
      ...(currentLotId === null ? {} : { currentLotId }),
    });
  };
  const close = (): void => {
    if (!resize.isSaving) onCancel();
  };

  return (
    <PuDialog
      title={t.title}
      onClose={close}
      keyboard={
        <PuKeypad
          targetLabel={t.next}
          decimal={decimal}
          onKey={(key) => {
            const next = applyKeypadKey(value, key, { decimal });
            if (!resize.isSaving && next.length <= GOOD_QTY_MAX_LENGTH) change(next);
          }}
          onClearAll={() => {
            if (!resize.isSaving) change('');
          }}
        />
      }
      footer={
        <>
          <PuButton disabled={resize.isSaving} onClick={close}>
            {messages.common.cancel}
          </PuButton>
          <PuButton variant="primary" disabled={!canSubmit} onClick={submit}>
            {t.submit}
          </PuButton>
        </>
      }
    >
      <dl className="pu-kv">
        <dt>{t.current}</dt>
        <dd>{withUnit(lotSize)}</dd>
      </dl>
      <PuField label={t.next} required htmlFor={inputId}>
        <PuBigQty
          id={inputId}
          size="row"
          unit={uomLabel}
          value={value}
          inputMode="decimal"
          autoComplete="off"
          target
          disabled={resize.isSaving}
          onChange={(event) => change(quantityInput(event.target.value))}
        />
      </PuField>
      {isBelowFilled && <PuNote tone="bad">{t.belowFilled(withUnit(filledQty))}</PuNote>}
      {resize.error !== null && (
        <PuNote tone="bad">{serverReasonOf(resize.error) ?? t.failed}</PuNote>
      )}
      {canSubmit && (
        <p className="pu-dialog-text">
          {t.effect(round, openCount, openCountAt(nextSize), withUnit(nextSize))}
        </p>
      )}
    </PuDialog>
  );
};
