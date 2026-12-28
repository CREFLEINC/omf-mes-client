import { usePopIdentity } from '../../patterns/pop-identity';
import { PcIssueRequests } from './pc-screen';

export const PopIssueRequestsScreen = () => {
  const { warehouseId = null, warehouses = [] } = usePopIdentity();
  const isProductionWarehouse = warehouses.some(
    (each) => each.warehouseId === warehouseId && each.warehouseTypeCode === 'PRODUCTION',
  );

  return (
    <PcIssueRequests
      key={`${String(warehouseId)}|${String(isProductionWarehouse)}`}
      warehouseId={warehouseId}
      isProductionWarehouse={isProductionWarehouse}
    />
  );
};
