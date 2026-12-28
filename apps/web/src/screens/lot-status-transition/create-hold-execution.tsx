import {
  AlertBanner,
  Button,
  Dialog,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { Select } from '../../patterns/select';
import {
  isKnownReason,
  LOT_HOLD_REASON_GROUP,
  useLotHoldReasonOptions,
  type ReasonOptions,
} from './code-options';
import { isTransitionStale, transitionStaleMessage } from './transition-error';
import { usePlaceNames } from './place-names';

type LotHold = components['schemas']['LotHold'];
type LotHoldCreate = components['schemas']['LotHoldCreate'];
type TransitionImpact = NonNullable<components['schemas']['LotStatusTransition']['impact']>;
const t = messages.lotStatusTransition.create;
const tReason = messages.lotStatusTransition.reason;
const ROOT_KEY = ['lot-status-transition'] as const;
const HISTORY_KEY = ['lot-status-history'] as const;
const CONDITION_TARGET = 'INSPECTION_PENDING';
const DEFAULT_CONDITION = messages.materialDefect.hold.releaseConditionDefault;

interface Draft {
  mode: 'FULL' | 'PARTIAL';
  holdQty: string;
  reasonCode: string;
  releaseCondition: string;
  remarks: string;
}

interface Validation {
  body: LotHoldCreate | null;
  quantityError?: string;
  reasonError?: string;
  conditionError?: string;
}

const validate = (
  draft: Draft,
  props: CreateHoldExecutionProps,
  reasons: ReasonOptions,
): Validation => {
  const text = draft.holdQty.trim();
  const quantity = Number(text);
  const quantityError =
    draft.mode === 'FULL'
      ? undefined
      : text === '' || !Number.isFinite(quantity) || quantity <= 0
        ? t.quantityPositive
        : props.maxHoldQty === undefined ||
            !Number.isFinite(props.maxHoldQty) ||
            props.uomId === undefined
          ? t.quantityUnknown
          : quantity > props.maxHoldQty
            ? t.quantityMax(String(props.maxHoldQty))
            : undefined;
  const reasonCode = draft.reasonCode.trim();
  const reasonError =
    reasons.unavailableReason ??
    (reasonCode === ''
      ? tReason.required
      : isKnownReason(reasons.options, reasonCode)
        ? undefined
        : tReason.unknown);
  const needsCondition = props.targetLotStatusCode === CONDITION_TARGET;
  const releaseCondition = draft.releaseCondition.trim();
  const conditionError =
    needsCondition && releaseCondition === '' ? t.releaseConditionRequired : undefined;
  const remarks = draft.remarks.trim();
  return {
    quantityError,
    reasonError,
    conditionError,
    body:
      quantityError === undefined && reasonError === undefined && conditionError === undefined
        ? {
            lots: [{ lotId: props.lotId, versionNo: props.versionNo }],
            ...(draft.mode === 'PARTIAL' ? { holdQty: quantity, uomId: props.uomId } : {}),
            reasonCode,
            targetLotStatusCode: props.targetLotStatusCode,
            ...(needsCondition ? { releaseCondition } : {}),
            ...(remarks === '' ? {} : { remarks }),
          }
        : null,
  };
};

export interface CreateHoldExecutionProps {
  lotId: number;
  lotNo: string;
  versionNo: number;
  maxHoldQty: number | undefined;
  uomId: number | undefined;
  warehouseId: number | undefined;
  locationId: number | undefined;
  targetLotStatusCode: string;
  impact: TransitionImpact | null | undefined;
  statusLabel: (code: string) => string;
  onCreated: () => void;
  onCancel: () => void;
  onConfirmationChange: (pinned: boolean) => void;
  onStale: () => void;
}

export const CreateHoldExecution = (props: CreateHoldExecutionProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({
    mode: 'FULL',
    holdQty: '',
    reasonCode: '',
    releaseCondition: DEFAULT_CONDITION,
    remarks: '',
  });
  const [confirmation, setConfirmation] = useState<LotHoldCreate | null>(null);
  const reasons = useLotHoldReasonOptions(LOT_HOLD_REASON_GROUP);
  const reasonId = useId();
  const reasonNoteId = `${reasonId}-note`;
  const validation = validate(draft, props, reasons);
  const write = useMasterWrite<LotHoldCreate, LotHold[]>({
    request: (body, headers) =>
      client.POST('/quality/lot-holds', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [ROOT_KEY, HISTORY_KEY],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      setConfirmation(null);
      props.onConfirmationChange(false);
      toast.show({ variant: 'success', description: t.success });
      props.onCreated();
    },
  });
  const stale = isTransitionStale(write.error);
  const closeDialog = (): void => {
    setConfirmation(null);
    props.onConfirmationChange(false);
    write.reset();
  };
  const reload = (): void => {
    closeDialog();
    props.onStale();
    void queryClient.invalidateQueries({ queryKey: ROOT_KEY });
  };
  const reasonNote =
    reasons.unavailableReason ?? (draft.reasonCode === '' ? undefined : validation.reasonError);
  const place = usePlaceNames(props.warehouseId, props.locationId);
  const location = t.impact.location(
    place.warehouse ?? t.impact.unknown,
    place.location ?? t.impact.unknown,
  );

  return (
    <section className="lot-status-transition-execution" aria-label={t.pane}>
      <RadioGroup
        name={`create-hold-mode-${String(props.lotId)}`}
        orientation="horizontal"
        value={draft.mode}
        disabled={write.isSaving}
        aria-label={t.scope}
        onChange={(value) => {
          setDraft({
            mode: value === 'PARTIAL' ? 'PARTIAL' : 'FULL',
            holdQty: '',
            reasonCode: '',
            releaseCondition: DEFAULT_CONDITION,
            remarks: '',
          });
          setConfirmation(null);
          write.reset();
        }}
      >
        <Radio value="FULL">{t.full}</Radio>
        <Radio value="PARTIAL">{t.partial}</Radio>
      </RadioGroup>
      <div className="form-grid lot-status-transition-execution-form">
        {draft.mode === 'PARTIAL' && (
          <TextField
            label={t.quantity}
            inputMode="decimal"
            required
            value={draft.holdQty}
            error={validation.quantityError}
            onChange={(event) =>
              setDraft((current) => ({ ...current, holdQty: event.target.value }))
            }
          />
        )}
        <div className="field-cell wide-select">
          <span className="field-label">
            <label htmlFor={reasonId}>{tReason.holdLabel}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonId}
            options={reasons.options}
            value={draft.reasonCode === '' ? null : draft.reasonCode}
            placeholder={tReason.placeholder}
            disabled={write.isSaving || reasons.unavailableReason !== undefined}
            invalid={validation.reasonError !== undefined && draft.reasonCode !== ''}
            aria-required
            aria-describedby={reasonNote === undefined ? undefined : reasonNoteId}
            onChange={(value) => setDraft((current) => ({ ...current, reasonCode: value ?? '' }))}
          />
          {reasonNote === undefined ? null : (
            <p className="field-note" id={reasonNoteId}>
              {reasonNote}
            </p>
          )}
        </div>
        {props.targetLotStatusCode === CONDITION_TARGET && (
          <TextField
            label={t.releaseCondition}
            required
            value={draft.releaseCondition}
            error={validation.conditionError}
            disabled={write.isSaving}
            onChange={(event) =>
              setDraft((current) => ({ ...current, releaseCondition: event.target.value }))
            }
          />
        )}
        <TextArea
          label={t.remarks}
          fullWidth
          rows={3}
          value={draft.remarks}
          onChange={(event) => setDraft((current) => ({ ...current, remarks: event.target.value }))}
        />
      </div>
      <div className="form-actions lot-status-transition-execution-actions">
        <Button variant="outlined" disabled={write.isSaving} onClick={props.onCancel}>
          {t.cancel}
        </Button>
        <Button
          disabled={write.isSaving || validation.body === null}
          onClick={() => {
            if (validation.body !== null) {
              setConfirmation(validation.body);
              props.onConfirmationChange(true);
            }
          }}
        >
          {t.confirm}
        </Button>
      </div>
      {confirmation !== null && (
        <Dialog
          className="dialog-icon-lock"
          open
          closeOnBackdropClick={false}
          showCloseButton={false}
          title={t.dialogTitle(props.lotNo)}
          onClose={() => {
            if (!write.isSaving) closeDialog();
          }}
          footer={
            <>
              <Button variant="outlined" disabled={write.isSaving} onClick={closeDialog}>
                {t.cancel}
              </Button>
              <Button
                loading={write.isSaving}
                disabled={stale}
                onClick={() => {
                  if (!write.isSaving && !stale) write.write(confirmation);
                }}
              >
                {t.register}
              </Button>
            </>
          }
        >
          {stale ? (
            <AlertBanner variant="error" action={<Button onClick={reload}>{t.reload}</Button>}>
              {transitionStaleMessage(write.error, props.statusLabel)}
            </AlertBanner>
          ) : (
            <SaveErrorBanner error={write.error} />
          )}
          <AlertBanner variant="warning" title={t.impact.title}>
            <p>{t.impact.description}</p>
            <p>
              {t.impact.targetQuantity(
                confirmation.holdQty === undefined
                  ? t.impact.fullQuantity
                  : String(confirmation.holdQty),
              )}
            </p>
            <p>{t.impact.targetLocation(location)}</p>
            {(props.impact?.openPickingCount ?? 0) > 0 && (
              <p>{t.impact.openPicking(String(props.impact?.openPickingCount))}</p>
            )}
            {(props.impact?.shippedQty ?? 0) > 0 && (
              <p>{t.impact.shipped(String(props.impact?.shippedQty))}</p>
            )}
            <p>{t.impact.recovery}</p>
          </AlertBanner>
        </Dialog>
      )}
    </section>
  );
};
