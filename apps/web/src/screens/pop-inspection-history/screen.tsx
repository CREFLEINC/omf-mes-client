import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PcInspectionHistory } from './pc-screen';
import { TouchInspectionHistory } from './touch-screen';

export const PopInspectionHistoryScreen = () => {
  const { warehouseId } = usePopIdentity();

  return usePopViewMode(warehouseId) === 'pc' ? (
    <PcInspectionHistory />
  ) : (
    <TouchInspectionHistory />
  );
};
