import { AlertBanner, Button, Dialog, Icon, type SelectItems } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { FieldLabel } from './field-label';
import type { HeaderFieldPatch } from './assignment-form-pane';
import { LineTable } from './line-table';
import type { AvailableQtyLookup, ItemNameLookup, ReferenceSource } from './lookups';
import { SelectField } from './select-field';
import { ShortageBanner, countShortageLines } from './shortage-banner';
import type { SelectOption, ShipmentRequestLineDraft } from './types';

const t = messages.shipmentRequestCreate;

export interface StandaloneCreateDialogProps {
  businessUnitId: string;
  customerId: string;
  shipToPartnerId: string;
  requestedShipDate: string;
  businessUnitOptions: SelectOption[];
  customerOptions: SelectOption[];
  shipToPartnerOptions: SelectOption[];
  businessUnitNote?: string;
  customerNote?: string;
  shipToPartnerNote?: string;
  headerErrors: Record<string, string>;
  onChangeHeader: (patch: HeaderFieldPatch) => void;

  lines: ShipmentRequestLineDraft[];
  lineErrors: Record<string, string>;
  itemNames: ItemNameLookup;
  onSelectItem: (key: string, item: { itemId: number; baseUomId: number }) => void;
  uomLookup: ReferenceSource;
  uomOptions: SelectOption[];
  availableQty: AvailableQtyLookup;
  onPatchLine: (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>) => void;
  onRemoveLine: (key: string) => void;
  onAddLine: () => void;
  warehouseOptions: SelectItems;
  onChangeWarehouse: (key: string, warehouseId: string) => void;
  clearedWarehouseCount: number;
  businessUnitName: string;
  isInspectionPlanMissing?: (itemId: string) => boolean;

  isLocked: boolean;
  isSubmitBlocked: boolean;
  isSaving: boolean;
  banner: ReactNode;
  onSubmit: () => void;
  onCancel: () => void;
}

export const StandaloneCreateDialog = ({
  businessUnitId,
  customerId,
  shipToPartnerId,
  requestedShipDate,
  businessUnitOptions,
  customerOptions,
  shipToPartnerOptions,
  businessUnitNote,
  customerNote,
  shipToPartnerNote,
  headerErrors,
  onChangeHeader,
  lines,
  lineErrors,
  itemNames,
  onSelectItem,
  uomLookup,
  uomOptions,
  availableQty,
  onPatchLine,
  onRemoveLine,
  onAddLine,
  warehouseOptions,
  onChangeWarehouse,
  clearedWarehouseCount,
  businessUnitName,
  isInspectionPlanMissing,
  isLocked,
  isSubmitBlocked,
  isSaving,
  banner,
  onSubmit,
  onCancel,
}: StandaloneCreateDialogProps) => {
  const dateId = useId();
  const dateErrorId = `${dateId}-error`;
  const dateError = headerErrors.requestedShipDate;

  return (
    <Dialog
      open
      size="lg"
      className="sr-create-dialog dialog-icon-add"
      title={t.dialog.standaloneTitle}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel}>
            {t.actions.cancel}
          </Button>
          <Button disabled={isSubmitBlocked} loading={isSaving} onClick={onSubmit}>
            {t.dialog.submit}
          </Button>
        </>
      }
    >
      <section aria-label={t.panes.header}>
        <div className="form-grid">
          <SelectField
            wide
            required
            label={t.fields.businessUnit}
            options={businessUnitOptions}
            value={businessUnitId}
            placeholder={t.fields.businessUnitPlaceholder}
            note={businessUnitNote}
            error={headerErrors.businessUnitId}
            disabled={isLocked}
            onChange={(value) => {
              onChangeHeader({ businessUnitId: value });
            }}
          />
          <SelectField
            wide
            required
            label={t.fields.customer}
            options={customerOptions}
            value={customerId}
            placeholder={t.fields.customerPlaceholder}
            note={customerNote}
            error={headerErrors.customerId}
            onChange={(value) => {
              onChangeHeader({ customerId: value });
            }}
          />
          <SelectField
            wide
            required
            label={t.fields.shipToPartner}
            options={shipToPartnerOptions}
            value={shipToPartnerId}
            placeholder={t.fields.shipToPartnerPlaceholder}
            note={shipToPartnerNote}
            error={headerErrors.shipToPartnerId}
            onChange={(value) => {
              onChangeHeader({ shipToPartnerId: value });
            }}
          />
          <div className="field-cell">
            <FieldLabel htmlFor={dateId} label={t.dialog.requestedShipDate} required />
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
          </div>
        </div>
      </section>

      <section className="sr-create-dialog-lines" aria-label={t.dialog.lines}>
        <div className="info-table-head">
          <h3 className="info-table-title">{t.dialog.lines}</h3>
          <span className="info-table-count">{messages.common.paneList.count(lines.length)}</span>
          <Button
            variant="outlined"
            size="sm"
            className="sr-create-add-line"
            leadingIcon={<Icon name="add" size={18} />}
            disabled={isLocked}
            onClick={onAddLine}
          >
            {t.dialog.addLine}
          </Button>
        </div>

        {clearedWarehouseCount > 0 && (
          <div className="banner-slot">
            <AlertBanner variant="warning" title={t.warehouseCleared.title(clearedWarehouseCount)}>
              {t.warehouseCleared.description(businessUnitName)}
            </AlertBanner>
          </div>
        )}

        <LineTable
          mode="standalone"
          rows={lines}
          errors={lineErrors}
          itemNames={itemNames}
          onSelectItem={onSelectItem}
          uomLookup={uomLookup}
          uomOptions={uomOptions}
          availableQty={availableQty}
          isLocked={isLocked}
          onPatch={onPatchLine}
          onRemove={onRemoveLine}
          warehouseOptions={warehouseOptions}
          hasBusinessUnit={businessUnitId !== ''}
          onChangeWarehouse={onChangeWarehouse}
          onSplit={() => undefined}
          salesOrderNo={null}
          isInspectionPlanMissing={isInspectionPlanMissing}
        />

        <ShortageBanner count={countShortageLines(lines, availableQty)} />
      </section>

      {banner}
    </Dialog>
  );
};
