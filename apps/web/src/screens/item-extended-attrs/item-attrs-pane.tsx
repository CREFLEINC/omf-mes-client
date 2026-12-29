import { Button, Icon, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { Select } from '../../patterns/select';
import { fifoPolicyOptions } from './code-catalog';
import { FieldLabel } from './field-label';
import { isMaterialItemType, isReceivedAsLotItemType } from './item-attrs-mappers';
import type { ItemAttrsFormValues, SelectOption } from './types';

const t = messages.itemExtendedAttrs;

export interface ItemAttrsPaneProps {
  values: ItemAttrsFormValues;
  itemTypeCode: string;
  uomOptions: SelectOption[];
  packageUomOptions?: SelectOption[];
  onChange: (patch: Partial<ItemAttrsFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  cartLoadUom?: string | undefined;
  onSave: () => void;
  onCancel: () => void;
  iqcPlanReady?: boolean;
  onOpenIqcPlan?: () => void;
  productionWarehouse?: {
    value: string;
    options: SelectOption[];
    onChange: (value: string) => void;
  };
}

export const ItemAttrsPane = ({
  values,
  itemTypeCode,
  uomOptions,
  packageUomOptions = uomOptions,
  onChange,
  fieldErrors,
  banner,
  isDirty,
  isSaving,
  cartLoadUom,
  onSave,
  onCancel,
  iqcPlanReady,
  onOpenIqcPlan,
  productionWarehouse,
}: ItemAttrsPaneProps) => {
  const lotStorageUomId = useId();
  const productionLotSizeId = useId();
  const packageUomId = useId();
  const packageCountId = useId();
  const boxNumberedId = useId();
  const shelfLifeManagedId = useId();
  const fifoId = useId();
  const inspectionId = useId();
  const negativeStockId = useId();
  const productionWarehouseId = useId();
  const cartLoadQtyId = useId();
  const lotSizeLabel = lotSizeLabelOf(itemTypeCode);
  const lotStorageUomOptions: SelectOption[] = [
    { value: '', label: t.attrs.values.unspecified },
    ...uomOptions,
  ];
  const isMaterialItem = isMaterialItemType(itemTypeCode);
  const packageRows: SettingRow[] = isMaterialItem
    ? [
        {
          id: packageUomId,
          label: t.attrs.fields.defaultPackageUom,
          error: fieldErrors.defaultPackageUomId,
          control: (
            <Select
              size="sm"
              id={packageUomId}
              options={[{ value: '', label: t.attrs.values.unspecified }, ...packageUomOptions]}
              value={values.defaultPackageUomId}
              onChange={(value) => onChange({ defaultPackageUomId: value })}
              invalid={fieldErrors.defaultPackageUomId !== undefined}
            />
          ),
        },
        {
          id: packageCountId,
          label: t.attrs.fields.defaultPackageCount,
          info: t.attrs.defaultPackageCountNote,
          control: (
            <>
              <TextField
                size="sm"
                id={packageCountId}
                type="number"
                step={1}
                min={1}
                value={values.defaultPackageCount}
                onChange={(event) => onChange({ defaultPackageCount: event.target.value })}
                error={fieldErrors.defaultPackageCount}
              />
              <span className="item-attrs-unit">{t.attrs.units.packages}</span>
            </>
          ),
        },
      ]
    : [];
  const boxNumberedRows: SettingRow[] = isReceivedAsLotItemType(itemTypeCode)
    ? [
        {
          id: boxNumberedId,
          label: t.attrs.fields.boxNumbered,
          info: t.attrs.boxNumberedNote,
          control: (
            <Switch
              id={boxNumberedId}
              checked={values.boxNumbered}
              onChange={(event) => onChange({ boxNumbered: event.target.checked })}
            />
          ),
        },
      ]
    : [];

  const groups: SettingGroup[] = [
    {
      label: t.attrs.groups.lot,
      rows: [
        {
          id: lotStorageUomId,
          label: t.attrs.fields.defaultLotStorageUom,
          error: fieldErrors.defaultLotStorageUomId,
          control: (
            <Select
              size="sm"
              id={lotStorageUomId}
              options={lotStorageUomOptions}
              value={values.defaultLotStorageUomId}
              onChange={(value) => onChange({ defaultLotStorageUomId: value })}
              invalid={fieldErrors.defaultLotStorageUomId !== undefined}
            />
          ),
        },
        ...(lotSizeLabel === null
          ? []
          : [
              {
                id: productionLotSizeId,
                label: lotSizeLabel,
                control: (
                  <TextField
                    size="sm"
                    id={productionLotSizeId}
                    type="number"
                    step="any"
                    value={values.defaultProductionLotSize}
                    onChange={(event) => onChange({ defaultProductionLotSize: event.target.value })}
                    error={fieldErrors.defaultProductionLotSize}
                  />
                ),
              },
            ]),
        ...packageRows,
        ...boxNumberedRows,
      ],
    },
    {
      label: t.attrs.groups.shelfLife,
      rows: [
        {
          id: shelfLifeManagedId,
          label: t.attrs.fields.shelfLifeManaged,
          required: values.shelfLifeManaged,
          control: (
            <>
              <Switch
                id={shelfLifeManagedId}
                checked={values.shelfLifeManaged}
                onChange={(event) => onChange({ shelfLifeManaged: event.target.checked })}
              />
              {values.shelfLifeManaged && (
                <span className="item-attrs-inline">
                  <TextField
                    size="sm"
                    aria-label={t.attrs.fields.shelfLifeDays}
                    type="number"
                    step={1}
                    min={0}
                    value={values.shelfLifeDays}
                    onChange={(event) => onChange({ shelfLifeDays: event.target.value })}
                    error={fieldErrors.shelfLifeDays}
                    aria-required
                  />
                  <span className="item-attrs-unit">{t.attrs.units.days}</span>
                </span>
              )}
            </>
          ),
        },
        {
          id: fifoId,
          label: t.attrs.fields.fifoPolicy,
          required: true,
          error: fieldErrors.fifoPolicyCode,
          control: (
            <Select
              size="sm"
              id={fifoId}
              options={fifoPolicyOptions(values.fifoPolicyCode)}
              value={values.fifoPolicyCode === '' ? null : values.fifoPolicyCode}
              onChange={(value) => onChange({ fifoPolicyCode: value })}
              invalid={fieldErrors.fifoPolicyCode !== undefined}
              aria-required
            />
          ),
        },
      ],
    },
    {
      label: t.attrs.groups.inventory,
      rows: [
        {
          id: inspectionId,
          label: t.attrs.fields.inspectionRequired,
          info: t.attrs.inspectionRequiredSyncNote,
          control: (
            <Switch
              id={inspectionId}
              checked={values.inspectionRequired}
              onChange={(event) => onChange({ inspectionRequired: event.target.checked })}
            />
          ),
          note:
            values.inspectionRequired && iqcPlanReady === false
              ? t.attrs.iqcPlanMissing
              : undefined,
          action:
            onOpenIqcPlan !== undefined && values.inspectionRequired && iqcPlanReady === false ? (
              <Button
                className="item-attrs-action"
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="add" size={18} />}
                disabled={isDirty}
                title={isDirty ? t.attrs.openIqcPlanSaveFirst : undefined}
                onClick={onOpenIqcPlan}
              >
                {t.attrs.openIqcPlan}
              </Button>
            ) : undefined,
        },
        {
          id: negativeStockId,
          label: t.attrs.fields.negativeStockAllowed,
          control: (
            <Switch
              id={negativeStockId}
              checked={values.negativeStockAllowed}
              onChange={(event) => onChange({ negativeStockAllowed: event.target.checked })}
            />
          ),
        },
        ...(productionWarehouse === undefined
          ? []
          : [
              {
                id: productionWarehouseId,
                label: t.productionWarehouse.label,
                info: t.productionWarehouse.appliesToNew,
                control: (
                  <Select
                    size="sm"
                    id={productionWarehouseId}
                    options={[
                      { value: '', label: t.productionWarehouse.unassigned },
                      ...productionWarehouse.options,
                    ]}
                    value={productionWarehouse.value}
                    onChange={productionWarehouse.onChange}
                  />
                ),
              },
            ]),
        ...(cartLoadUom === undefined || !isMaterialItem
          ? []
          : [
              {
                id: cartLoadQtyId,
                label: t.attrs.fields.cartLoadQty,
                info: t.attrs.cartLoadQtyNote,
                control: (
                  <>
                    <TextField
                      size="sm"
                      id={cartLoadQtyId}
                      type="number"
                      step="any"
                      min={0}
                      value={values.cartLoadQty}
                      onChange={(event) => onChange({ cartLoadQty: event.target.value })}
                      error={fieldErrors.cartLoadQty}
                    />
                    <span className="item-attrs-unit">{cartLoadUom}</span>
                  </>
                ),
              },
            ]),
      ],
    },
  ];

  return (
    <section className="item-attrs-pane detail-foot-fill" aria-label={t.panes.itemAttrs}>
      {banner}

      <table className="item-attrs-table">
        <thead>
          <tr>
            <th scope="col">{t.attrs.columns.group}</th>
            <th scope="col">{t.attrs.columns.field}</th>
            <th scope="col">{t.attrs.columns.value}</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.label} aria-label={group.label}>
            {group.rows.map((row, index) => (
              <tr key={row.id}>
                {index === 0 && (
                  <th scope="rowgroup" rowSpan={group.rows.length} className="item-attrs-group">
                    {group.label}
                  </th>
                )}
                <th scope="row" className="item-attrs-field">
                  <FieldLabel
                    htmlFor={row.id}
                    label={row.label}
                    required={row.required ?? false}
                    info={row.info}
                  />
                </th>
                <td>
                  <div
                    className={
                      row.note === undefined ? 'item-attrs-inline' : 'item-attrs-inline is-wrap'
                    }
                  >
                    {row.control}
                    {row.action}
                    {row.note !== undefined && (
                      <p
                        className="iqc-inspection-action-note item-attrs-note"
                        data-tone="info"
                        role="status"
                      >
                        <Icon name="info" size={16} aria-hidden />
                        <span>{row.note}</span>
                      </p>
                    )}
                  </div>
                  {row.error !== undefined && <span className="field-error">{row.error}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <div className="form-actions detail-foot-actions">
        <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
          {messages.common.cancel}
        </Button>
        <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
          {messages.common.save}
        </Button>
      </div>
    </section>
  );
};

export const lotSizeLabelOf = (itemTypeCode: string): string | null => {
  if (itemTypeCode === 'SEMI_FINISHED' || itemTypeCode === 'FINISHED') {
    return t.attrs.fields.defaultProductionLotSize;
  }
  if (itemTypeCode === 'RAW_MATERIAL' || itemTypeCode === 'SUBSIDIARY_MATERIAL') {
    return t.attrs.fields.defaultMaterialLotSize;
  }
  return null;
};

interface SettingRow {
  id: string;
  label: string;
  required?: boolean;
  info?: string;
  error?: string | undefined;
  control: ReactNode;
  action?: ReactNode;
  note?: string | undefined;
}

interface SettingGroup {
  label: string;
  rows: SettingRow[];
}
