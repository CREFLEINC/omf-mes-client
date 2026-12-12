import { AlertBanner, Breadcrumb, Button, PageHeader, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { SaveErrorBanner } from '../../patterns/master';
import { LoadingInfoPane } from './loading-info-pane';
import {
  resolveWarehouse,
  resolvedWarehouseId,
  toWarehouseOptions,
  useActiveWarehouses,
  useDividedWarehouses,
  useItemNames,
  useUomLookup,
} from './lookups';
import { LotPane } from './lot-pane';
import { lotReleaseState } from './lot-release';
import { useExpeditedShipmentMutation } from './mutations';
import { OutcomePane } from './outcome-pane';
import { defaultPeriod, isUsablePeriod, type Period } from './period';
import {
  targetsForItem,
  useProductionLotCandidates,
  useShipmentRequestTarget,
  useShipmentRequestTargets,
} from './queries';
import { formatQty, quantityError } from './quantity';
import { ReasonPane } from './reason-pane';
import {
  EMPTY_DRAFT,
  quantityLimitsOf,
  reasonError,
  submitLockReason,
  targetLineOf,
  toShipmentCreateBody,
  type ExpeditedShipmentDraft,
  type ShipmentCreateBody,
  type SubmissionInput,
} from './submission';
import { SubmitConfirmDialog } from './submit-confirm-dialog';
import { TargetPane } from './target-pane';

const t = messages.expeditedShipment;

export interface ExpeditedShipmentScreenProps {
  today?: Date;
  inspectionPendingCode?: string;
}

export const ExpeditedShipmentScreen = ({
  today,
  inspectionPendingCode,
}: ExpeditedShipmentScreenProps = {}) => {
  const toast = useToast();
  const baseDate = useMemo(() => today ?? new Date(), [today]);

  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<number | null>(null);
  const [period, setPeriod] = useState<Period>(() => defaultPeriod(baseDate));
  const [draft, setDraft] = useState<ExpeditedShipmentDraft>(EMPTY_DRAFT);
  const [chosenWarehouseId, setChosenWarehouseId] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState<ShipmentCreateBody | null>(null);

  const uoms = useUomLookup();
  const lotQuery = useProductionLotCandidates();
  const lots = lotQuery.data?.items ?? [];

  const items = useItemNames(lots.map((lot) => lot.itemId));
  const selectedLot = lots.find((lot) => lot.lotId === selectedLotId) ?? null;
  const release = lotReleaseState(selectedLot, inspectionPendingCode);

  const targetQuery = useShipmentRequestTargets(period);
  const visibleTargets = targetsForItem(targetQuery.data?.items ?? [], selectedLot?.itemId ?? null);
  const targetDetail = useShipmentRequestTarget(selectedTargetId);

  const warehouseQuery = useActiveWarehouses();
  const dividedWarehouseQuery = useDividedWarehouses();
  const inCurrentPlant = useCurrentPlantFilter();
  const warehouse = resolveWarehouse(
    warehouseQuery.data === undefined || dividedWarehouseQuery.data === undefined
      ? undefined
      : toWarehouseOptions(
          warehouseQuery.data.items.filter((item) => inCurrentPlant(item.plantId)),
          dividedWarehouseQuery.data.items,
        ),
    warehouseQuery.isPending || dividedWarehouseQuery.isPending,
    warehouseQuery.isError || dividedWarehouseQuery.isError,
  );
  const warehouseId = resolvedWarehouseId(warehouse, chosenWarehouseId);

  useEffect(() => {
    setSelectedTargetId(null);
    setDraft((current) => ({ ...current, qty: '' }));
    setShowErrors(false);
  }, [selectedLotId]);

  const input: SubmissionInput = {
    lot: selectedLot,
    release,
    target: targetDetail.data ?? null,
    warehouseId,
    draft,
    isSaving: false,
  };
  const line = targetLineOf(input);
  const limits = quantityLimitsOf(input);

  const write = useExpeditedShipmentMutation({
    onSuccess: () => {
      setConfirming(null);
      setSelectedLotId(null);
      setSelectedTargetId(null);
      setDraft(EMPTY_DRAFT);
      setShowErrors(false);
      toast.show({ variant: 'success', description: t.success });
      void lotQuery.refetch();
    },
  });

  const liveInput: SubmissionInput = { ...input, isSaving: write.isSaving };
  const lockReason = submitLockReason(liveInput);
  const confirmedLine = confirming?.lines[0];

  const closeConfirm = (): void => {
    setConfirming(null);
    write.reset();
  };

  const reloadAfterConflict = (): void => {
    closeConfirm();
    setSelectedLotId(null);
    setSelectedTargetId(null);
    void lotQuery.refetch();
  };

  return (
    <>
      <PageHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      <LotPane
        lots={lots}
        truncated={lotQuery.data?.truncated ?? false}
        isLoading={lotQuery.isPending}
        isError={lotQuery.isError}
        selected={selectedLot}
        release={release}
        items={items}
        uoms={uoms}
        onSelect={setSelectedLotId}
      />

      <TargetPane
        hasLot={selectedLot !== null}
        period={period}
        isPeriodUsable={isUsablePeriod(period)}
        targets={visibleTargets}
        truncated={targetQuery.data?.truncated ?? false}
        isLoading={targetQuery.isPending && isUsablePeriod(period)}
        isError={targetQuery.isError}
        selected={targetDetail.data ?? null}
        line={line}
        limits={limits}
        qty={draft.qty}
        qtyError={quantityError(draft.qty, limits)}
        showQtyError={showErrors}
        uoms={uoms}
        onChangePeriod={setPeriod}
        onSelect={setSelectedTargetId}
        onChangeQty={(qty) => setDraft((current) => ({ ...current, qty }))}
      />

      <LoadingInfoPane
        draft={draft.loading}
        warehouse={warehouse}
        chosenWarehouseId={chosenWarehouseId}
        onChange={(patch) =>
          setDraft((current) => ({ ...current, loading: { ...current.loading, ...patch } }))
        }
        onChangeWarehouse={setChosenWarehouseId}
      />

      <ReasonPane
        value={draft.reason}
        error={reasonError(draft.reason)}
        showError={showErrors}
        onChange={(reason) => setDraft((current) => ({ ...current, reason }))}
      />

      <OutcomePane />

      <section className="pane" aria-label={t.submit}>
        {lockReason !== undefined && (
          <div className="banner-slot">
            <AlertBanner variant="info">{lockReason}</AlertBanner>
          </div>
        )}
        <div className="form-actions">
          <Button
            disabled={lockReason !== undefined}
            onClick={() => {
              setShowErrors(true);
              const body = toShipmentCreateBody(liveInput, new Date());
              if (body === null) return;
              write.reset();
              setConfirming(body);
            }}
          >
            {t.submit}
          </Button>
        </div>
      </section>

      {confirming !== null &&
        confirmedLine !== undefined &&
        selectedLot !== null &&
        targetDetail.data !== undefined && (
          <SubmitConfirmDialog
            lotNo={selectedLot.lotNo}
            shipmentRequestNo={targetDetail.data.shipmentRequestNo}
            qty={formatQty(confirmedLine.shippedQty)}
            banner={<SaveErrorBanner error={write.error} onReload={reloadAfterConflict} />}
            isSubmitting={write.isSaving}
            onClose={closeConfirm}
            onConfirm={() => {
              if (write.isSaving) return;
              write.write(confirming);
            }}
          />
        )}
    </>
  );
};
