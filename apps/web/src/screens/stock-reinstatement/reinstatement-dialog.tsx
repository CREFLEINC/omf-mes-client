import {
  AlertBanner,
  Button,
  Dialog,
  Icon,
  SkeletonText,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { LockedValue } from '../../patterns/locked-value';
import { locationOptionLabel } from '../../patterns/location-label';
import { isStockableLocation } from '../../patterns/location-level';
import { SaveErrorBanner } from '../../patterns/master';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type ReinstatementDraft,
} from './form';
import {
  useDecision,
  useItemType,
  useLocations,
  useLookups,
  useLotDetail,
  useLotStatus,
  useNonconformance,
  useOpenHolds,
  useReinstate,
} from './queries';
import {
  expectedWarehouseType,
  isRework,
  skipsHoldRelease,
  remainingDays,
  remainingDecisionQty,
  type SelectOption,
} from './types';

const t = messages.stockReinstatement;

const conflictMessage = (error: ApiError | null, rework: boolean): string | null => {
  if (error === null || error.kind !== 'conflict') return null;
  switch (error.code) {
    case 'ALREADY_REINSTATED':
      return t.conflict.already;
    case 'HOLD_ALREADY_RELEASED':
      return t.conflict.released;
    case 'DISPOSITION_NOT_REINSTATABLE':
      return rework ? t.conflict.reworkNotPassed : t.conflict.notEligible;
    case 'INVALID_STATE':
      return t.conflict.invalidState;
    default:
      return null;
  }
};

const ReinstatementErrorBanner = ({
  error,
  rework,
}: {
  error: ApiError | null;
  rework: boolean;
}) => {
  const message = conflictMessage(error, rework);
  return message === null ? (
    <SaveErrorBanner error={error} />
  ) : (
    <div className="banner-slot">
      <AlertBanner variant="error">{message}</AlertBanner>
    </div>
  );
};

const warehouseLabel = (code: string, name: string): string => `${code} · ${name}`;
const formatDateTime = (value: string): string =>
  formatPlantDateTime(value) ?? value.replace('T', ' ').slice(0, 16);

interface SelectFieldProps {
  label: string;
  value: string;
  options: SelectOption[];
  error?: string;
  note?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  onChange: (value: string) => void;
}

