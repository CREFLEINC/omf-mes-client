import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { useItemLotDefault } from '../../patterns/material-lot-batch';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { locationLabelWithRole } from '../../patterns/system-location';
import {
  EMPTY_DRAFT,
  draftFromRow,
  hasErrors,
  qtyPerPackageOf,
  requiredFilled,
  REMARKS_MAX,
  toBody,
  validateDraft,
  type Draft,
  type DraftErrors,
  type DraftField,
} from './form';
import {
  defaultLocationOf,
  useCreateRegistration,
  useDetailFetcher,
  useItem,
  useAssignedLocations,
  useLocations,
  useLookups,
  useTargetOperations,
  useUpdateRegistration,
} from './queries';
import {
  ITEM_TYPES_BY_LOT_TYPE,
  LOT_TYPES,
  isLotType,
  type LotTypeCode,
  type Registration,
  type SelectOption,
} from './types';

const t = messages.stockDirectRegistration;
const ALL_ITEM_TYPES = [...new Set(Object.values(ITEM_TYPES_BY_LOT_TYPE).flat())];

const toId = (value: string): number | null => (/^\d+$/.test(value) ? Number(value) : null);

interface FieldProps {
  label: string;
  required?: boolean;
  error?: string;
  info?: string;
  className?: string;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;
}

const Field = ({ label, required = false, error, info, className, children }: FieldProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <span className="field-label">
        <label htmlFor={id}>{label}</label>
        {required && (
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        )}
        {info !== undefined && <InfoTip text={info} />}
      </span>
      {children({
        id,
        invalid: error !== undefined,
        ...(error === undefined ? {} : { describedBy: errorId }),
      })}
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
};

