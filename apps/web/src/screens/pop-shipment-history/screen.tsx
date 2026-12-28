import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PcShipmentHistory } from './pc-screen';
import { TouchShipmentHistory } from './touch-screen';

export const PopShipmentHistoryScreen = () => {
  const { warehouseId } = usePopIdentity();

  return usePopViewMode(warehouseId) === 'pc' ? <PcShipmentHistory /> : <TouchShipmentHistory />;
};
