import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLotSplit } from './pc-screen';
import { TouchLotSplit } from './touch-screen';

export const ProductLotSplitScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcLotSplit /> : <TouchLotSplit />;
};
