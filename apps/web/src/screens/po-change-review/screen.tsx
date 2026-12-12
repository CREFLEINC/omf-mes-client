import { AlertBanner, Breadcrumb, Button, Chip, PageHeader, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { SaveErrorBanner } from '../../patterns/master';
import { ScreenHeader } from '../../patterns/screen-header';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import {
  adjustmentErrors,
  decisionLockReason,
  decisionWarnings,
  EMPTY_DECISION,
  toAcknowledgeBody,
  type DecisionDraft,
} from './decision';
import { useUomLookup, useWorkOrderStatusName } from './lookups';
import { useAcknowledgeMutation } from './mutations';
import { DecisionPane, DiffPane, NotificationList, WorkOrderPane } from './panes';
import { useAffectedWorkOrders, useChangeNotifications, useProductionOrderDetail } from './queries';

const t = messages.poChangeReview;

export const PoChangeReviewScreen = () => {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState<DecisionDraft>(EMPTY_DECISION);
  const [showError, setShowError] = useState(false);
  const deselectConfirm = useDeselectConfirm();
  const hasDraftInput =
    draft.decision !== null ||
    draft.reason !== '' ||
    Object.values(draft.adjustments).some((value) => value !== '');

  const list = useChangeNotifications();
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const uoms = useUomLookup();
  const statusNameOf = useWorkOrderStatusName();
  const detail = useProductionOrderDetail(selectedId);
  const workOrders = useAffectedWorkOrders(selectedId);

  const selected = rows.find((row) => row.productionOrderId === selectedId) ?? null;

  useEffect(() => {
    if (selectedId === null) return;
    if (!rows.some((row) => row.productionOrderId === selectedId)) setSelectedId(null);
  }, [rows, selectedId]);

  useEffect(() => {
    setDraft(EMPTY_DECISION);
    setShowError(false);
  }, [selectedId]);

  const write = useAcknowledgeMutation({
    productionOrderId: selectedId,
    onSuccess: () => {
      setSelectedId(null);
      setDraft(EMPTY_DECISION);
      setShowError(false);
      toast.show({ variant: 'success', description: t.decision.submitted });
      void list.refetch();
    },
  });

  const affected = workOrders.data ?? [];
  const gate = { selected, draft, workOrders: affected, isSaving: write.isSaving };
  const lock = decisionLockReason(gate);
  const warnings = decisionWarnings(draft, affected, selected?.orderQty ?? null);
  const adjustmentErrorMap = adjustmentErrors(draft, affected);
  const unacknowledged = rows.filter((row) => row.acknowledgedAt === null).length;

  const isConflict = write.error?.kind === 'conflict';

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
        actions={<Chip status="warning">{t.header.unacknowledged(unacknowledged)}</Chip>}
      />

      <ListDetailWorkspace
        storageKey="omf-mes:po-change-review"
        initialRatio={0.5}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data === undefined ? undefined : rows.length,
          className: 'po-change-review-pane',
          content: (
            <NotificationList
              rows={rows}
              selectedId={selectedId}
              isLoading={list.isPending}
              error={
                list.isError ? (
                  <AlertBanner
                    variant="error"
                    action={
                      <Button variant="outlined" size="sm" onClick={() => void list.refetch()}>
                        {messages.common.retry}
                      </Button>
                    }
                  >
                    {t.list.loadFailed}
                  </AlertBanner>
                ) : null
              }
              onSelect={(id) => {
                if (id === selectedId) {
                  deselectConfirm.request(hasDraftInput, () => {
                    write.reset();
                    setSelectedId(null);
                  });
                  return;
                }
                write.reset();
                setSelectedId(id);
              }}
            />
          ),
        }}
        detail={{
          label: t.title,
          bare: true,
          content: (
            <>
              <DiffPane selected={selected} uoms={uoms} />

              <WorkOrderPane
                rows={affected}
                isLoading={workOrders.isPending && selectedId !== null}
                isError={workOrders.isError}
                hasSelection={selectedId !== null}
                statusNameOf={statusNameOf}
                overProduced={warnings.overProduced}
                changedQty={selected?.orderQty ?? null}
                showAdjustments={draft.decision === 'APPLY'}
                adjustments={draft.adjustments}
                adjustmentErrors={adjustmentErrorMap}
                onChangeAdjustment={(workOrderId, value) =>
                  setDraft((current) => ({
                    ...current,
                    adjustments: { ...current.adjustments, [String(workOrderId)]: value },
                  }))
                }
              />

              <DecisionPane
                draft={draft}
                showError={showError}
                warnings={warnings}
                blockedNote={lock === t.lock.noChange ? lock : undefined}
                onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
                footer={
                  <>
                    {isConflict ? (
                      <div className="banner-slot">
                        <AlertBanner
                          variant="error"
                          title={t.conflict.title}
                          action={
                            <Button
                              variant="outlined"
                              size="sm"
                              onClick={() => {
                                write.reset();
                                setSelectedId(null);
                                void list.refetch();
                              }}
                            >
                              {t.conflict.reload}
                            </Button>
                          }
                        >
                          {t.conflict.description}
                        </AlertBanner>
                      </div>
                    ) : (
                      <SaveErrorBanner error={write.error} onReload={() => void list.refetch()} />
                    )}
                    <div className="form-actions">
                      <Button
                        disabled={lock !== undefined || detail.isPending}
                        onClick={() => {
                          setShowError(true);
                          const body = toAcknowledgeBody(gate);
                          if (body === null) return;
                          write.write(body);
                        }}
                      >
                        {t.decision.submit}
                      </Button>
                    </div>
                  </>
                }
              />
            </>
          ),
        }}
      />

      {deselectConfirm.dialog}
    </>
  );
};
