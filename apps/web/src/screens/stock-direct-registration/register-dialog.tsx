import { AlertBanner, Button, DatePicker, Dialog, TextField } from '@crefle/web-ui';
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
  /** 칸 이름 옆 ⓘ — 마우스를 올리거나 초점을 주면 뜨는 안내. */
  info?: string;
  /** 칸 묶음에 더할 클래스(예: 줄 전체 `form-grid-full`). */
  className?: string;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;
}

/** 칸 이름(필수면 빨간 *) · 입력 · 오류 한 묶음. */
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

export type DialogMode = { kind: 'create' } | { kind: 'edit'; row: Registration };

export interface RegisterDialogProps {
  mode: DialogMode;
  /** 위 줄에서 고른 사업부의 공장 — 반제품의 공장 · 품목 · 창고를 좁힌다. */
  plantId: number | null;
  plantName: string;
  onClose: () => void;
  onDone: (data: Registration) => void;
}

/**
 * 「직접 등록」 · 「고쳐서 다시 상신」 팝업 — LOT 종류 → 품목 → 종류별 칸(자재 · 생산: 창고 · 위치 / 반제품: 공장 ·
 * 투입할 공정) → 수량 · 날짜 · (자재만) 포장 → 사유 · 비고. 품목을 바꾸면 기본값을 다시 채운다.
 */
export const RegisterDialog = ({
  mode,
  plantId,
  plantName,
  onClose,
  onDone,
}: RegisterDialogProps) => {
  const editing = mode.kind === 'edit' ? mode.row : null;
  const initial = editing === null ? EMPTY_DRAFT : draftFromRow(editing);
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [touched, setTouched] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [detailError, setDetailError] = useState(false);
  /* 기본값을 이미 채운 품목 · 창고 — 고쳐서 다시 상신은 저장된 값을 덮지 않게 처음부터 채운 것으로 둔다. */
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
  /*
   * 재상신은 잠금 토큰(ETag)을 먼저 받는다 — 그동안에도 단추를 잠가 두 번 누름이 PUT 을 두 번 내지 않게, [닫기]로 창만
   * 닫히고 상신은 나가지 않게 한다(PR #1857 리뷰). 같은 순간의 두 번째 누름은 ref 로 막는다.
   */
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const isBusy = write.isSaving || preparing;

  /*
   * 품목 기본값 — 수량(품목 LOT 기본 크기) · 자재는 포장(품목 기본 포장), 날짜는 오늘(공장 날짜).
   * 창고 · 위치(자재 · 생산)는 품목 지정 위치가 이 공장 창고에 하나뿐이면 그 위치, 없거나 둘 이상이면 비운다(명세 5장).
   */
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
  /* 투입할 공정이 하나뿐이면 그 공정으로. */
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
  /* 창고를 고르면 위치는 그 창고의 적치 대기(나눈 창고) 또는 창고 전체(나누지 않은 창고). */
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
      /* 잠금 토큰(ETag)을 상세 경로에 새로 받는다 — 다시 상신의 If-Match 가 그 값이다. */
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
              /*
               * 종류가 바뀌면 칸이 달라진다 — 기본값을 다시 채운다. 먼저 고른 품목은 새 종류가 받는 품목이면 두고,
               * 아니면 비운다(품목을 먼저 고를 수 있다 · 사용자 지시 2026-12-02).
               */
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
                /* 종류를 고르기 전에는 세 종류가 받는 품목 전부에서 고른다. */
                itemTypeCodes={
                  draft.lotTypeCode === ''
                    ? ALL_ITEM_TYPES
                    : ITEM_TYPES_BY_LOT_TYPE[draft.lotTypeCode]
                }
                plantId={plantId === null ? '' : String(plantId)}
                onChange={(value) => {
                  if (value === draft.itemId) return;
                  /* 품목을 바꾸면 기본값을 다시 채운다. */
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
              {/* 공장을 모르면(조회 공장 「전체」) 단추가 꺼진 이유를 칸 아래에 바로 보인다(PR #1857 리뷰). */}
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
          {/* 비고는 줄 전체 너비(사용자 지시 2026-12-02). */}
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
