import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcStockInquiry } from './pc-screen';
import { TouchStockInquiry } from './touch-screen';

export const PopStockInquiryScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcStockInquiry /> : <TouchStockInquiry />;
};
