import {
  AlertBanner,
  Button,
  Dialog,
  Icon,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoFacts } from '../../patterns/info-facts';
import { requireIfMatch, SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { Select } from '../../patterns/select';
import {
  isKnownReason,
  LOT_HOLD_RELEASE_REASON_GROUP,
  releaseReasonsFor,
  useLotHoldReasonOptions,
  type ReasonOptions,
} from './code-options';
import { isTransitionStale, transitionStaleMessage } from './transition-error';
import { usePlaceNames } from './place-names';

type LotHold = components['schemas']['LotHold'];
type LotHoldRelease = components['schemas']['LotHoldRelease'];
const t = messages.lotStatusTransition.release;
const tReason = messages.lotStatusTransition.reason;
const tHolds = messages.lotStatusTransition.preparation.holds;
const ROOT_KEY = ['lot-status-transition'] as const;
const HISTORY_KEY = ['lot-status-history'] as const;

interface Draft {
  mode: 'FULL' | 'PARTIAL';
  releaseQty: string;
  releaseReasonCode: string;
  remarks: string;
}

interface Validation {
  body: LotHoldRelease | null;
  quantityError?: string;
  releaseReasonError?: string;
  remarksError?: string;
}

const validate = (
  draft: Draft,
  maximum: number | undefined,
  target: string,
  reasons: ReasonOptions,
): Validation => {
  const text = draft.releaseQty.trim();
  const quantity = Number(text);
  const quantityError =
    draft.mode === 'FULL'
      ? undefined
      : text === '' || !Number.isFinite(quantity) || quantity <= 0
        ? t.quantityPositive
        : maximum === undefined || !Number.isFinite(maximum) || maximum <= 0
          ? t.quantityUnknown
          : quantity > maximum
            ? t.quantityMax(String(maximum))
            : undefined;
  const releaseReasonCode = draft.releaseReasonCode.trim();
  const releaseReasonError =
    reasons.unavailableReason ??
    (releaseReasonCode === ''
      ? tReason.required
      : isKnownReason(reasons.options, releaseReasonCode)
        ? undefined
        : tReason.unknown);
  const remarks = draft.remarks.trim();
  const remarksError = remarks === '' ? t.remarksRequired : undefined;
  return {
    quantityError,
    releaseReasonError,
    remarksError,
    body:
      quantityError === undefined && releaseReasonError === undefined && remarksError === undefined
        ? {
            targetLotStatusCode: target,
            ...(draft.mode === 'PARTIAL' ? { releaseQty: quantity } : {}),
            releaseReasonCode,
            remarks,
          }
        : null,
  };
};

export interface ReleaseHoldExecutionProps {
  etagPath: string;
  lotHoldId: number;
  lotNo: string;
  currentLotStatusCode: string;
  holdReasonLabel: string;
  holdQtyText: string;
  maxReleaseQty: number | undefined;
  warehouseId: number | undefined;
  locationId: number | undefined;
  targetLotStatusCode: string;
  statusLabel: (code: string) => string;
  onReleased: () => void;
  onCancel: () => void;
  onConfirmationChange: (pinned: boolean) => void;
  onStale: () => void;
}

export const ReleaseHoldExecution = (props: ReleaseHoldExecutionProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({
    mode: 'FULL',
    releaseQty: '',
    releaseReasonCode: '',
    remarks: '',
  });
  const allReasons = useLotHoldReasonOptions(LOT_HOLD_RELEASE_REASON_GROUP);
  const reasons = {
    ...allReasons,
    options: releaseReasonsFor(allReasons.options, props.targetLotStatusCode),
  };
  const reasonId = useId();
  const reasonNoteId = `${reasonId}-note`;
  const validation = validate(draft, props.maxReleaseQty, props.targetLotStatusCode, reasons);
  const quantityError = draft.releaseQty.trim() === '' ? undefined : validation.quantityError;
  const reasonError =
    reasons.unavailableReason ??
    (draft.releaseReasonCode === '' ? undefined : validation.releaseReasonError);
  const { onConfirmationChange } = props;
  useEffect(() => {
    onConfirmationChange(true);
    return () => onConfirmationChange(false);
  }, [onConfirmationChange]);
  const write = useMasterWrite<LotHoldRelease, LotHold>({
    request: (body, headers) =>
      client.POST('/quality/lot-holds/{lotHoldId}:release', {
        params: {
          path: { lotHoldId: props.lotHoldId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: props.etagPath,
    invalidateKeys: [ROOT_KEY, HISTORY_KEY],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      props.onConfirmationChange(false);
      toast.show({ variant: 'success', description: t.success });
      props.onReleased();
    },
  });
  const stale = isTransitionStale(write.error);
  const closeDialog = (): void => {
    write.reset();
    props.onConfirmationChange(false);
    props.onCancel();
  };
  const reload = (): void => {
    write.reset();
    props.onConfirmationChange(false);
    props.onStale();
    void queryClient.invalidateQueries({ queryKey: ROOT_KEY });
  };
  const place = usePlaceNames(props.warehouseId, props.locationId);
  const location = t.impact.locationValue(
    place.warehouse ?? t.impact.unknown,
    place.location ?? t.impact.unknown,
  );

  return (
    <Dialog
      className="dialog-icon-unlock"
      open
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.dialogTitle}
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
            disabled={stale || validation.body === null}
            onClick={() => {
              if (!write.isSaving && !stale && validation.body !== null)
                write.write(validation.body);
            }}
          >
            {t.confirm}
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
      <div className="lot-release-confirm">
        <InfoFacts
          rows={[
            [{ label: t.dialogLot, value: props.lotNo, isKey: true }],
            [
              {
                label: t.dialogStatus,
                value: t.statusChange(
                  props.statusLabel(props.currentLotStatusCode),
                  props.statusLabel(props.targetLotStatusCode),
                ),
              },
              { label: tHolds.reason, value: props.holdReasonLabel },
              { label: tHolds.quantity, value: props.holdQtyText },
              { label: t.impact.location, value: location },
            ],
          ]}
        />
        <section className="lot-release-confirm" aria-label={t.pane}>
          <div className="lot-status-transition-mode">
            <span className="field-label">{t.modeLabel}</span>
            <RadioGroup
              name={`release-mode-${String(props.lotHoldId)}`}
              orientation="horizontal"
              value={draft.mode}
              disabled={write.isSaving}
              aria-label={t.scope}
              onChange={(value) => {
                setDraft({
                  mode: value === 'PARTIAL' ? 'PARTIAL' : 'FULL',
                  releaseQty: '',
                  releaseReasonCode: '',
                  remarks: '',
                });
                write.reset();
              }}
            >
              <Radio value="FULL">{t.full}</Radio>
              <Radio value="PARTIAL" disabled={props.maxReleaseQty === undefined}>
                {t.partial}
              </Radio>
            </RadioGroup>
          </div>
          <div className="lot-status-transition-execution-form">
            {draft.mode === 'PARTIAL' && (
              <TextField
                label={t.quantity}
                inputMode="decimal"
                required
                placeholder={t.quantityPlaceholder}
                value={draft.releaseQty}
                error={quantityError}
                disabled={write.isSaving}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, releaseQty: event.target.value }))
                }
              />
            )}
            <div className="field-cell wide-select">
              <span className="field-label">
                <label htmlFor={reasonId}>{tReason.releaseLabel}</label>
                <span className="required-mark lot-status-transition-required" aria-hidden="true">
                  *
                </span>
              </span>
              <Select
                id={reasonId}
                options={reasons.options}
                value={draft.releaseReasonCode === '' ? null : draft.releaseReasonCode}
                placeholder={tReason.placeholder}
                disabled={write.isSaving || reasons.unavailableReason !== undefined}
                invalid={reasonError !== undefined && draft.releaseReasonCode !== ''}
                aria-required
                aria-describedby={reasonError === undefined ? undefined : reasonNoteId}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, releaseReasonCode: value ?? '' }))
                }
              />
              {reasonError === undefined ? null : (
                <p className="field-note" id={reasonNoteId}>
                  {reasonError}
                </p>
              )}
            </div>
            <TextArea
              label={t.remarks}
              required
              fullWidth
              rows={2}
              placeholder={t.remarksPlaceholder}
              value={draft.remarks}
              disabled={write.isSaving}
              onChange={(event) =>
                setDraft((current) => ({ ...current, remarks: event.target.value }))
              }
            />
          </div>
        </section>
        <p
          className="iqc-inspection-action-note users-roles-dialog-note lot-release-confirm-caution"
          data-tone="warning"
          role="note"
          aria-label={t.impact.cautionTitle}
        >
          <Icon name="warning" size={16} aria-hidden />
          <span>
            {t.impact.reHold} {t.impact.shipped}
          </span>
        </p>
      </div>
    </Dialog>
  );
};
