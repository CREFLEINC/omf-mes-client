import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { PlantSettingsDialog, plantStateText } from './plant-settings';
import { usePlantSettings, useSendEnabled } from './queries';

const t = messages.erpOutbound;

export const ERP_OUTBOUND_PATH = '/master-data/erp-outbound';

export const ErpSendState = ({ canEditPlants = false }: { canEditPlants?: boolean }) => {
  const target = useHubActionsTarget();
  const sendEnabled = useSendEnabled(target !== null);
  const plants = usePlantSettings(target !== null);
  const [plantsOpen, setPlantsOpen] = useState(false);

  if (target === null) return null;

  return (
    <>
      <HubActions target={target}>
        {plants.data?.items.map((plant) => (
          <span
            key={plant.plantId}
            className="erp-link-state"
            data-on={plant.receiveEnabled && plant.sendEnabled ? 'true' : 'false'}
          >
            {plantStateText(plant)}
          </span>
        ))}
        {sendEnabled !== null && (
          <span className="erp-link-state" data-on={sendEnabled ? 'true' : 'false'}>
            {sendEnabled ? t.chips.sendOn : t.chips.sendOff}
          </span>
        )}
        {canEditPlants && (
          <Button
            className="erp-plant-open"
            variant="outlined"
            size="sm"
            onClick={() => {
              setPlantsOpen(true);
            }}
          >
            {t.plants.open}
          </Button>
        )}
      </HubActions>
      {plantsOpen && (
        <PlantSettingsDialog
          onClose={() => {
            setPlantsOpen(false);
          }}
        />
      )}
    </>
  );
};
