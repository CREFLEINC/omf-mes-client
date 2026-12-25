import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcMaterialLotLabel } from './pc-screen';
import { TouchMaterialLotLabel } from './touch-screen';

export const PopMaterialLotLabelScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcMaterialLotLabel /> : <TouchMaterialLotLabel />;
};
