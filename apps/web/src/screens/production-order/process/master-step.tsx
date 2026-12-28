import { useId } from 'react';
import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { plantToday } from '../../../patterns/plant-time';
import { Select } from '../../../patterns/select';
import type { BomRevisionFact, RoutingRevisionFact } from '../../production-plan/reference-queries';
import { MasterDetails } from './master-details';

const t = messages.erpWorkOrderFlow.process.master;
const m = messages.erpWoMaster.master;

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
  bomOptions?: readonly BomRevisionFact[];
  onBomChange?: (value: string) => void;
  routingId: string;
  locked: boolean;
  statusNameOf: (code: string) => string;
  onRoutingChange: (value: string) => void;
  plantId?: number | null;
  quantity?: number | null;
  released?: boolean;
  itemId?: number;
}

export const MasterStep = ({
  boms,
  routings,
  bomId,
  bomOptions,
  onBomChange,
  routingId,
  locked,
  statusNameOf,
  onRoutingChange,
  plantId,
  quantity,
  released,
  itemId,
}: MasterStepProps) => {
  const bomSelectId = useId();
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
  const period = (from: string | null, to: string | null) =>
    t.effective(from ?? '', to ?? t.periodOpen);

  const selectedRouting = routings.items.find((item) => String(item.routingId) === routingId);
  return (
    <section className="erp-wo-master-workspace" aria-label={t.heading}>
      {bomOptions && !locked && (
        <div className="field-cell mes-order-bom">
          <label className="field-label" htmlFor={bomSelectId}>
            {m.bomRevision}
          </label>
          <Select
            id={bomSelectId}
            value={bomId || null}
            placeholder={m.bomPlaceholder}
            options={bomOptions.map((bom) => ({
              value: String(bom.bomId),
              label: m.bomOption(bom.bomCode, bom.bomVersion),
            }))}
            onChange={(value) => onBomChange?.(value)}
            disabled={bomOptions.length === 0}
          />
        </div>
      )}
      <MasterDetails
        bomId={bomId}
        manualBom={bomOptions !== undefined}
        routingId={routingId}
        locked={locked}
        itemId={selectedRouting?.itemId}
        orderItemId={itemId}
        options={routings.items.map((item) => ({
          value: String(item.routingId),
          label: t.revision(item.routingCode, item.routingVersion, statusNameOf(item.statusCode)),
          period: period(item.effectiveFrom, item.effectiveTo),
          isDefault: item.isDefault,
        }))}
        onRoutingChange={onRoutingChange}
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