const SelectField = ({
  label,
  required,
  error,
  value,
  options,
  disabled,
  info,
  onChange,
}: {
  label: string;
  required?: boolean;
  error?: string;
  info?: string;
  value: string;
  options: SelectOption[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) => (
  <Field label={label} required={required} error={error} {...(info === undefined ? {} : { info })}>
    {({ id, invalid, describedBy }) => (
      <Select
        id={id}
        value={value === '' ? null : value}
        options={options}
        placeholder={t.placeholders.select}
        invalid={invalid}
        disabled={disabled}
        aria-required={required}
        aria-describedby={describedBy}
        onChange={onChange}
      />
    )}
  </Field>
);

export type DialogMode =
  { kind: 'create'; lotTypeCode?: LotTypeCode } | { kind: 'edit'; row: Registration };

export interface RegisterDialogProps {
  mode: DialogMode;
  plantId: number | null;
  plantName: string;
  onClose: () => void;
  onDone: (data: Registration) => void;
  scopeItemTypes?: readonly string[];
}

export const RegisterDialog = ({
  mode,
  plantId,
  plantName,
  onClose,
  onDone,
  scopeItemTypes,
}: RegisterDialogProps) => {
  const editing = mode.kind === 'edit' ? mode.row : null;
  const inScope = (types: readonly string[]): readonly string[] =>
    editing !== null || scopeItemTypes === undefined
      ? types
      : types.filter((type) => scopeItemTypes.includes(type));
  const initial =
    editing !== null
      ? draftFromRow(editing)
      : mode.kind === 'create' && mode.lotTypeCode !== undefined
        ? { ...EMPTY_DRAFT, lotTypeCode: mode.lotTypeCode }
        : EMPTY_DRAFT;
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [touched, setTouched] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [itemFilled, setItemFilled] = useState<string | null>(
    editing === null ? null : initial.itemId,
  );
  const [operationFilled, setOperationFilled] = useState<string | null>(
    editing === null ? null : initial.itemId,
  );
  const [locationFilled, setLocationFilled] = useState<string | null>(
    editing === null ? null : initial.warehouseId,
  );

  const lookups = useLookups(plantId);
  const itemId = toId(draft.itemId);
  const item = useItem(itemId);
  const lotDefault = useItemLotDefault(itemId);
  const warehouseId = toId(draft.warehouseId);
  const isWip = draft.lotTypeCode === 'WIP';
  const isMaterial = draft.lotTypeCode === 'MATERIAL';
  const locations = useLocations(isWip ? null : warehouseId);
  const assigned = useAssignedLocations(itemId, !isWip);
  const operations = useTargetOperations(itemId, isWip);
  const fetchDetail = useDetailFetcher();

  const finish = (data: Registration): void => onDone(data);
  const create = useCreateRegistration(finish);
  const update = useUpdateRegistration(editing?.stockDirectRegistrationId ?? null, finish);
  const write = editing === null ? create : update;
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const isBusy = write.isSaving || preparing;

  if (
    itemId !== null &&
    itemFilled !== draft.itemId &&
    !lotDefault.isPending &&
    (isWip || !assigned.isPending)
  ) {
    const found = lotDefault.data ?? null;
    const inPlant = (assigned.data ?? []).filter((location) =>
      (lookups.data?.warehouses ?? []).some(
        (warehouse) => warehouse.warehouseId === location.warehouseId,
      ),
    );
    const place = !isWip && inPlant.length === 1 ? inPlant[0] : undefined;
    setItemFilled(draft.itemId);
    if (!isWip) setLocationFilled(place === undefined ? '' : String(place.warehouseId));
    setDraft((current) => ({
      ...current,
      ...(isWip
        ? {}
        : {
            warehouseId: place === undefined ? '' : String(place.warehouseId),
            locationId: place === undefined ? '' : String(place.locationId),
          }),
      quantity: found === null ? '' : String(found.lotQty),
      packageUomId:
        current.lotTypeCode === 'MATERIAL' && found?.package != null
          ? String(found.package.uomId)
          : '',
      packageCount:
        current.lotTypeCode === 'MATERIAL' && found?.package != null
          ? String(found.package.count)
          : '',
      manufacturedOn: plantToday(),
    }));
  }
  if (
    isWip &&
    itemId !== null &&
    operationFilled !== draft.itemId &&
    operations.data !== undefined
  ) {
    const only = operations.data.length === 1 ? operations.data[0] : undefined;
    setOperationFilled(draft.itemId);
    if (only !== undefined) {
      setDraft((current) => ({
        ...current,
        targetRoutingOperationId: String(only.routingOperationId),
      }));
    }
  }
  if (
    !isWip &&
    warehouseId !== null &&
    locationFilled !== draft.warehouseId &&
    locations.data !== undefined
  ) {
    const found = defaultLocationOf(locations.data);
    setLocationFilled(draft.warehouseId);
    setDraft((current) => ({
      ...current,
      locationId: found === undefined ? '' : String(found.locationId),
    }));
  }

  const edit = (patch: Partial<Draft>, cleared: DraftField[] = []): void => {
    write.reset();
    setTouched(true);
    setDraft((current) => ({ ...current, ...patch }));
    const keys = [...(Object.keys(patch) as DraftField[]), ...cleared];
    setErrors((current) => {
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
  };

  const requestClose = (): void => {
    if (isBusy) return;
    if (touched) setConfirmingClose(true);
    else onClose();
  };

  const submit = async (): Promise<void> => {
    if (preparingRef.current) return;
    const nextErrors = validateDraft(draft, plantId, t.errors);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;
    const body = toBody(draft, plantId);
    if (editing === null) {
      create.write(body);
      return;
    }
    setDetailError(false);
    preparingRef.current = true;
    setPreparing(true);
    try {
      await fetchDetail(editing.stockDirectRegistrationId);
    } catch {
      setDetailError(true);
      return;
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
    update.write(body);
  };

  const errorOf = (field: DraftField): string | undefined =>
    errors[field] ?? write.fieldErrors[field];

  const baseUom = lookups.data?.uoms.find((uom) => uom.uomId === item.data?.baseUomId) ?? null;
  const uomCode = baseUom?.uomCode ?? editing?.uomCode ?? '';
  const lotTypeOptions = LOT_TYPES.map((code) => ({ value: code, label: t.lotTypes[code] }));
  const warehouseOptions = (lookups.data?.warehouses ?? []).map((warehouse) => ({
    value: String(warehouse.warehouseId),
    label: `${warehouse.warehouseCode} · ${warehouse.warehouseName}`, // ui-check-ignore: C-13 창고 선택지 「코드 · 이름」 앱 공통 표기
  }));
  const locationOptions = (locations.data ?? []).map((location) => ({
    value: String(location.locationId),
    label: locationLabelWithRole(location),
  }));
  const operationOptions = (operations.data ?? []).map((operation) => ({
    value: String(operation.routingOperationId),
    label: operation.operationName,
  }));
  const packageUomOptions = (lookups.data?.uoms ?? [])
    .filter((uom) => uom.uomId !== item.data?.baseUomId)
    .map((uom) => ({
      value: String(uom.uomId),
      label: uom.uomName.trim() === '' ? uom.uomCode : uom.uomName,
    }));
  const perPackage = qtyPerPackageOf(draft);
  const noOperation =
    isWip && itemId !== null && operations.data !== undefined && operations.data.length === 0;

  return (
    <>
      <Dialog
        className="dialog-icon-add"
        open
        size="lg"
        title={editing === null ? t.dialog.createTitle : t.dialog.editTitle}
        onClose={requestClose}
        footer={
          <>
            <Button variant="outlined" disabled={isBusy} onClick={requestClose}>
              {t.actions.cancel}
            </Button>
            <Button
              loading={isBusy}
              disabled={isBusy || !requiredFilled(draft, plantId)}
              onClick={() => {
                void submit();
              }}
            >
              {t.actions.submit}
            </Button>
          </>
        }
      >
        {detailError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
        <SaveErrorBanner error={write.error} />
        <div className="form-grid stock-direct-register-form">
          <SelectField
            label={t.fields.lotType}
            required
            info={t.notes.quality}
            value={draft.lotTypeCode}
            options={lotTypeOptions}
            error={errorOf('lotTypeCode')}
            onChange={(value) => {
              if (!isLotType(value) || value === draft.lotTypeCode) return;
              const keepsItem =
                item.data !== undefined &&
                ITEM_TYPES_BY_LOT_TYPE[value].includes(item.data.itemTypeCode);
              setItemFilled(null);
              setOperationFilled(null);
              setLocationFilled(null);
              edit(
                {
                  lotTypeCode: value,
                  itemId: keepsItem ? draft.itemId : '',
                  warehouseId: '',
                  locationId: '',
                  targetRoutingOperationId: '',
                  quantity: '',
                  manufacturedOn: '',
                  packageUomId: '',
                  packageCount: '',
                },
                ['warehouseId', 'locationId', 'plantId', 'targetRoutingOperationId'],
              );
            }}
          />
          <Field label={t.fields.item} required error={errorOf('itemId')}>
            {({ id, invalid, describedBy }) => (
              <ItemSelect
                id={id}
                value={draft.itemId === '' ? null : draft.itemId}
                placeholder={t.placeholders.select}
                invalid={invalid}
                aria-required
                aria-describedby={describedBy}
                itemTypeCodes={inScope(
                  draft.lotTypeCode === ''
                    ? ALL_ITEM_TYPES
                    : ITEM_TYPES_BY_LOT_TYPE[draft.lotTypeCode],
                )}
                plantId={plantId === null ? '' : String(plantId)}
                onChange={(value) => {
                  if (value === draft.itemId) return;
                  setItemFilled(null);
                  setOperationFilled(null);
                  setLocationFilled(null);
                  edit(
                    {
                      itemId: value,
                      warehouseId: '',
                      locationId: '',
                      targetRoutingOperationId: '',
                    },
                    ['quantity', 'packageUomId', 'packageCount'],
                  );
                }}
              />
            )}
          </Field>

          {draft.lotTypeCode !== '' && !isWip && (
            <>
              <SelectField
                label={t.fields.warehouse}
                required
                value={draft.warehouseId}
                options={warehouseOptions}
                error={errorOf('warehouseId')}
                onChange={(value) => {
                  setLocationFilled(null);
                  edit({ warehouseId: value, locationId: '' });
                }}
              />
              <SelectField
                label={t.fields.location}
                required
                value={draft.locationId}
                options={locationOptions}
                disabled={warehouseId === null}
                error={errorOf('locationId')}
                onChange={(value) => edit({ locationId: value })}
              />
            </>
          )}

          {isWip && (
            <>
              <Field
                label={t.fields.plant}
                required
                error={errorOf('plantId') ?? (plantId === null ? t.errors.plant : undefined)}
              >
                {({ id, describedBy }) => (
                  <TextField
                    id={id}
                    value={plantName}
                    readOnly
                    fullWidth
                    aria-describedby={describedBy}
                  />
                )}
              </Field>
              <SelectField
                label={t.fields.targetOperation}
                required
                value={draft.targetRoutingOperationId}
                options={operationOptions}
                disabled={itemId === null}
                error={
                  errorOf('targetRoutingOperationId') ??
                  (noOperation ? t.notes.noTargetOperation : undefined)
                }
                onChange={(value) => edit({ targetRoutingOperationId: value })}
              />
            </>
          )}

          <Field label={t.fields.quantity} required error={errorOf('quantity')}>
            {({ id, invalid, describedBy }) => (
              <TextField
                id={id}
                inputMode="decimal"
                placeholder={t.placeholders.quantity}
                value={draft.quantity}
                fullWidth
                aria-required
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                trailingIcon={<span title={t.fields.uom}>{uomCode}</span>}
                onChange={(event) => edit({ quantity: event.target.value })}
              />
            )}
          </Field>
          {draft.lotTypeCode !== '' && (
            <Field label={isMaterial ? t.fields.manufacturedOn : t.fields.producedOn}>
              {({ id }) => (
                <DatePicker
                  id={id}
                  mode="single"
                  placeholder={messages.common.selectDate}
                  value={draft.manufacturedOn === '' ? null : draft.manufacturedOn}
                  onChange={(value) => edit({ manufacturedOn: value ?? '' })}
                />
              )}
            </Field>
          )}

          {isMaterial && (
            <>
              <SelectField
                label={t.fields.packageUom}
                value={draft.packageUomId}
                options={packageUomOptions}
                error={errorOf('packageUomId')}
                onChange={(value) => edit({ packageUomId: value })}
              />
              <Field label={t.fields.packageCount} error={errorOf('packageCount')}>
                {({ id, invalid, describedBy }) => (
                  <TextField
                    id={id}
                    inputMode="numeric"
                    placeholder={t.placeholders.packageCount}
                    value={draft.packageCount}
                    fullWidth
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => edit({ packageCount: event.target.value })}
                  />
                )}
              </Field>
              <Field label={t.fields.qtyPerPackage}>
                {({ id }) => (
                  <TextField
                    id={id}
                    value={perPackage === null ? '' : formatQty(perPackage)}
                    readOnly
                    fullWidth
                    trailingIcon={<span>{uomCode}</span>}
                  />
                )}
              </Field>
            </>
          )}

          <SelectField
            label={t.fields.reason}
            required
            value={draft.reasonCode}
            options={lookups.data?.reasonOptions ?? []}
            error={errorOf('reasonCode')}
            onChange={(value) => edit({ reasonCode: value })}
          />
          <Field label={t.fields.remarks} error={errorOf('remarks')} className="form-grid-full">
            {({ id, invalid, describedBy }) => (
              <TextField
                id={id}
                placeholder={t.placeholders.remarks}
                value={draft.remarks}
                maxLength={REMARKS_MAX}
                fullWidth
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => edit({ remarks: event.target.value })}
              />
            )}
          </Field>
        </div>
      </Dialog>
      {confirmingClose && (
        <Dialog
          open
          size="sm"
          title={t.dialog.discardTitle}
          showCloseButton={false}
          onClose={() => setConfirmingClose(false)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setConfirmingClose(false)}>
                {t.dialog.keepEditing}
              </Button>
              <Button onClick={onClose}>{t.dialog.discardConfirm}</Button>
            </>
          }
        >
          <p>{t.dialog.discardBody}</p>
        </Dialog>
      )}
    </>
  );
};