const SelectField = ({
  label,
  value,
  options,
  error,
  note,
  placeholder = t.form.selectPlaceholder,
  disabled,
  required = false,
  onChange,
}: SelectFieldProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  const noteId = `${id}-note`;
  const hasEmptyOption = options.some((option) => option.value === '');
  return (
    <div className="field-cell">
      <span className="field-label">
        <label htmlFor={id}>{label}</label>
        {required && (
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        )}
      </span>
      <Select
        id={id}
        value={value === '' && !hasEmptyOption ? null : value}
        options={options}
        placeholder={placeholder}
        invalid={error !== undefined}
        disabled={disabled}
        aria-describedby={
          [error === undefined ? null : errorId, note === undefined ? null : noteId]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={onChange}
      />
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
      {note !== undefined && (
        <span id={noteId} className="field-note">
          {note}
        </span>
      )}
    </div>
  );
};

export interface ReinstatementDialogProps {
  decisionId: number | null;
  onClose: () => void;
  onDone: () => void;
}

export const ReinstatementDialog = ({ decisionId, onClose, onDone }: ReinstatementDialogProps) => {
  const decision = useDecision(decisionId);
  const selected = decision.data ?? null;
  const skipsHold = selected !== null && skipsHoldRelease(selected);
  const rework = selected !== null && isRework(selected);
  const lotId = selected?.lotId ?? null;
  const nonconformance = useNonconformance(selected?.nonconformanceId ?? null);
  const resolvedItemId = selected?.itemId ?? nonconformance.data?.itemId ?? null;
  const lookups = useLookups();
  const inCurrentPlant = useCurrentPlantFilter();
  const lot = useLotDetail(lotId);
  const lotStatus = useLotStatus(lotId, resolvedItemId, selected?.lotNo ?? null);
  const itemType = useItemType(resolvedItemId);
  const holds = useOpenHolds(skipsHold ? null : lotId);

  const [draft, setDraft] = useState<ReinstatementDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const toast = useToast();
  const selectedWarehouse = lookups.data?.warehouses.find(
    (warehouse) => String(warehouse.warehouseId) === draft.toWarehouseId,
  );
  const locations = useLocations(selectedWarehouse?.warehouseId ?? null);
  const sourceLocations = useLocations(lotStatus.data?.warehouseId ?? null);
  const stockableLocations = (locations.data ?? []).filter(isStockableLocation);
  const stockableLocationCount =
    selectedWarehouse === undefined || locations.data === undefined
      ? null
      : stockableLocations.length;
  const locationRequired = stockableLocationCount !== null && stockableLocationCount >= 2;
  const locationsLoading = selectedWarehouse !== undefined && locations.isPending;
  const noStockableLocationError =
    stockableLocationCount === 0 ? t.form.noStockableLocation : undefined;
  const remainingQty = selected === null ? null : remainingDecisionQty(selected);
  const onHandQty = lotStatus.data?.onHandQty ?? null;
  const maxQty =
    onHandQty === null
      ? remainingQty
      : remainingQty === null
        ? onHandQty
        : Math.min(onHandQty, remainingQty);
  const onlyHold = holds.data?.length === 1 ? holds.data[0] : undefined;
  const relatedReadError =
    lookups.isError ||
    decision.isError ||
    nonconformance.isError ||
    lot.isError ||
    lotStatus.isError ||
    holds.isError ||
    itemType.isError ||
    locations.isError;

  useEffect(() => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
  }, [decisionId]);
  useEffect(() => {
    if (onlyHold !== undefined) {
      setDraft((current) =>
        current.lotHoldId === '' ? { ...current, lotHoldId: String(onlyHold.lotHoldId) } : current,
      );
    }
  }, [onlyHold]);
  const heldQty = lotStatus.data === undefined ? null : maxQty;
  useEffect(() => {
    if (heldQty !== null && draft.qty === '')
      setDraft((current) => ({ ...current, qty: String(heldQty) }));
  }, [draft.qty, heldQty]);

  const reinstate = useReinstate((result) => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    toast.show({ variant: 'success', description: t.success(result.reinstatedQty) });
    onDone();
  });

  useEffect(() => {
    const error = reinstate.error;
    if (error === null) return;
    if (error.kind === 'conflict' || (error.kind === 'http' && error.status === 409)) {
      void decision.refetch();
      void lotStatus.refetch();
      void holds.refetch();
    }
  }, [reinstate.error]);

  const requestConfirm = (): void => {
    const nextErrors = validateDraft({
      draft,
      maxQty,
      stockableLocationCount,
      releaseReasonsReady: (lookups.data?.releaseReasons.length ?? 0) > 0,
      skipsHold,
      text: t.form,
    });
    setErrors(nextErrors);
    /* 확인 창을 한 번 더 띄우지 않고 바로 저장한다(사용자 지시 2026-12-02) — 주의 줄이 바뀌는 것을 이미 말한다. */
    if (!hasErrors(nextErrors)) confirm();
  };

  const confirm = (): void => {
    if (
      selected === null ||
      lotId === null ||
      lotStatus.data === null ||
      lotStatus.data === undefined
    )
      return;
    reinstate.write(
      toCreateBody({
        draft,
        dispositionDecisionId: selected.dispositionDecisionId,
        lotId,
        versionNo: lotStatus.data.versionNo,
        uomId: lotStatus.data.uomId ?? selected.uomId,
        skipsHold,
        now: new Date(),
      }),
    );
  };

  const close = (): void => {
    if (reinstate.isSaving) return;
    reinstate.reset();
    onClose();
  };

  const uom =
    lookups.data?.uoms.find(
      (option) => option.value === String(lotStatus.data?.uomId ?? selected?.uomId),
    )?.label ?? '';
  const currentWarehouse = lookups.data?.warehouses.find(
    (warehouse) => warehouse.warehouseId === lotStatus.data?.warehouseId,
  );
  const wantedType = itemType.data === undefined ? undefined : expectedWarehouseType(itemType.data);
  const noHoldTitle = rework ? t.warning.reworkTitle : skipsHold ? t.warning.concessionTitle : null;
  const noReleasableHold = !skipsHold && holds.isSuccess && (holds.data ?? []).length === 0;
  const targetWarehouses =
    wantedType === undefined || noReleasableHold
      ? []
      : (lookups.data?.warehouses ?? [])
          .filter(
            (warehouse) =>
              warehouse.isActive &&
              !warehouse.isDefect &&
              inCurrentPlant(warehouse.plantId) &&
              (wantedType === null || warehouse.warehouseTypeCode === wantedType),
          )
          .map((warehouse) => ({
            value: String(warehouse.warehouseId),
            label: warehouseLabel(warehouse.warehouseCode, warehouse.warehouseName),
          }));
  const noTargetWarehouse =
    wantedType !== undefined &&
    lookups.data !== undefined &&
    !noReleasableHold &&
    targetWarehouses.length === 0;
  const locationOptions = stockableLocations.map((location) => ({
    value: String(location.locationId),
    label: locationOptionLabel(location),
  }));
  const sourceLocation = sourceLocations.data?.find(
    (location) => location.locationId === lotStatus.data?.locationId,
  );
  const sourceId = useId();
  const sourceText =
    currentWarehouse === undefined
      ? t.values.empty
      : [
          warehouseLabel(currentWarehouse.warehouseCode, currentWarehouse.warehouseName),
          ...(sourceLocation === undefined ? [] : [locationOptionLabel(sourceLocation)]),
        ].join(' · ');
  const holdOptions = (holds.data ?? []).map((hold) => ({
    value: String(hold.lotHoldId),
    label: `${
      lookups.data?.holdReasons.find((reason) => reason.value === hold.reasonCode)?.label ??
      hold.reasonCode
    } · ${formatDateTime(hold.heldAt)}`,
  }));
  const days = remainingDays(lot.data?.lot.expiryDate ?? null, new Date());
  const targetName =
    selectedWarehouse === undefined ? t.fields.targetWarehouse : selectedWarehouse.warehouseName;

  const stockTarget =
    wantedType === undefined || wantedType === null ? targetName : t.warning.targetType[wantedType];

  const body =
    decision.isPending && decisionId !== null ? (
      <div role="status" aria-label={t.empty.selectionLoading}>
        <SkeletonText lines={5} />
      </div>
    ) : selected === null ? (
      <AlertBanner variant="error">{t.empty.selectionLoadError}</AlertBanner>
    ) : (
      <>
        {relatedReadError && <AlertBanner variant="error">{t.empty.relatedLoadError}</AlertBanner>}
        <div className="form-grid stock-reinstatement-form">
          <LockedValue id={sourceId} label={t.fields.sourceLocation} value={sourceText} />
          <SelectField
            label={t.fields.targetWarehouse}
            placeholder={t.form.placeholders.targetWarehouse}
            required
            value={draft.toWarehouseId}
            options={targetWarehouses}
            error={
              errors.toWarehouseId ??
              reinstate.fieldErrors.toWarehouseId ??
              noStockableLocationError ??
              (noTargetWarehouse ? t.form.noTargetWarehouse : undefined)
            }
            onChange={(value) => {
              setDraft((current) => ({ ...current, toWarehouseId: value, toLocationId: '' }));
              setErrors((current) => ({
                ...current,
                toWarehouseId: undefined,
                toLocationId: undefined,
              }));
              reinstate.reset();
            }}
          />
          {locationRequired && (
            <SelectField
              label={t.fields.targetLocation}
              placeholder={t.form.placeholders.targetLocation}
              required
              value={draft.toLocationId}
              options={locationOptions}
              error={errors.toLocationId ?? reinstate.fieldErrors.toLocationId}
              onChange={(value) => setDraft((current) => ({ ...current, toLocationId: value }))}
            />
          )}
          {!skipsHold && (
            <SelectField
              label={t.fields.hold}
              required
              value={draft.lotHoldId}
              options={holdOptions}
              placeholder={t.form.placeholders.hold}
              error={errors.lotHoldId ?? reinstate.fieldErrors.lotHoldId}
              onChange={(value) => setDraft((current) => ({ ...current, lotHoldId: value }))}
            />
          )}
          <div className="field-cell">
            <TextField
              label={t.fields.qty}
              required
              type="number"
              min={1}
              max={maxQty ?? undefined}
              value={draft.qty}
              placeholder={t.form.placeholders.qty}
              error={errors.qty ?? reinstate.fieldErrors.qty}
              fullWidth
              onChange={(event) => setDraft((current) => ({ ...current, qty: event.target.value }))}
            />
          </div>
          {!skipsHold && (
            <SelectField
              label={t.fields.releaseReason}
              required
              value={draft.releaseReasonCode}
              options={lookups.data?.releaseReasons ?? []}
              placeholder={t.form.placeholders.releaseReason}
              note={lookups.isPending ? t.form.releaseReasonUnavailable : undefined}
              error={errors.releaseReasonCode ?? reinstate.fieldErrors.releaseReasonCode}
              onChange={(value) =>
                setDraft((current) => ({ ...current, releaseReasonCode: value }))
              }
            />
          )}
          <SelectField
            label={t.fields.reason}
            value={draft.reasonCode}
            options={lookups.data?.reinstatementReasons ?? []}
            placeholder={t.form.placeholders.reason}
            onChange={(value) => setDraft((current) => ({ ...current, reasonCode: value }))}
          />
          <div className="field-cell stock-reinstatement-remarks">
            <TextField
              label={t.fields.remarks}
              value={draft.remarks}
              placeholder={t.form.placeholders.remarks}
              fullWidth
              onChange={(event) =>
                setDraft((current) => ({ ...current, remarks: event.target.value }))
              }
            />
          </div>
        </div>
        {skipsHold && (
          <p className="field-note">{rework ? t.values.reworkNote : t.values.concessionNote}</p>
        )}
        {days !== null && days < 180 && (
          <AlertBanner variant="warning">{t.warning.shelfLife(days)}</AlertBanner>
        )}
        <p
          className="iqc-inspection-action-note users-roles-dialog-note stock-reinstatement-caution"
          data-tone="warning"
          role="note"
          aria-label={noHoldTitle ?? t.warning.title}
        >
          <Icon name="warning" size={16} aria-hidden />
          <span>
            <strong>{noHoldTitle ?? t.warning.title}</strong>
            <span className="stock-reinstatement-caution-line">
              {skipsHold
                ? t.warning.concessionStock(Number(draft.qty) || 0)
                : t.warning.stock(stockTarget, Number(draft.qty) || 0, uom)}
            </span>
            <span className="stock-reinstatement-caution-line">{t.warning.noUndo}</span>
          </span>
        </p>
        <ReinstatementErrorBanner error={reinstate.error} rework={rework} />
      </>
    );

  return (
    <>
      <Dialog
        className="dialog-icon-edit"
        size="lg"
        open={decisionId !== null}
        onClose={close}
        title={
          <span className="info-label">
            {t.panes.form}
            <InfoTip text={t.scopeNotice} />
          </span>
        }
        closeOnBackdropClick={false}
        footer={
          <>
            <Button variant="outlined" disabled={reinstate.isSaving} onClick={close}>
              {t.actions.close}
            </Button>
            <Button
              disabled={
                selected === null ||
                lotStatus.data === null ||
                lotStatus.data === undefined ||
                relatedReadError ||
                locationsLoading ||
                noTargetWarehouse ||
                reinstate.isSaving
              }
              onClick={requestConfirm}
            >
              {t.actions.confirm}
            </Button>
          </>
        }
      >
        {body}
      </Dialog>
    </>
  );
};
