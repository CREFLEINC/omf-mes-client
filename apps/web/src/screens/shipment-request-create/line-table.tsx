import { Button, Checkbox, IconButton, Table, TextField, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { itemSpecColumn } from '../../patterns/item-spec';
import { Select } from '../../patterns/select';
import { splitCodeName } from '../../patterns/split-code-name';
import { shortageQtyOf } from './shortage-banner';
import {
  describeAvailableQty,
  describeReference,
  toReference,
  type AvailableQtyLookup,
  type ItemNameLookup,
  type ReferenceSource,
} from './lookups';
import type { AssignmentMode, SelectOption, ShipmentRequestLineDraft } from './types';
import type { SelectItems } from '@crefle/web-ui';
import { lineFieldId, readQty, type LineFieldName } from './validation';

const t = messages.shipmentRequestCreate;

const WIDTH = {
  item: '240px',
  requestedQty: '112px',
  uom: '144px',
  availableQty: '96px',
  allocatedQty: '152px',
  inspection: '120px',
  rowActions: '64px',
} as const;

export const SHIPPABLE_ITEM_TYPES = ['FINISHED', 'SEMI_FINISHED', 'MERCHANDISE'] as const;

const STANDALONE_WIDTH = {
  item: '296px',
  warehouse: '240px',
} as const;

const ORDER_WIDTH = {
  itemCode: '120px',
  requestedQty: '60px',
  allocatedQty: '104px',
  uom: '44px',
  availableQty: '64px',
  warehouse: '148px',
  inspection: '112px',
  split: '60px',
} as const;

export interface LineTableProps {
  mode: AssignmentMode;
  rows: ShipmentRequestLineDraft[];
  errors: Record<string, string>;
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  uomOptions: SelectOption[];
  availableQty: AvailableQtyLookup;
  isLocked?: boolean;
  onPatch: (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>) => void;
  onRemove: (key: string) => void;
  onSetAllInspection?: (required: boolean) => void;
  isInspectionPlanMissing?: (itemId: string) => boolean;
  onSelectItem: (key: string, item: { itemId: number; baseUomId: number }) => void;
  warehouseOptions: SelectItems;
  hasBusinessUnit: boolean;
  onChangeWarehouse: (key: string, warehouseId: string) => void;
  onSplit: (key: string) => void;
  salesOrderNo: string | null;
}

export const LineTable = ({
  mode,
  rows,
  errors,
  itemNames,
  uomLookup,
  uomOptions,
  availableQty,
  isLocked = false,
  onPatch,
  onRemove,
  onSelectItem,
  warehouseOptions,
  hasBusinessUnit,
  onChangeWarehouse,
  onSplit,
  salesOrderNo,
  onSetAllInspection,
  isInspectionPlanMissing,
}: LineTableProps) => {
  const isFromOrder = mode === 'fromOrder';

  const errorOf = (row: ShipmentRequestLineDraft, field: LineFieldName): string | undefined =>
    errors[lineFieldId(row.key, field)];

  const requiredHeader = (label: string) => (
    <>
      {label}
      <span className="required-mark" aria-hidden="true">
        {' *'}
      </span>
    </>
  );

  const sourceRefOf = (row: ShipmentRequestLineDraft): string =>
    salesOrderNo === null || row.salesOrderLineNo === null
      ? t.values.empty
      : t.lineTable.salesOrderLineRef(salesOrderNo, row.salesOrderLineNo);

  const uomNameOf = (row: ShipmentRequestLineDraft): string =>
    row.uomId === '' ? '' : describeReference(toReference(uomLookup, Number(row.uomId)));

  const isShort = (row: ShipmentRequestLineDraft): boolean =>
    shortageQtyOf(row, availableQty) !== null;

  const itemPartsOf = (row: ShipmentRequestLineDraft): { code: string; name: string } => {
    const state = itemNames.of(row.itemId === '' ? null : Number(row.itemId));

    if (state.kind !== 'named') return { code: t.values.empty, name: describeReference(state) };

    return splitCodeName(state.label, '');
  };

  const inspectionCell = (row: ShipmentRequestLineDraft, rowIndex: number) => (
    <span className="sr-inspection-cell">
      <Checkbox
        aria-label={t.lineTable.inspectionLabel(rowIndex + 1)}
        checked={row.shippingInspectionRequired}
        disabled={isLocked}
        onChange={(event) => {
          onPatch(row.key, { shippingInspectionRequired: event.target.checked });
        }}
      />
      {row.shippingInspectionRequired && isInspectionPlanMissing?.(row.itemId) === true && (
        <span className="sr-inspection-missing">{t.lineTable.inspectionPlanMissing}</span>
      )}
    </span>
  );

  const allInspection = rows.length > 0 && rows.every((row) => row.shippingInspectionRequired);
  const someInspection = rows.some((row) => row.shippingInspectionRequired);

  const orderColumns: Column<ShipmentRequestLineDraft>[] = [
    {
      key: 'itemCode',
      header: t.lineTable.itemCode,
      width: ORDER_WIDTH.itemCode,
      render: (row) =>
        row.splitOf !== null ? null : (
          <CutHint className="cut-hint-text sr-item-code" text={itemPartsOf(row).code}>
            {itemPartsOf(row).code}
          </CutHint>
        ),
    },
    {
      key: 'itemName',
      header: t.lineTable.itemName,
      render: (row) => {
        const text =
          row.splitOf !== null
            ? t.lineTable.splitRowLabel(sourceRefOf(row))
            : itemPartsOf(row).name;

        return (
          <CutHint
            className={row.splitOf === null ? 'cut-hint-text' : 'cut-hint-text sr-split-row'}
            text={text}
          >
            {text}
          </CutHint>
        );
      },
    },
    itemSpecColumn((row) =>
      row.splitOf !== null ? null : { itemId: row.itemId === '' ? null : Number(row.itemId) },
    ),
    {
      key: 'shippingInspectionRequired',
      header: (
        <span className="sr-inspection-head">
          <Checkbox
            aria-label={t.lineTable.inspectionAll}
            checked={allInspection}
            indeterminate={someInspection && !allInspection}
            disabled={isLocked || rows.length === 0}
            onChange={(event) => {
              onSetAllInspection?.(event.target.checked);
            }}
          />
          {t.lineTable.inspection}
        </span>
      ),
      align: 'center',
      width: ORDER_WIDTH.inspection,
      render: inspectionCell,
    },
    {
      key: 'warehouse',
      header: (
        <span className="info-label">
          {t.lineTable.warehouse}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
          <InfoTip text={t.notes.warehouseRule} />
        </span>
      ),
      width: ORDER_WIDTH.warehouse,
      render: (row, rowIndex) => (
        <div
          className={
            row.warehouseCleared ? 'field-cell sr-warehouse is-cleared' : 'field-cell sr-warehouse'
          }
        >
          <Select
            size="sm"
            options={warehouseOptions}
            value={row.warehouseId === '' ? null : row.warehouseId}
            placeholder={
              !hasBusinessUnit
                ? t.lineTable.warehouseNeedsBusinessUnit
                : row.warehouseCleared
                  ? t.lineTable.warehouseReselect
                  : t.lineTable.warehousePlaceholder
            }
            invalid={errorOf(row, 'warehouseId') !== undefined}
            disabled={isLocked || !hasBusinessUnit}
            aria-label={t.lineTable.warehouseLabel(rowIndex + 1)}
            aria-required="true"
            onChange={(value) => {
              onChangeWarehouse(row.key, value);
            }}
          />
        </div>
      ),
    },
    {
      key: 'requestedQty',
      header: t.lineTable.requestedQtyShort,
      align: 'center',
      width: ORDER_WIDTH.requestedQty,
      render: (row) => (row.splitOf !== null ? t.values.empty : row.requestedQty),
    },
    {
      key: 'allocatedQty',
      header: t.lineTable.allocatedQtyShort,
      align: 'center',
      width: ORDER_WIDTH.allocatedQty,
      render: (row, rowIndex) => (
        <TextField
          size="sm"
          fullWidth
          inputMode="decimal"
          aria-label={t.lineTable.allocatedQtyLabel(rowIndex + 1)}
          value={row.allocatedQty}
          disabled={isLocked}
          error={errorOf(row, 'allocatedQty')}
          onChange={(event) => {
            onPatch(row.key, { allocatedQty: event.target.value });
          }}
        />
      ),
    },
    {
      key: 'uom',
      header: t.lineTable.uom,
      align: 'center',
      width: ORDER_WIDTH.uom,
      render: (row) => splitCodeName(uomNameOf(row), '').code,
    },
    {
      key: 'availableQty',
      header: t.lineTable.availableQtyShort,
      align: 'center',
      width: ORDER_WIDTH.availableQty,
      render: (row) => {
        const text = describeAvailableQty(
          availableQty.of(
            row.itemId === '' ? null : Number(row.itemId),
            row.warehouseId === '' ? null : Number(row.warehouseId),
          ),
        );

        return isShort(row) ? <span className="sr-short-qty">{text}</span> : text;
      },
    },
    {
      key: 'rowActions',
      header: '',
      align: 'center',
      width: ORDER_WIDTH.split,
      render: (row, rowIndex) =>
        row.splitOf === null ? (
          <Button
            variant="outlined"
            size="sm"
            disabled={isLocked || !hasBusinessUnit}
            aria-label={t.actions.splitLineLabel(rowIndex + 1)}
            onClick={() => {
              onSplit(row.key);
            }}
          >
            {t.actions.splitLine}
          </Button>
        ) : (
          <IconButton
            icon="delete"
            size="sm"
            aria-label={t.actions.removeSplitLine(rowIndex + 1)}
            disabled={isLocked}
            onClick={() => {
              onRemove(row.key);
            }}
          />
        ),
    },
  ];

  if (isFromOrder) {
    return (
      <div className="wide-table sr-order-lines">
        <Table density="compact" columns={orderColumns} rows={rows} getRowId={(row) => row.key} />
      </div>
    );
  }

  const columns: Column<ShipmentRequestLineDraft>[] = [
    {
      key: 'item',
      header: requiredHeader(t.lineTable.item),
      width: STANDALONE_WIDTH.item,
      render: (row, rowIndex) => {
        const label = describeReference(
          itemNames.of(row.itemId === '' ? null : Number(row.itemId)),
        );

        if (row.splitOf !== null) {
          return (
            <span className="sr-split-row">{t.lineTable.splitRowLabel(sourceRefOf(row))}</span>
          );
        }

        return (
          <div className="field-cell">
            <ItemSelect
              size="sm"
              itemTypeCodes={SHIPPABLE_ITEM_TYPES}
              value={row.itemId === '' ? null : row.itemId}
              selectedOption={row.itemId === '' ? null : { value: row.itemId, label }}
              placeholder={t.lineTable.itemUnpicked}
              invalid={errorOf(row, 'itemId') !== undefined}
              disabled={isLocked}
              aria-label={t.lineTable.itemLabel(rowIndex + 1)}
              aria-required="true"
              onItemChange={(item) => {
                onSelectItem(row.key, { itemId: item.itemId, baseUomId: item.baseUomId });
              }}
            />
            {errorOf(row, 'itemId') !== undefined && (
              <span className="field-error">{errorOf(row, 'itemId')}</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'shippingInspectionRequired',
      header: t.dialog.inspection,
      align: 'center',
      width: WIDTH.inspection,
      render: inspectionCell,
    },
    {
      key: 'requestedQty',
      header: requiredHeader(t.lineTable.requestedQty),
      align: 'center',
      width: WIDTH.requestedQty,
      render: (row, rowIndex) =>
        row.splitOf !== null ? (
          t.values.empty
        ) : (
          <TextField
            size="sm"
            fullWidth
            inputMode="decimal"
            aria-label={t.lineTable.requestedQtyLabel(rowIndex + 1)}
            aria-required="true"
            value={row.requestedQty}
            disabled={isLocked}
            error={errorOf(row, 'requestedQty')}
            onChange={(event) => {
              onPatch(row.key, { requestedQty: event.target.value });
            }}
          />
        ),
    },
    {
      key: 'uom',
      header: requiredHeader(t.lineTable.uom),
      width: WIDTH.uom,
      align: 'center',
      render: (row, rowIndex) => (
        <Select
          size="sm"
          options={uomOptions}
          value={row.uomId === '' ? null : row.uomId}
          placeholder={t.lineTable.uomPlaceholder}
          invalid={errorOf(row, 'uomId') !== undefined}
          disabled={isLocked}
          aria-label={t.lineTable.uomLabel(rowIndex + 1)}
          aria-required="true"
          onChange={(value) => {
            onPatch(row.key, { uomId: value });
          }}
        />
      ),
    },
    {
      key: 'availableQty',
      header: t.lineTable.availableQty,
      align: 'center',
      width: WIDTH.availableQty,
      render: (row) =>
        describeAvailableQty(
          availableQty.of(
            row.itemId === '' ? null : Number(row.itemId),
            row.warehouseId === '' ? null : Number(row.warehouseId),
          ),
        ),
    },
    {
      key: 'allocatedQty',
      header: t.lineTable.allocatedQty,
      align: 'center',
      width: WIDTH.allocatedQty,
      render: (row, rowIndex) => (
        <div className="field-cell">
          <TextField
            size="sm"
            fullWidth
            inputMode="decimal"
            aria-label={t.lineTable.allocatedQtyLabel(rowIndex + 1)}
            value={row.allocatedQty}
            disabled={isLocked}
            error={errorOf(row, 'allocatedQty')}
            onChange={(event) => {
              onPatch(row.key, { allocatedQty: event.target.value });
            }}
          />
          {(() => {
            const short = shortageQtyOf(row, availableQty);
            if (short === null) return null;
            const uomCode = uomNameOf(row).split(' · ')[0] ?? '';
            return <span className="sr-shortage-note">{t.shortage.rowNote(short, uomCode)}</span>;
          })()}
        </div>
      ),
    },
    {
      key: 'warehouse',
      header: (
        <span className="info-label">
          {t.lineTable.warehouse}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
          <InfoTip text={`${t.notes.warehouseRule} ${t.notes.addLineWarehouse}`} />
        </span>
      ),
      width: STANDALONE_WIDTH.warehouse,
      render: (row, rowIndex) => {
        const error = errorOf(row, 'warehouseId');
        const placeholder = !hasBusinessUnit
          ? t.lineTable.warehouseNeedsBusinessUnit
          : row.warehouseCleared
            ? t.lineTable.warehouseReselect
            : t.lineTable.warehousePlaceholder;

        return (
          <div
            className={
              row.warehouseCleared
                ? 'field-cell sr-warehouse is-cleared'
                : 'field-cell sr-warehouse'
            }
          >
            <Select
              size="sm"
              options={warehouseOptions}
              value={row.warehouseId === '' ? null : row.warehouseId}
              placeholder={placeholder}
              invalid={error !== undefined}
              disabled={isLocked || !hasBusinessUnit}
              aria-label={t.lineTable.warehouseLabel(rowIndex + 1)}
              aria-required="true"
              onChange={(value) => {
                onChangeWarehouse(row.key, value);
              }}
            />
            {error !== undefined && <span className="field-error">{error}</span>}
          </div>
        );
      },
    },
    {
      key: 'rowActions',
      header: t.dialog.rowActions,
      align: 'center',
      width: WIDTH.rowActions,
      render: (row: ShipmentRequestLineDraft) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.dialog.removeLine}
          disabled={isLocked || rows.length <= 1}
          onClick={() => {
            onRemove(row.key);
          }}
        />
      ),
    } satisfies Column<ShipmentRequestLineDraft>,
  ];

  return (
    <div className="wide-table">
      <Table density="compact" columns={columns} rows={rows} getRowId={(row) => row.key} />
    </div>
  );
};
