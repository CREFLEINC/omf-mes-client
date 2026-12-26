import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcToolLabel } from './pc-screen';
import { TouchToolLabel } from './touch-screen';

export const PopToolLabelScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcToolLabel /> : <TouchToolLabel />;
};
