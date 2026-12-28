import type { ErpPlantSetting } from '@omf-mes/api-client';
import {
  AlertBanner,
  Button,
  Dialog,
  SkeletonText,
  Switch,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { usePlantSettings, useSavePlantSetting } from './queries';

const t = messages.erpOutbound.plants;

type Direction = 'receive' | 'send';

interface Change {
  plantId: number;
  plantCode: string;
  direction: Direction;
  on: boolean;
  held: number;
}

export const plantStateText = (plant: ErpPlantSetting): string =>
  t.state(plant.plantCode, plant.receiveEnabled, plant.sendEnabled, plant.heldMessageCount);

const directionName = (direction: Direction): string =>
  direction === 'receive' ? t.table.receive : t.table.send;

const confirmTitle = ({ plantCode, direction, on }: Change): string => {
  if (direction === 'receive') {
    return on ? t.confirm.receiveOnTitle(plantCode) : t.confirm.receiveOffTitle(plantCode);
  }
  return on ? t.confirm.sendOnTitle(plantCode) : t.confirm.sendOffTitle(plantCode);
};

const confirmLead = ({ direction, on, held }: Change): string => {
  if (direction === 'receive') return on ? t.confirm.receiveOn : t.confirm.receiveOff;
  if (!on) return t.confirm.sendOff;
  return held > 0 ? t.confirm.sendOnHeld(held) : t.confirm.sendOn;
};

const plantLabel = (plant: ErpPlantSetting): string =>
  plant.plantName === '' || plant.plantName === plant.plantCode
    ? plant.plantCode
    : `${plant.plantCode} ${plant.plantName}`;

export const PlantSettingsDialog = ({ onClose }: { onClose: () => void }) => {
  const toast = useToast();
  const settings = usePlantSettings();
  const [change, setChange] = useState<Change | null>(null);
  const save = useSavePlantSetting(() => {
    if (change !== null) {
      toast.show({
        variant: 'success',
        description: t.saved(change.plantCode, directionName(change.direction), change.on),
      });
    }
    setChange(null);
  });

  const ask = (plant: ErpPlantSetting, direction: Direction, on: boolean): void => {
    save.reset();
    save.discardIdempotencyKey();
    setChange({
      plantId: plant.plantId,
      plantCode: plant.plantCode,
      direction,
      on,
      held: plant.heldMessageCount,
    });
  };

  if (change !== null) {
    const plant = settings.data?.items.find((item) => item.plantId === change.plantId);
    const confirmed = { ...change, held: plant?.heldMessageCount ?? change.held };
    return (
      <Dialog
        open
        size="sm"
        onClose={() => setChange(null)}
        title={confirmTitle(confirmed)}
        footer={
          <>
            <Button variant="outlined" onClick={() => setChange(null)}>
              {t.confirm.cancel}
            </Button>
            <Button
              loading={save.isSaving}
              disabled={plant === undefined}
              onClick={() => {
                if (plant === undefined) return;
                save.write({
                  plantId: plant.plantId,
                  receiveEnabled: change.direction === 'receive' ? change.on : plant.receiveEnabled,
                  sendEnabled: change.direction === 'send' ? change.on : plant.sendEnabled,
                });
              }}
            >
              {change.on ? t.confirm.turnOn : t.confirm.turnOff}
            </Button>
          </>
        }
      >
        <p className="dialog-text">{confirmLead(confirmed)}</p>
        {save.error !== null && <SaveErrorBanner error={save.error} />}
      </Dialog>
    );
  }

  const switchColumn = (direction: Direction): Column<ErpPlantSetting> => ({
    key: direction,
    header: directionName(direction),
    width: '112px',
    align: 'center',
    render: (plant) => {
      const on = direction === 'receive' ? plant.receiveEnabled : plant.sendEnabled;
      return (
        <Switch
          aria-label={t.switchLabel(plant.plantCode, directionName(direction))}
          label={on ? t.on : t.off}
          checked={on}
          onChange={(event) => {
            ask(plant, direction, event.target.checked);
          }}
        />
      );
    },
  });

  const columns: Column<ErpPlantSetting>[] = [
    { key: 'plant', header: t.table.plant, align: 'center', render: plantLabel },
    switchColumn('receive'),
    switchColumn('send'),
    {
      key: 'heldMessageCount',
      header: t.table.held,
      width: '96px',
      align: 'center',
      render: (plant) => t.held(plant.heldMessageCount),
    },
  ];

  return (
    <Dialog
      open
      size="md"
      onClose={onClose}
      title={t.title}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <div className="erp-plant-settings">
        {settings.isError ? (
          <LoadErrorBanner error={settings.error} onRetry={() => void settings.refetch()} />
        ) : settings.data === undefined ? (
          <div role="status" aria-label={t.loading}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <>
            {!settings.data.serverReceiveEnabled && (
              <AlertBanner variant="warning" title={t.serverReceiveOff} />
            )}
            {!settings.data.serverSendEnabled && (
              <AlertBanner variant="warning" title={t.serverSendOff} />
            )}
            <ListTable
              label={t.table.label}
              storageKey="omf-mes:erp-outbound:columns:plant-settings"
              minWidth="28rem"
              columns={columns}
              rows={settings.data.items}
              getRowId={(plant) => String(plant.plantId)}
            />
            <p className="field-note">{t.receiveNote}</p>
            <p className="field-note">{t.sendNote}</p>
          </>
        )}
      </div>
    </Dialog>
  );
};
