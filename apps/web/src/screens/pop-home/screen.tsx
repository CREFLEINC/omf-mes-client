import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopViewMode } from '../../patterns/pop-view-mode';
import { PcEntry } from './pc-screen';
import { TouchHome } from './touch-screen';

export const PopHomeScreen = () => {
  const { warehouseId } = usePopIdentity();

  return usePopViewMode(warehouseId) === 'pc' ? <PcEntry /> : <TouchHome />;
};
