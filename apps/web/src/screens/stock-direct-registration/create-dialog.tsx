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

/**
 * 현황 관리의 [재고 직접 등록](omf-all-around#400) — 없앤 「재고 직접 등록」 탭의 [직접 등록] 창을 바로 연다.
 * 공장은 탭이던 때와 같이 위 줄에서 고른 사업부의 공장이다. 처리 이력 목록은 화면에 두지 않는다(사용자 지시 2026-12-03) —
 * 결재는 결재함에서 한다.
 */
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
