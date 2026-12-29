import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { plantToday } from '../../../patterns/plant-time';
import type { BomRevisionFact, RoutingRevisionFact } from '../../production-plan/reference-queries';
import { MasterDetails } from './master-details';

const t = messages.erpWorkOrderFlow.process.master;

export interface MasterStepProps {
  boms: {
    items: readonly BomRevisionFact[];
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
  };
  routings: {
    items: readonly RoutingRevisionFact[];
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
  };
  orderNo?: string;
  itemLabel?: string;
  bomId: string;
  routingId: string;
  locked: boolean;
  statusNameOf: (code: string) => string;
  plantId?: number | null;
  quantity?: number | null;
  released?: boolean;
  itemId?: number;
}

export const MasterStep = ({
  boms,
  routings,
  bomId,
  routingId,
  locked,
  statusNameOf,
  plantId,
  quantity,
  released,
  itemId,
}: MasterStepProps) => {
  if (boms.isLoading || routings.isLoading) return <SkeletonText lines={3} />;
  if (boms.isError || routings.isError) {
    return (
      <AlertBanner
        variant="error"
        title={messages.erpWorkOrderFlow.process.remaining.loadFailed}
        action={
          <Button
            size="sm"
            variant="outlined"
            onClick={() => {
              boms.refetch();
              routings.refetch();
            }}
          >
            {messages.common.retry}
          </Button>
        }
      />
    );
  }
  const selectedRouting = routings.items.find((item) => String(item.routingId) === routingId);
  return (
    <section className="erp-wo-master-workspace" aria-label={t.heading}>
      <MasterDetails
        bomId={bomId}
        routingId={routingId}
        locked={locked}
        itemId={selectedRouting?.itemId}
        orderItemId={itemId}
        options={routings.items.map((item) => ({
          value: String(item.routingId),
          label: t.revision(item.routingCode, item.routingVersion, statusNameOf(item.statusCode)),
        }))}
        plantId={plantId}
        quantity={quantity}
        released={released}
      />
    </section>
  );
};

export const automaticBomId = (items: readonly BomRevisionFact[]): number | null => {
  const today = plantToday();
  const defaults = items.filter(
    (item) =>
      item.isDefault &&
      item.statusCode === 'CONFIRMED' &&
      item.effectiveFrom <= today &&
      (item.effectiveTo == null || item.effectiveTo >= today),
  );
  return defaults.length === 1 ? (defaults[0]?.bomId ?? null) : null;
};

export const automaticRoutingId = (items: readonly RoutingRevisionFact[]): number | null => {
  if (items.length === 1) return items[0]?.routingId ?? null;
  const defaults = items.filter((item) => item.isDefault);
  return defaults.length === 1 ? (defaults[0]?.routingId ?? null) : null;
};

export const savedOrDefaultId = (
  savedId: number | null | undefined,
  usableIds: readonly number[] | undefined,
  defaultId: number | null,
): number | null => {
  if (savedId == null) return defaultId;
  return usableIds === undefined || usableIds.includes(savedId) ? savedId : defaultId;
};
