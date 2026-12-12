import { AlertBanner, Button, Dialog, TextField, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { WAREHOUSE_WRITE_KEYS, useInProcessWarehouses, usePlantRows } from './queries';
import {
  WAREHOUSE_CREATE_FIELDS,
  type PlantWithUnit,
  type WarehouseCreateField,
  type WarehouseCreateValues,
  activeInProcessOf,
  createDefaultsOf,
  hasBusinessUnit,
  toWarehouseCreate,
  validateWarehouseCreate,
} from './warehouse-create';
import { SelectField } from './warehouse-form-pane';

type Warehouse = components['schemas']['Warehouse'];

const t = messages.warehouseLocation;
const tc = t.warehouseCreate;

export interface WarehouseCreateDialogProps {
  onClose: () => void;
  onCreated: (warehouseId: number) => void;
  plantIds: ReadonlySet<number> | null;
  initialPlantId: string;
}

export const WarehouseCreateDialog = ({
  onClose,
  onCreated,
  plantIds,
  initialPlantId,
}: WarehouseCreateDialogProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const plantRows = usePlantRows();
  const inProcess = useInProcessWarehouses(true);

  const plants: PlantWithUnit[] = (plantRows.data ?? [])
    .filter(hasBusinessUnit)
    .filter((plant) => plant.isActive && (plantIds === null || plantIds.has(plant.plantId)));
  const plantOf = (plantId: string) => plants.find((plant) => String(plant.plantId) === plantId);

  const [values, setValues] = useState<WarehouseCreateValues | null>(null);
  const [localErrors, setLocalErrors] = useState<Partial<Record<WarehouseCreateField, string>>>({});

  const firstPlant = plantOf(initialPlantId) ?? plants[0];
  if (values === null && firstPlant !== undefined) {
    setValues(createDefaultsOf(firstPlant));
  }
  const current = values ?? createDefaultsOf(undefined);
  const plant = plantOf(current.plantId);

  const write = useMasterWrite<{ values: WarehouseCreateValues; plant: PlantWithUnit }, Warehouse>({
    request: (variables, headers) =>
      client.POST('/mdm/warehouses', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toWarehouseCreate(variables.values, variables.plant),
      }),
    etagPath: null,
    invalidateKeys: WAREHOUSE_WRITE_KEYS,
    knownFields: WAREHOUSE_CREATE_FIELDS,
    restateFieldError: (item) =>
      item.field === 'warehouseCode' && item.code === 'UNIQUE_VIOLATION' ? tc.codeTaken : undefined,
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: messages.common.created });
      onCreated(saved.warehouseId);
    },
  });

  const existing =
    inProcess.data === undefined ? null : activeInProcessOf(inProcess.data, current.plantId);

  const erpCode =
    write.error?.kind === 'stateLocked' &&
    write.error.errors.some(
      (item) => item.field === 'warehouseName' && item.code === 'STATE_LOCKED',
    );
  const errorOf = (field: WarehouseCreateField): string | undefined =>
    localErrors[field] ??
    write.fieldErrors[field] ??
    (field === 'warehouseCode' && erpCode ? tc.erpCode : undefined);

  const change = (patch: Partial<WarehouseCreateValues>) => {
    write.reset();
    setLocalErrors({});
    setValues({ ...current, ...patch });
  };

  const changePlant = (plantId: string) => {
    const before = createDefaultsOf(plant);
    const after = createDefaultsOf(plantOf(plantId));
    change({
      plantId,
      warehouseCode:
        current.warehouseCode === before.warehouseCode
          ? after.warehouseCode
          : current.warehouseCode,
      warehouseName:
        current.warehouseName === before.warehouseName
          ? after.warehouseName
          : current.warehouseName,
    });
  };

  const submit = () => {
    const errors = validateWarehouseCreate(current);
    setLocalErrors(errors);
    if (Object.keys(errors).length > 0 || plant === undefined || existing !== null) return;
    write.write({ values: current, plant });
  };

  const blocked = existing !== null || inProcess.isPending || plant === undefined;

  return (
    <Dialog
      className="location-dialog dialog-icon-add"
      open
      onClose={onClose}
      size="md"
      title={tc.title}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button disabled={blocked || write.isSaving} loading={write.isSaving} onClick={submit}>
            {tc.submit}
          </Button>
        </>
      }
    >
      <div className="warehouse-create-body">
        {existing !== null && (
          <AlertBanner variant="warning">
            {tc.alreadyExists(existing.warehouseCode, existing.warehouseName)}
          </AlertBanner>
        )}
        <SaveErrorBanner error={erpCode ? null : write.error} />
        <p className="field-note">{tc.note}</p>
        {plants.length > 1 ? (
          <SelectField
            label={t.fields.plant}
            required
            options={plants.map((each) => ({ value: String(each.plantId), label: each.plantName }))}
            value={current.plantId}
            onChange={changePlant}
            error={errorOf('plantId')}
          />
        ) : (
          <div className="field-cell">
            <span className="field-label warehouse-location-field-label">{t.fields.plant}</span>
            <span>{plant?.plantName ?? ''}</span>
          </div>
        )}
        <TextField
          label={t.fields.warehouseCode}
          required
          value={current.warehouseCode}
          onChange={(event) => change({ warehouseCode: event.target.value })}
          disabled={write.isSaving}
          error={errorOf('warehouseCode')}
        />
        <TextField
          label={t.fields.warehouseName}
          required
          value={current.warehouseName}
          onChange={(event) => change({ warehouseName: event.target.value })}
          disabled={write.isSaving}
          error={errorOf('warehouseName')}
        />
      </div>
    </Dialog>
  );
};
