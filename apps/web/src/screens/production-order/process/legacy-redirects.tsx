import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Navigate, useSearchParams } from 'react-router';

import { useProductionPlanDetail } from '../../production-plan/queries';
import { useProductionOrderDetail } from '../queries';
import { processPath } from '../worklist-filters';

const WORKLIST = '/production/production-orders';

const readId = (value: string | null): number | null =>
  value !== null && /^[1-9]\d*$/.test(value) ? Number(value) : null;

const Loading = () => (
  <div role="status" aria-label={messages.erpWorkOrderFlow.process.loading}>
    <SkeletonText lines={3} />
  </div>
);

const ToOrder = ({ productionOrderId }: { productionOrderId: number | null }) => {
  const order = useProductionOrderDetail(productionOrderId);
  if (productionOrderId === null || order.isError) return <Navigate to={WORKLIST} replace />;
  if (order.data === undefined) return <Loading />;
  return <Navigate to={processPath(order.data.productionOrderNo)} replace />;
};

export const LegacyPlanRedirect = () => {
  const [params] = useSearchParams();
  return <ToOrder productionOrderId={readId(params.get('productionOrderId'))} />;
};

export const LegacyAssignmentRedirect = () => {
  const [params] = useSearchParams();
  const planId = readId(params.get('productionPlanId'));
  const plan = useProductionPlanDetail(planId);
  if (planId === null || plan.isError) return <Navigate to={WORKLIST} replace />;
  if (plan.data === undefined) return <Loading />;
  return <ToOrder productionOrderId={plan.data.productionOrderId} />;
};

export const LegacyReleaseRedirect = () => (
  <Navigate to={`${WORKLIST}?state=RELEASE_PENDING`} replace />
);
