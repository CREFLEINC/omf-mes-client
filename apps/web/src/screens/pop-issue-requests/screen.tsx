import { usePopIdentity } from '../../patterns/pop-identity';
import { PcIssueRequests } from './pc-screen';

export const PopIssueRequestsScreen = () => {
  const { warehouseId = null } = usePopIdentity();

  return <PcIssueRequests key={warehouseId} warehouseId={warehouseId} />;
};
