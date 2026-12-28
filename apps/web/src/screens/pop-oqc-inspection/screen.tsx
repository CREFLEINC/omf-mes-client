import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PcOqcInspection } from './pc-screen';
import { TouchOqcInspection } from './touch-screen';

export const PopOqcInspectionScreen = () => {
  const { warehouseId } = usePopIdentity();

  return usePopViewMode(warehouseId) === 'pc' ? <PcOqcInspection /> : <TouchOqcInspection />;
};
