import { useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { RegisterDialog } from './register-dialog';
import './screen.css';

const t = messages.stockDirectRegistration;

const positiveInteger = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
};

export const StockDirectRegistrationCreateDialog = ({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => void;
}) => {
  const masterPlant = useMasterDataPlant();
  const plantId = positiveInteger(masterPlant.plantId);
  const plantsLookup = usePlantsAndOaCodes();
  const plantName =
    plantsLookup.data?.plants.find((plant) => plant.plantId === plantId)?.plantName ?? '—';
  const toast = useToast();

  return (
    <RegisterDialog
      mode={{ kind: 'create' }}
      plantId={plantId}
      plantName={plantName}
      onClose={onClose}
      onDone={() => {
        toast.show({ variant: 'success', description: t.toast.created });
        onDone();
      }}
    />
  );
};
