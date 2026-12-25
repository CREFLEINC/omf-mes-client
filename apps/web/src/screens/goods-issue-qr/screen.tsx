import { usePopIdentity } from '../../patterns/pop-identity';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcGoodsIssueLabel } from './pc-screen';
import { TouchGoodsIssueLabel } from './touch-screen';

export const GoodsIssueQrScreen = () => {
  const { warehouseId } = usePopIdentity();

  return popViewMode(warehouseId) === 'pc' ? <PcGoodsIssueLabel /> : <TouchGoodsIssueLabel />;
};
