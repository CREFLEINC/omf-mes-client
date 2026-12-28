import { AlertBanner, Button, Dialog, Icon, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import { expandTargets } from './decision-lots';
import { apiErrorText } from './error-text';
import { useIssueReasonCodes, useIssueTypeCodes, useItemNames, useUomLookup } from './lookups';
import {
  useDisposalBatchRequest,
  useDisposalRequestMutation,
  type DisposalBatchItem,
  type DisposalBatchOutcome,
} from './mutations';
import { resolvePlacements, type PlacementResult } from './placement';
import {
  useApprovalRoute,
  useDecisionLots,
  useDisposalPartners,
  useDisposalTargets,
  useLotPlacements,
} from './queries';
import {
  EMPTY_DRAFT,
  confirmSummary,
  requestLockReason,
  toApprovalRequestCreate,
  toGoodsIssueCreate,
  type DisposalDraft,
} from './request-draft';
import { RequestPane } from './request-pane';
import { SubmitConfirmDialog } from './submit-confirm-dialog';
import { TargetList } from './target-list';
import { quotedReason, type DisposalTarget } from './types';

const t = messages.productDisposalRequest;

const isAlreadyRequested = (error: ApiError | null): boolean =>
  error !== null && error.kind === 'conflict' && error.code === 'DISPOSAL_ALREADY_REQUESTED';

const failureText = (outcome: DisposalBatchOutcome): string => {
  if (outcome.kind === 'done') return '';
  if (outcome.kind === 'submitFailed') return t.batch.submitFailed(outcome.goodsIssueNo);
  const { error } = outcome;
  if (isAlreadyRequested(error)) return t.errors.alreadyRequested;
  return apiErrorText(error, t.batch.createFailed);
};

export interface DisposalRequestDialogProps {
  open: boolean;
  itemTypeCodes?: readonly string[];
  decisionId?: number | null;
  lotId?: number | null;
  onClose: () => void;
  onDone: () => void;
  onChanged?: () => void;
}

export const DisposalRequestDialog = ({
  open,
  itemTypeCodes,
  decisionId = null,
  lotId = null,
  onClose,
  onDone,
  onChanged,
}: DisposalRequestDialogProps) => {
  const toast = useToast();
  const [selected, setSelected] = useState<number[]>([]);
  const [draft, setDraft] = useState<DisposalDraft>(EMPTY_DRAFT);
  const [showError, setShowError] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isReasonTouched, setIsReasonTouched] = useState(false);

  const list = useDisposalTargets(1, itemTypeCodes, decisionId === null ? null : lotId, open);
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const items = useItemNames(rows.map((row) => row.itemId));
  const uoms = useUomLookup();
  const partners = useDisposalPartners();
  const issueTypes = useIssueTypeCodes();
  const issueReasons = useIssueReasonCodes();
  const route = useApprovalRoute();

  useEffect(() => {
    if (!open) return;
    setSelected(decisionId === null ? [] : [decisionId]);
    setDraft(EMPTY_DRAFT);
    setShowError(false);
    setIsConfirming(false);
    setIsReasonTouched(false);
  }, [open, decisionId]);

  const hasNoPartner = partners.isSuccess && partners.data.length === 0;
  useEffect(() => {
    if (!open || !hasNoPartner || draft.isSelfDisposal) return;
    setDraft((current) => ({ ...current, isSelfDisposal: true, partnerId: '' }));
  }, [open, hasNoPartner, draft.isSelfDisposal]);

  const targets = useMemo(
    () => rows.filter((row) => selected.includes(row.dispositionDecisionId)),
    [rows, selected],
  );

  useEffect(() => {
    if (isReasonTouched) return;
    setDraft((current) => ({ ...current, reason: quotedReason(targets) }));
  }, [targets, isReasonTouched]);

  useEffect(() => {
    if (list.data === undefined) return;
    const present = new Set(rows.map((row) => row.dispositionDecisionId));
    setSelected((current) => current.filter((id) => present.has(id)));
  }, [rows, list.data]);

  const bundleIds = targets
    .filter((target) => target.lotId === null)
    .map((target) => target.nonconformanceId);
  const decisionLots = useDecisionLots(bundleIds);
  const lotIds = [
    ...new Set([
      ...targets.map((target) => target.lotId).filter((id): id is number => id !== null),
      ...bundleIds.flatMap((id) => {
        const query = decisionLots.lotsOf(id);
        return query.kind === 'loaded' ? query.lots.map((lot) => lot.lotId) : [];
      }),
    ]),
  ];
  const placements = useLotPlacements(lotIds);

  /** 판정을 LOT 줄로 펴고 그 LOT 들의 자리를 찾는다. */
  const resolveLines = (
    of: readonly DisposalTarget[],
  ): { lines: readonly DisposalTarget[]; placement: PlacementResult } => {
    const expanded = expandTargets(of, decisionLots.lotsOf, placements.entriesOf);
    return expanded.kind === 'blocked'
      ? { lines: of, placement: expanded }
      : {
          lines: expanded.targets,
          placement: resolvePlacements(expanded.targets, placements.entriesOf),
        };
  };
  const { lines, placement } = resolveLines(targets);

  const write = useDisposalRequestMutation({
    onSuccess: () => {
      setSelected([]);
      setDraft(EMPTY_DRAFT);
      setShowError(false);
      setIsReasonTouched(false);
      toast.show({ variant: 'success', description: t.request.submitted });
      void list.refetch();
      onDone();
    },
  });

  const isBatch = decisionId === null;
  const batch = useDisposalBatchRequest();
  const batchFailures = (batch.outcomes ?? []).filter((outcome) => outcome.kind !== 'done');
  const batchDone = (batch.outcomes ?? []).length - batchFailures.length;

  useEffect(() => {
    if (isAlreadyRequested(write.error)) void list.refetch();
  }, [write.error]);

  const gate = { targets, draft, route, isSaving: write.isSaving || batch.isRunning };
  const submitLock =
    requestLockReason(gate) ?? (placement.kind === 'blocked' ? placement.reason : undefined);

  const qtyText = confirmSummary(lines);

  const submitRequest = (): void => {
    if (placement.kind !== 'resolved') return;

    const issue = toGoodsIssueCreate({ ...gate, targets: lines, placement });
    const approval = toApprovalRequestCreate(draft);

    if (issue === null || approval === null) return;

    if (!isBatch) {
      write.write({ issue, approval });
      return;
    }

    const items: DisposalBatchItem[] = [];
    for (const target of targets) {
      const { lines: own, placement: seat } = resolveLines([target]);
      const one =
        seat.kind === 'resolved'
          ? toGoodsIssueCreate({ ...gate, isSaving: false, targets: own, placement: seat })
          : null;
      if (one === null) return;
      items.push({
        decisionId: target.dispositionDecisionId,
        label: target.lotNo ?? target.nonconformanceNo ?? String(target.dispositionDecisionId),
        payload: { issue: one, approval },
      });
    }

    setIsReasonTouched(true);
    void batch.run(items).then((results) => {
      void list.refetch();
      const failed = results.filter((outcome) => outcome.kind !== 'done');
      if (failed.length === 0) {
        setSelected([]);
        setDraft(EMPTY_DRAFT);
        setShowError(false);
        setIsReasonTouched(false);
        batch.reset();
        toast.show({ variant: 'success', description: t.batch.allDone(results.length) });
        onDone();
        return;
      }
      setSelected(
        failed
          .filter((outcome) => outcome.kind === 'createFailed')
          .map((outcome) => outcome.decisionId),
      );
      onChanged?.();
    });
  };

  const close = (): void => {
    if (write.isSaving || batch.isRunning) return;
    write.reset();
    onClose();
  };

  const refetchPlacements = (): void => {
    decisionLots.refetch();
    placements.refetch();
  };

  const fixedTargetMissing = decisionId !== null && list.data !== undefined && targets.length === 0;

  return (
    <>
      <Dialog
        className="dialog-icon-send"
        size="lg"
        open={open && !isConfirming}
        onClose={close}
        title={t.panes.request}
        closeOnBackdropClick={false}
        footer={
          <>
            {/* 요청하면 되돌릴 수 없다는 주의 — 닫기 왼쪽에 글 길이만큼(사용자 지시 2026-12-02). */}
            <p
              className="iqc-inspection-action-note disposal-request-no-undo"
              data-tone="warning"
              role="note"
            >
              <Icon name="warning" size={16} aria-hidden />
              {t.request.noUndo}
            </p>
            <Button variant="outlined" disabled={write.isSaving || batch.isRunning} onClick={close}>
              {t.request.close}
            </Button>
            <Button
              disabled={submitLock !== undefined}
              onClick={() => {
                setShowError(true);
                if (decisionId === null) setIsConfirming(true);
                else submitRequest();
              }}
            >
              {t.request.submit}
            </Button>
          </>
        }
      >
        {decisionId === null ? (
          <>
            <h3>
              <span className="info-label">
                {t.panes.targets}
                <InfoTip text={t.targets.judgmentRequired} />
              </span>
            </h3>
            <TargetList
              rows={rows}
              selected={selected}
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
                    {t.targets.loadFailed}
                  </AlertBanner>
                ) : null
              }
              items={items}
              uoms={uoms}
              onToggle={(id) =>
                setSelected((current) =>
                  current.includes(id) ? current.filter((one) => one !== id) : [...current, id],
                )
              }
              onToggleAll={() =>
                setSelected((current) =>
                  current.length > 0 ? [] : rows.map((row) => row.dispositionDecisionId),
                )
              }
            />
          </>
        ) : (
          fixedTargetMissing && <AlertBanner variant="info">{t.request.notPending}</AlertBanner>
        )}
        {decisionId === null && (
          <p className="field-note">{t.targets.selected(targets.length, qtyText)}</p>
        )}

        <RequestPane
          draft={draft}
          showError={showError}
          route={route}
          qtyText={qtyText}
          partners={partners.data ?? []}
          isPartnersError={partners.isError}
          hasNoPartner={hasNoPartner}
          issueTypes={issueTypes}
          issueReasons={issueReasons}
          fieldErrors={write.fieldErrors}
          onChange={(patch) => {
            if (patch.reason !== undefined) setIsReasonTouched(true);
            setDraft((current) => ({ ...current, ...patch }));

            for (const field of Object.keys(patch)) write.clearFieldError(field);
            if (patch.issueReasonCode !== undefined) write.clearFieldError('reasonCode');
          }}
        />

        {batch.outcomes !== null && batchFailures.length > 0 && (
          <div className="banner-slot">
            <AlertBanner
              variant="error"
              title={t.batch.summary(batchDone, batchFailures.length)}
              action={
                batchFailures.some((outcome) => outcome.kind === 'createFailed') &&
                submitLock === undefined ? (
                  <Button variant="outlined" size="sm" onClick={submitRequest}>
                    {t.batch.retryFailed}
                  </Button>
                ) : undefined
              }
            >
              <p>{t.batch.failedTitle}</p>
              <ul>
                {batchFailures.map((outcome) => (
                  <li key={outcome.decisionId}>{`${outcome.label} — ${failureText(outcome)}`}</li>
                ))}
              </ul>
            </AlertBanner>
          </div>
        )}
        {batch.isRunning && (
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {t.batch.running}
          </p>
        )}
        {isAlreadyRequested(write.error) ? (
          <div className="banner-slot">
            <AlertBanner variant="error">{t.errors.alreadyRequested}</AlertBanner>
          </div>
        ) : (
          <SaveErrorBanner error={write.error} onReload={() => void list.refetch()} />
        )}
        {requestLockReason(gate) === undefined && placement.kind === 'blocked' && (
          <div className="banner-slot">
            <AlertBanner
              variant={placement.isRetryable === true ? 'error' : 'info'}
              action={
                placement.isRetryable === true ? (
                  <Button variant="outlined" size="sm" onClick={refetchPlacements}>
                    {messages.common.retry}
                  </Button>
                ) : undefined
              }
            >
              {placement.reason}
            </AlertBanner>
          </div>
        )}
      </Dialog>
      {open && isConfirming && (
        <SubmitConfirmDialog
          count={targets.length}
          qtyText={qtyText}
          onClose={() => setIsConfirming(false)}
          onConfirm={() => {
            setIsConfirming(false);
            submitRequest();
          }}
        />
      )}
    </>
  );
};
