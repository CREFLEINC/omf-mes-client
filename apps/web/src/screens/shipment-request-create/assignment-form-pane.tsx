import { AlertBanner, type SelectItems } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import { splitCodeName } from '../../patterns/split-code-name';
import { HeaderActions } from './header-actions';
import { LineTable } from './line-table';
import { ShipStatusChip } from './ship-status-chip';
import type { AvailableQtyLookup, ItemNameLookup, ReferenceSource } from './lookups';
import { countShortageLines } from './shortage-banner';
import type { SplitGroup } from './validation';
import {
  isCancelledSalesOrder,
  type CreatedShipmentRequestView,
  type SalesOrderDetailView,
  type SelectOption,
  type ShipmentRequestLineDraft,
} from './types';
import { readQty } from './validation';

const t = messages.shipmentRequestCreate;

export interface HeaderFieldPatch {
  businessUnitId?: string;
  customerId?: string;
  shipToPartnerId?: string;
  requestedShipDate?: string;
}

const allocatedTotalOf = (
  lines: readonly ShipmentRequestLineDraft[],
  uomCodeOf: (uomId: string) => string,
): string => {
  const uoms = new Set(lines.map((line) => line.uomId));

  if (uoms.size !== 1) return '';

  const total = lines.reduce((sum, line) => {
    const read = readQty(line.allocatedQty);

    return read.kind === 'qty' ? sum + read.value : sum;
  }, 0);
  const code = uomCodeOf(lines[0]?.uomId ?? '');

  return `${total.toLocaleString('ko-KR')}${code === '' ? '' : ` ${code}`}`;
};

export interface AssignmentFormPaneProps {
  order: SalesOrderDetailView;
  customerLabel: string;
  shipToPartnerLabel: string;
  businessUnitId: string;
  requestedShipDate: string;
  businessUnitOptions: SelectOption[];
  businessUnitNote?: string;
  headerErrors: Record<string, string>;
  onChangeHeader: (patch: HeaderFieldPatch) => void;

  lines: ShipmentRequestLineDraft[];
  lineErrors: Record<string, string>;
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  availableQty: AvailableQtyLookup;
  onPatchLine: (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>) => void;
  onRemoveLine: (key: string) => void;
  warehouseOptions: SelectItems;
  onChangeWarehouse: (key: string, warehouseId: string) => void;
  onChangeAllWarehouses: (warehouseId: string) => void;
  onSetAllInspection: (required: boolean) => void;
  isInspectionPlanMissing?: (itemId: string) => boolean;
  onSplit: (key: string) => void;
  splitGroups: SplitGroup[];
  warehouseNameOf: (warehouseId: string) => string | undefined;
  clearedWarehouseCount: number;
  businessUnitName: string;

  isLocked: boolean;
  submitBlockReason: string | null;
  banner: ReactNode;
  created: CreatedShipmentRequestView | null;
  onSubmit: () => void;
}

