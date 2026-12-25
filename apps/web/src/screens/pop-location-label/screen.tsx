import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLocationLabel } from './pc-screen';
import { TouchLocationLabel } from './touch-screen';

export const PopLocationLabelScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcLocationLabel /> : <TouchLocationLabel />;
};
