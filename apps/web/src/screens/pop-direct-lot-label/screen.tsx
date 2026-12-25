import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcDirectLotLabel } from './pc-screen';
import { TouchDirectLotLabel } from './touch-screen';

export const PopDirectLotLabelScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcDirectLotLabel /> : <TouchDirectLotLabel />;
};
