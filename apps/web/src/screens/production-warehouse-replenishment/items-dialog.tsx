import { AlertBanner, Button, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { ItemSpec } from '../../patterns/item-spec';
import { useUomOptions } from '../../patterns/material-lot-batch';
import { SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import type { ReplenishmentItem, ReplenishmentSettings } from './api-types';
import { useDeleteItem, useSaveItem } from './mutations';
import { sourceOptions, type WarehouseOption } from './queries';
import { hasErrorCode, parseQty, warehouseText } from './types';

const t = messages.productionWarehouseReplenishment;
const ti = t.itemDialog;

export const MATERIAL_ITEM_TYPES = ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'] as const;

export const pointRangeOk = (point: string, target: string): boolean => {
  const p = parseQty(point);
  const q = parseQty(target);
  if (p === null || q === null) return true;
  return p > 0 && p < q;
};

const saveErrorText = (error: ApiError): string | null => {
  if (hasErrorCode(error, 'DUPLICATE')) return t.errors.duplicateItem;
  if (hasErrorCode(error, 'RANGE')) return t.errors.range;
  if (hasErrorCode(error, 'VERSION_CONFLICT') || error.kind === 'conflict') {
    return t.errors.versionConflict;
  }
  if (hasErrorCode(error, 'INVALID')) return t.errors.invalid;
  return null;
};

export interface ItemDialogProps {
  item: ReplenishmentItem | null;
  settings: ReplenishmentSettings;
  warehouses: readonly WarehouseOption[];
  defaultWarehouseId?: number;
  onClose: () => void;
}

export const ItemDialog = ({
  item,
  settings,
  warehouses,
  defaultWarehouseId,
  onClose,
}: ItemDialogProps) => {
  const toast = useToast();
  const rangeId = useId();
  const pointId = useId();
  const warehouseId = useId();
  const itemFieldId = useId();
  const sourceId = useId();
  const [warehouse, setWarehouse] = useState(
    String(
      item?.productionWarehouseId ??
        defaultWarehouseId ??
        settings.warehouses[0]?.warehouseId ??
        '',
    ),
  );
  const [itemId, setItemId] = useState(item === null ? '' : String(item.itemId));
  const [point, setPoint] = useState(item === null ? '' : String(item.reorderPointQty));
  const [target, setTarget] = useState(item === null ? '' : String(item.targetQty));
  const [source, setSource] = useState(item === null ? '' : String(item.sourceWarehouseId));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickedUomId, setPickedUomId] = useState<number | null>(null);
  const uoms = useUomOptions();
  const uomCode =
    item !== null
      ? item.uomCode
      : (uoms.data?.find((row) => row.uomId === pickedUomId)?.uomCode ?? '');
  const unitTail = uomCode === '' ? undefined : <span>{uomCode}</span>;

  const save = useSaveItem(() => {
    toast.show({ variant: 'success', description: t.toast.itemSaved });
    onClose();
  });
  const remove = useDeleteItem((deleted) => {
    toast.show({
      variant: 'success',
      description:
        deleted.inProgressRequestCount > 0
          ? t.toast.itemDeletedInProgress(deleted.inProgressRequestCount)
          : t.toast.itemDeleted,
    });
    onClose();
  });

  const rangeOk = pointRangeOk(point, target);
  const complete =
    warehouse !== '' &&
    itemId !== '' &&
    source !== '' &&
    point.trim() !== '' &&
    target.trim() !== '';
  const blocked = !rangeOk || !complete;
  const touch = (): void => save.reset();

  const submit = (): void => {
    const reorderPointQty = parseQty(point) ?? 0;
    const targetQty = parseQty(target) ?? 0;
    if (item === null) {
      save.write({
        mode: 'create',
        body: {
          productionWarehouseId: Number(warehouse),
          itemId: Number(itemId),
          reorderPointQty,
          targetQty,
          sourceWarehouseId: Number(source),
        },
      });
    } else {
      save.write({
        mode: 'update',
        id: item.replenishmentItemId,
        body: {
          reorderPointQty,
          targetQty,
          sourceWarehouseId: Number(source),
          versionNo: item.versionNo,
        },
      });
    }
  };

  const errorBanner = (() => {
    const error = save.error ?? remove.error;
    if (error === null) return null;
    const text = saveErrorText(error);
    return text === null ? (
      <SaveErrorBanner error={error} />
    ) : (
      <AlertBanner variant="error">{text}</AlertBanner>
    );
  })();

  const itemText = item === null ? '' : `${item.itemCode} ${item.itemName}`;

  return (
    <>
      <Dialog
        open={!confirmDelete}
        onClose={onClose}
        title={item === null ? ti.addTitle : ti.editTitle}
        className={item === null ? 'dialog-icon-add' : 'dialog-icon-edit'}
        size="md"
        footer={
          <>
            {item !== null && (
              <Button
                variant="outlined"
                className="form-actions-secondary"
                leadingIcon={<Icon name="delete" size={18} aria-hidden />}
                onClick={() => {
                  remove.reset();
                  setConfirmDelete(true);
                }}
              >
                {ti.delete}
              </Button>
            )}
            <Button variant="outlined" onClick={onClose}>
              {ti.cancel}
            </Button>
            <Button
              disabled={blocked}
              aria-describedby={blocked ? rangeId : undefined}
              loading={save.isSaving}
              onClick={submit}
            >
              {ti.save}
            </Button>
          </>
        }
      >
        <div className="replenishment-form replenishment-item-form">
          {errorBanner}
          {item === null ? (
            <>
              <div className="field-cell">
                <label className="field-label" htmlFor={warehouseId}>
                  {ti.productionWarehouse}
                  <span className="required-mark" aria-hidden="true">
                    {' *'}
                  </span>
                </label>
                <Select
                  id={warehouseId}
                  aria-required="true"
                  placeholder={ti.productionWarehousePlaceholder}
                  value={warehouse}
                  options={settings.warehouses.map((row) => ({
                    value: String(row.warehouseId),
                    label: warehouseText(row.warehouseCode, row.warehouseName),
                  }))}
                  onChange={(value) => {
                    touch();
                    setWarehouse(value);
                    if (value === source) setSource('');
                  }}
                />
              </div>
              <div className="field-cell">
                <label className="field-label" htmlFor={itemFieldId}>
                  {ti.item}
                  <span className="required-mark" aria-hidden="true">
                    {' *'}
                  </span>
                </label>
                <ItemSelect
                  id={itemFieldId}
                  aria-required="true"
                  placeholder={t.request.itemPlaceholder}
                  itemTypeCodes={MATERIAL_ITEM_TYPES}
                  value={itemId === '' ? null : itemId}
                  onChange={(value) => {
                    touch();
                    setItemId(value);
                    setPickedUomId(null);
                  }}
                  onItemChange={(picked) => setPickedUomId(picked.baseUomId)}
                />
              </div>
            </>
          ) : (
            <dl className="replenishment-head replenishment-item-summary">
              <dt>{ti.productionWarehouse}</dt>
              <dd>{warehouseText(item.productionWarehouseCode, item.productionWarehouseName)}</dd>
              <dt>{ti.itemCode}</dt>
              <dd>{item.itemCode}</dd>
              <dt>{ti.itemName}</dt>
              <dd>{`${item.itemName} (${item.uomCode})`}</dd>
              <dt>{messages.common.itemSpec}</dt>
              <dd>
                <ItemSpec of={{ itemId: item.itemId }} />
              </dd>
            </dl>
          )}
          <div className="replenishment-item-form-pair">
            <div className="field-cell">
              <InfoLabel htmlFor={pointId} label={ti.point} info={ti.help} required />
              <TextField
                id={pointId}
                placeholder={ti.pointPlaceholder}
                aria-required="true"
                inputMode="decimal"
                trailingIcon={unitTail}
                value={point}
                error={rangeOk ? undefined : t.errors.range}
                onChange={(event) => {
                  touch();
                  setPoint(event.target.value);
                }}
              />
            </div>
            <TextField
              label={ti.target}
              placeholder={ti.targetPlaceholder}
              required
              inputMode="decimal"
              trailingIcon={unitTail}
              value={target}
              onChange={(event) => {
                touch();
                setTarget(event.target.value);
              }}
            />
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={sourceId}>
              {ti.source}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </label>
            <Select
              id={sourceId}
              aria-required="true"
              placeholder={t.request.sourcePlaceholder}
              value={source === '' ? null : source}
              options={sourceOptions(warehouses, warehouse)}
              onChange={(value) => {
                touch();
                setSource(value);
              }}
            />
          </div>
          {blocked && (
            <p id={rangeId} className="visually-hidden">
              {rangeOk ? ti.required : t.errors.range}
            </p>
          )}
        </div>
      </Dialog>
      <Dialog
        className="dialog-icon-delete"
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={ti.deleteTitle}
        size="sm"
        footer={
          <>
            <Button variant="outlined" onClick={() => setConfirmDelete(false)}>
              {ti.cancel}
            </Button>
            <Button
              loading={remove.isSaving}
              onClick={() => item !== null && remove.write(item.replenishmentItemId)}
            >
              {ti.deleteConfirm}
            </Button>
          </>
        }
      >
        <p className="dialog-text">{ti.deleteBody(itemText, (item?.inProgressQty ?? 0) > 0)}</p>
        {remove.error !== null && <SaveErrorBanner error={remove.error} />}
      </Dialog>
    </>
  );
};
