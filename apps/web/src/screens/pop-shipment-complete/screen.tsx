import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PcShipmentComplete } from './pc-screen';
import { TouchShipmentComplete } from './touch-screen';

export const PopShipmentCompleteScreen = () => {
  const { warehouseId } = usePopIdentity();

  return usePopViewMode(warehouseId) === 'pc' ? <PcShipmentComplete /> : <TouchShipmentComplete />;
};
