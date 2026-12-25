import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLabelPrint } from '../pop-label-print/pc-screen';
import { TouchDirectLotLabel } from './touch-screen';

export const PopDirectLotLabelScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? (
    <PcLabelPrint initialKind="direct" />
  ) : (
    <TouchDirectLotLabel />
  );
};
