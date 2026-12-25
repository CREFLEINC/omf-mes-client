import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLabelHistory } from './pc-screen';
import { TouchLabelHistory } from './touch-screen';

export const PopLabelHistoryScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcLabelHistory /> : <TouchLabelHistory />;
};
