import { Button, Dialog, Radio, RadioGroup, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { useAssignProductionWarehouse, useProductionWarehouses } from './production-warehouse';
import type { Item } from './types';

const t = messages.itemExtendedAttrs.productionWarehouse;

const UNASSIGNED = 'unassigned';
const SHOWN_CODES = 3;

export interface ProductionWarehouseDialogProps {
  plantId: string;
  items: readonly Item[];
  onClose: () => void;
  onAssigned: () => void;
}

export const ProductionWarehouseDialog = ({
  plantId,
  items,
  onClose,
  onAssigned,
}: ProductionWarehouseDialogProps) => {
  const groupName = useId();
  const [choice, setChoice] = useState('');
  const warehouses = useProductionWarehouses(plantId);
  const assign = useAssignProductionWarehouse(onAssigned);

  const save = () => {
    assign.write({
      plantId: Number(plantId),
      warehouseId: choice === UNASSIGNED ? null : Number(choice),
      itemIds: items.map((item) => item.itemId),
    });
  };

  const renderChoices = () => {
    if (warehouses.isError) {
      return <LoadErrorBanner error={warehouses.error} onRetry={() => void warehouses.refetch()} />;
    }
    if (warehouses.data === undefined) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    return (
      <RadioGroup
        className="production-warehouse-choices"
        name={groupName}
        aria-label={t.label}
        value={choice}
        disabled={assign.isSaving}
        onChange={setChoice}
      >
        {warehouses.data.map((warehouse) => (
          <Radio key={warehouse.warehouseId} value={warehouse.warehouseId}>
            <span className="production-warehouse-choice">
              <span>
                <strong>{warehouse.code}</strong> {warehouse.name}
              </span>
              <small>
                {warehouse.materialWarehouseCode === null
                  ? t.noMaterialWarehouse
                  : t.materialWarehouse(warehouse.materialWarehouseCode)}
              </small>
            </span>
          </Radio>
        ))}
        <Radio value={UNASSIGNED}>
          <span className="production-warehouse-choice">
            <strong>{t.unassigned}</strong>
            <small>{t.unassignedHint}</small>
          </span>
        </Radio>
      </RadioGroup>
    );
  };

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      onClose={() => {
        if (!assign.isSaving) onClose();
      }}
      size="sm"
      title={t.assign}
      footer={
        <>
          <Button variant="outlined" disabled={assign.isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            loading={assign.isSaving}
            disabled={choice === '' || assign.isSaving}
            onClick={save}
          >
            {messages.common.save}
          </Button>
        </>
      }
    >
      <SaveErrorBanner error={assign.error} />
      <div className="production-warehouse-target">
        <strong>{t.itemCount(items.length)}</strong>
        <span>
          {t.itemCodes(
            items.slice(0, SHOWN_CODES).map((item) => item.itemCode),
            Math.max(0, items.length - SHOWN_CODES),
          )}
        </span>
      </div>
      {renderChoices()}
      <p className="production-warehouse-note">{t.appliesToNew}</p>
    </Dialog>
  );
};