export const AssignmentFormPane = ({
  order,
  customerLabel,
  shipToPartnerLabel,
  businessUnitId,
  requestedShipDate,
  businessUnitOptions,
  businessUnitNote,
  headerErrors,
  onChangeHeader,
  lines,
  lineErrors,
  itemNames,
  uomLookup,
  availableQty,
  onPatchLine,
  onRemoveLine,
  warehouseOptions,
  onChangeWarehouse,
  onChangeAllWarehouses,
  onSetAllInspection,
  isInspectionPlanMissing,
  onSplit,
  splitGroups,
  warehouseNameOf,
  clearedWarehouseCount,
  businessUnitName,
  isLocked,
  submitBlockReason,
  banner,
  created,
  onSubmit,
}: AssignmentFormPaneProps) => {
  const dateId = useId();
  const dateErrorId = `${dateId}-error`;
  const dateError = headerErrors.requestedShipDate;
  const businessUnitError = headerErrors.businessUnitId;
  const cancelled = isCancelledSalesOrder(order);
  const blockedNote = cancelled
    ? t.blocked.cancelled
    : lines.length === 0
      ? t.blocked.noRemaining
      : null;
  const closed = blockedNote !== null;
  const onlyBusinessUnit =
    businessUnitOptions.length === 1 && businessUnitOptions[0]?.value === businessUnitId
      ? businessUnitOptions[0]
      : undefined;

  const uomCodeOf = (uomId: string): string => {
    const label = uomLookup.entries.find((entry) => entry.value === uomId)?.label ?? '';

    return splitCodeName(label, '').code;
  };

  const businessUnitValue: ReactNode =
    onlyBusinessUnit !== undefined && businessUnitNote === undefined ? (
      onlyBusinessUnit.label
    ) : (
      <Select
        size="sm"
        options={businessUnitOptions}
        value={businessUnitId === '' ? null : businessUnitId}
        placeholder={t.fields.businessUnitPlaceholder}
        invalid={businessUnitError !== undefined}
        disabled={isLocked || closed}
        aria-label={t.fields.businessUnit}
        aria-required="true"
        onChange={(value) => {
          onChangeHeader({ businessUnitId: value });
        }}
      />
    );

  const cells: DetailHeadCell[] = [
    { key: 'salesOrderNo', label: t.detailHead.salesOrderNo, value: order.salesOrderNo },
    {
      key: 'shipStatus',
      label: t.detailHead.shipStatus,
      value: <ShipStatusChip shipStatusCode={order.shipStatusCode} statusCode={order.statusCode} />,
    },
    { key: 'customer', label: t.fields.customer, value: customerLabel },
    { key: 'shipToPartner', label: t.fields.shipToPartner, value: shipToPartnerLabel },
    { key: 'orderDate', label: t.detailHead.orderDate, value: order.orderDate },
    {
      key: 'erpOrderType',
      label: t.detailHead.erpOrderType,
      value: order.erpOrderTypeCode ?? t.values.empty,
    },
    {
      key: 'businessUnit',
      label: (
        <span>
          {t.fields.businessUnit}
          {!closed && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </span>
      ),
      value: businessUnitValue,
      valueClassName: 'sr-head-control',
    },
    {
      key: 'requestedShipDate',
      label: (
        <label htmlFor={dateId}>
          {t.dialog.requestedShipDate}
          {!closed && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </label>
      ),
      value: closed ? (
        t.values.empty
      ) : (
        <>
          <DatePicker
            id={dateId}
            mode="single"
            placeholder={messages.common.selectDate}
            value={requestedShipDate === '' ? null : requestedShipDate}
            disabled={isLocked}
            invalid={dateError !== undefined}
            aria-required
            aria-describedby={dateError === undefined ? undefined : dateErrorId}
            onChange={(value) => {
              onChangeHeader({ requestedShipDate: value });
            }}
          />
          {dateError !== undefined && (
            <span id={dateErrorId} className="field-error">
              {dateError}
            </span>
          )}
        </>
      ),
      valueClassName: 'sr-head-control',
    },
  ];

  const shortageCount = countShortageLines(lines, availableQty);
  const skippedCount = lines.filter(
    (line) => line.shippingInspectionRequired && isInspectionPlanMissing?.(line.itemId) === true,
  ).length;

  return (
    <section className="pane sr-create-sheet" aria-label={t.panes.header}>
      <DetailHead label={t.detailHead.label} cells={cells} className="sr-create-head" />

      {blockedNote !== null ? (
        <p className="sr-create-blocked" role="status">
          {blockedNote}
        </p>
      ) : (
        <>
          {clearedWarehouseCount > 0 && (
            <div className="banner-slot">
              <AlertBanner
                variant="warning"
                title={t.warehouseCleared.title(clearedWarehouseCount)}
              >
                {t.warehouseCleared.description(businessUnitName)}
              </AlertBanner>
            </div>
          )}

          <div className="sr-create-lines-head">
            <h3 className="pane-title">{t.lineTable.title}</h3>
            <span className="sr-create-line-count">{t.lineTable.lineCount(lines.length)}</span>
            <label className="sr-create-warehouse-all">
              <span>{t.lineTable.warehouseAll}</span>
              <Select
                size="sm"
                options={warehouseOptions}
                value={null}
                placeholder={t.lineTable.warehouseAllPlaceholder}
                disabled={isLocked || businessUnitId === ''}
                aria-label={t.lineTable.warehouseAll}
                onChange={(value) => {
                  if (value !== '') onChangeAllWarehouses(value);
                }}
              />
            </label>
          </div>

          <section aria-label={t.panes.lines}>
            <LineTable
              mode="fromOrder"
              rows={lines}
              errors={lineErrors}
              itemNames={itemNames}
              onSelectItem={() => undefined}
              uomLookup={uomLookup}
              uomOptions={[]}
              availableQty={availableQty}
              isLocked={isLocked}
              onPatch={onPatchLine}
              onRemove={onRemoveLine}
              warehouseOptions={warehouseOptions}
              hasBusinessUnit={businessUnitId !== ''}
              onChangeWarehouse={onChangeWarehouse}
              onSplit={onSplit}
              salesOrderNo={order.salesOrderNo}
              onSetAllInspection={onSetAllInspection}
              isInspectionPlanMissing={isInspectionPlanMissing}
            />
          </section>

          {splitGroups.length > 0 && (
            <ul className="sr-split-totals" aria-label={t.actions.splitLine}>
              {splitGroups.map((group) => {
                const source =
                  group.salesOrderLineNo === null
                    ? t.values.empty
                    : t.lineTable.salesOrderLineRef(order.salesOrderNo, group.salesOrderLineNo);
                const parts = group.lines
                  .map((line) =>
                    t.lineTable.splitPart(
                      warehouseNameOf(line.warehouseId) ?? t.values.empty,
                      Number(line.allocatedQty) || 0,
                    ),
                  )
                  .join(', ');

                return (
                  <li key={group.originKey} className={group.isOver ? 'field-error' : 'field-note'}>
                    {group.isOver
                      ? t.errors.splitOverRemaining(group.total, group.remaining, parts)
                      : t.lineTable.splitTotal(source, group.remaining, group.total, parts)}
                  </li>
                );
              })}
            </ul>
          )}

          <HeaderActions
            summary={t.actionBar.summary(lines.length, allocatedTotalOf(lines, uomCodeOf))}
            shortage={shortageCount > 0 ? t.actionBar.shortage(shortageCount) : null}
            inspectionSkipped={
              skippedCount > 0 ? t.actionBar.inspectionSkipped(skippedCount) : null
            }
            submitBlockReason={submitBlockReason}
            banner={banner}
            created={created}
            onSubmit={onSubmit}
          />
        </>
      )}
    </section>
  );
};
