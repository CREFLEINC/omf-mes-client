import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcLabelPrint } from '../pop-label-print/pc-screen';
import { TouchGoodsIssueLabel } from './touch-screen';

export const GoodsIssueQrScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcLabelPrint /> : <TouchGoodsIssueLabel />;
};
