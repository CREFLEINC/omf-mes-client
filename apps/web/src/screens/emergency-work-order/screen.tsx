import { AlertBanner, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { ExpansionPane } from './expansion-pane';
import { issueRoutingOperationId, type LoadState, resolveExpansion } from './expansion';
import { FixedTermsPane } from './fixed-terms';
import { useHandoverRelease } from './handover';
import { HandoverPane } from './handover-pane';
import { EMPTY_ISSUE_FORM, isIssueInputComplete, validateIssueForm } from './issue-form';
import { IssueFormPane } from './issue-form-pane';
import { IssueAction, IssueActionButtons } from './issue-action';
import { toIssueLock } from './issue-lock';
import { ItemPicker } from './item-picker';
import { useIssueEmergencyWorkOrder } from './mutations';
import { useItemBoms, useItemRoutings, useRoutingOperations } from './queries';
import type { Bom, Routing, RoutingOperation, SelectedItem } from './types';
import { useUnreleasedEmergencyWorkOrders } from './unreleased';
import { useUomLookup } from './uom-lookup';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';

const toLoadState = <TItem,>(
  query: { isPending: boolean; isError: boolean; data?: { items: TItem[] } },
  enabled: boolean,
): LoadState<TItem[]> => ({
  isLoading: enabled && query.isPending,
  isError: query.isError,
  value: query.data?.items,
});

export interface EmergencyWorkOrderScreenProps {
  typeCode?: string;
  isPlanlessIssueOpen?: boolean;
}

const IS_PLANLESS_ISSUE_OPEN = false;

export const EmergencyWorkOrderScreen = ({
  typeCode = EMERGENCY_WORK_ORDER_TYPE_CODE,
  isPlanlessIssueOpen = IS_PLANLESS_ISSUE_OPEN,
}: EmergencyWorkOrderScreenProps) => {
  const t = messages.emergencyWorkOrder;
  const [item, setItem] = useState<SelectedItem | null>(null);
  const [form, setForm] = useState(EMPTY_ISSUE_FORM);
  const [routingId, setRoutingId] = useState<number | null>(null);

  const itemId = item?.itemId ?? null;
  const boms = useItemBoms(itemId);
  const routings = useItemRoutings(itemId);
  const operations = useRoutingOperations(routingId);
  const uoms = useUomLookup();
  const issue = useIssueEmergencyWorkOrder();
  const unreleased = useUnreleasedEmergencyWorkOrders();
  const handover = useHandoverRelease();

  const handoverRows = (unreleased.data?.items ?? []).filter(
    (workOrder) => workOrder.workOrderId !== issue.pending?.workOrderId,
  );

  const expansion = resolveExpansion({
    itemId,
    boms: toLoadState<Bom>(boms, itemId !== null),
    routings: toLoadState<Routing>(routings, itemId !== null),
    selectedRoutingId: routingId,
    operations: toLoadState<RoutingOperation>(operations, routingId !== null),
  });

  const soleRoutingId =
    expansion.kind === 'needsRevision' && expansion.routings.length === 1
      ? (expansion.routings[0]?.routingId ?? null)
      : null;

  useEffect(() => {
    if (soleRoutingId !== null) setRoutingId(soleRoutingId);
  }, [soleRoutingId]);

  const lock = toIssueLock({
    isIssuing: issue.isIssuing,
    pending: issue.pending,
    issueError: issue.error,
    isCreateUncertain: issue.isCreateUncertain,
    expansion,
    isInputComplete: isIssueInputComplete(form),
    typeCode,
    isPlanlessIssueOpen,
  });

  const selectItem = (next: SelectedItem | null): void => {
    setItem(next);
    setRoutingId(null);
    setForm({ ...form, itemId: next === null ? '' : String(next.itemId) });
  };

  if (!isPlanlessIssueOpen) {
    return (
      <>
        <PageHeader title={t.title} />

        <div className="emergency-work-order-workspace">
          <div className="banner-slot">
            <AlertBanner variant="info">{t.lock.notOpenYet}</AlertBanner>
          </div>

          <HandoverPane
            workOrders={handoverRows}
            total={unreleased.data?.page.total}
            isError={unreleased.isError}
            releasingId={handover.releasingId}
            releasedNo={handover.releasedNo}
            failure={handover.failure}
            uomLabel={(uomId) => uoms.labelOf(uomId)}
            onRelease={handover.release}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.title} />

      <div className="emergency-work-order-workspace">
        <FixedTermsPane />

        <HandoverPane
          workOrders={handoverRows}
          total={unreleased.data?.page.total}
          isError={unreleased.isError}
          releasingId={handover.releasingId}
          releasedNo={handover.releasedNo}
          failure={handover.failure}
          uomLabel={(uomId) => uoms.labelOf(uomId)}
          onRelease={handover.release}
        />

        <div className="emergency-work-order-composer">
          <div className="emergency-work-order-inputs">
            <ItemPicker selected={item} onSelect={selectItem} />

            <IssueFormPane
              value={form}
              errors={validateIssueForm(form)}
              item={item}
              uomLabel={uoms.labelOf(item?.baseUomId)}
              action={
                <IssueActionButtons
                  lock={lock}
                  onRetryRelease={issue.retryRelease}
                  onIssue={() => {
                    issue.issue({
                      form,
                      item: item ?? { itemId: 0, itemCode: '', itemName: '', baseUomId: 0 },
                      routingOperationId: issueRoutingOperationId(expansion),
                      typeCode,
                    });
                  }}
                />
              }
              onChange={setForm}
            />
          </div>

          <ExpansionPane
            state={expansion}
            orderQtyText={form.orderQty}
            uomLabel={
              item === null ||
              uoms.labelOf(item.baseUomId) === messages.emergencyWorkOrder.uomUnknown
                ? ''
                : uoms.labelOf(item.baseUomId)
            }
            selectedRoutingId={routingId}
            onSelectRouting={setRoutingId}
          />

          <IssueAction
            lock={lock}
            releasedNo={issue.releasedNo}
            pending={issue.pending}
            error={issue.error}
          />
        </div>
      </div>
    </>
  );
};
