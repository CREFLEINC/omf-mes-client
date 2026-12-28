import type {
  ApiError,
  ConcessionCreatedForward005,
  ConcessionCreateForward005,
  DispositionDecisionCreatedForward005,
} from '@omf-mes/api-client';
import { Chip, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { requireIfMatch, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { DecisionConfirmDialog, type DecisionConfirmRow } from './decision-confirm-dialog';
import {
  CONCESSION,
  EMPTY_DECISION_FORM,
  hasBlockingError,
  hasDecisionInput,
  SORT,
  toDecisionCreateBody,
  validateDecisionForm,
  type DecisionCreateBody,
  type DecisionFormValue,
} from './decision-form';
import { DecisionFormPane, typeLockLines } from './decision-form-pane';
import { DecisionHistory } from './decision-history';
import { toDecisionLock } from './decision-lock';
import { DetailSlot } from './detail-slot';
import {
  codeValueLabel,
  DISPOSITION_TYPE_CODES,
  dispositionOptionLock,
  dispositionTypeLabel,
  dispositionTypeOptions,
  isClosedNonconformance,
  isConcessionSelectable,
  needsReturnPlan,
  returnPlanLabel,
  selectableDispositionCodes,
  type DispositionOptionContext,
} from './disposition-codes';
import {
  useItemLookupFor,
  useNonconformanceStatusLookup,
  useSeverityLookup,
  useUomLookup,
} from './lookups';
import {
  dispositionKeys,
  nonconformanceDetailPath,
  useDispositionDecisions,
  useLotStatuses,
  useNonconformanceDetail,
  useOpenConcessionCount,
} from './queries';
import { toRemainingQty } from './remaining-qty';
import { lotNames, sumQty } from './sort-split-pane';
import {
  decisionUomIdOf,
  formatQty,
  removedLotCountOf,
  toDecisionRow,
  toDetailView,
} from './types';

interface DecisionWriteVariables {
  nonconformanceId: number;
  body: DecisionCreateBody;
}

interface PendingWriteTarget {
  nonconformanceId: number;
  nonconformanceNo: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const RESTATED_CONFLICT_CODES: readonly string[] = ['DISPOSITION_QTY_EXCEEDED', 'INVALID_STATE'];

const shownWriteError = (error: ApiError | null): ApiError | null =>
  error !== null &&
  error.kind === 'conflict' &&
  error.code !== undefined &&
  RESTATED_CONFLICT_CODES.includes(error.code)
    ? {
        kind: 'stateLocked',
        status: 409,
        errors: [{ scope: 'screen', code: error.code, message: error.message }],
      }
    : error;

export interface DispositionBoxProps {
  nonconformanceId: number | null;
  onOpenNonconformance?: (nonconformanceId: number) => void;
  emptyTitle?: string;
  dispositionTypeCodes?: readonly string[];
  today?: Date;
  refreshKeys?: readonly (readonly unknown[])[];
}

export const DispositionBox = ({
  nonconformanceId,
  onOpenNonconformance,
  emptyTitle,
  dispositionTypeCodes = DISPOSITION_TYPE_CODES,
  today,
  refreshKeys = [],
}: DispositionBoxProps) => {
  const t = messages.dispositionDecision;
  const [openedId, setOpenedId] = useState<number | null>(nonconformanceId);
  useEffect(() => setOpenedId(nonconformanceId), [nonconformanceId]);
  const selectedId = onOpenNonconformance === undefined ? openedId : nonconformanceId;
  const openNonconformance = (id: number): void => {
    if (onOpenNonconformance === undefined) setOpenedId(id);
    else onOpenNonconformance(id);
  };

  const severity = useSeverityLookup();
  const status = useNonconformanceStatusLookup();
  const detail = useNonconformanceDetail(selectedId);
  const decisions = useDispositionDecisions(selectedId);
  const openConcessions = useOpenConcessionCount(selectedId);
  const items = useItemLookupFor([detail.data?.itemId]);
  const uoms = useUomLookup();

  const detailError = detail.isError ? toApiError(detail.error) : null;
  const isDetailNotFound = detailError?.kind === 'http' && detailError.status === 404;
  const remaining = toRemainingQty(decisions.data?.summary);
  const derivedNonconformances = (decisions.data?.items ?? [])
    .flatMap((item) =>
      item.newNonconformanceId == null
        ? []
        : [
            {
              id: item.newNonconformanceId,
              no: item.newNonconformanceNo ?? String(item.newNonconformanceId),
            },
          ],
    )
    .filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index);
  const uomId = decisionUomIdOf(detail.data?.lots);
  const detailView = useMemo(
    () => (detail.data === undefined ? null : toDetailView(detail.data)),
    [detail.data],
  );
  const lotRows = detailView?.lots ?? [];
  const removedLotCount = removedLotCountOf(detailView?.removedFrom ?? []);
  const lotStatuses = useLotStatuses(
    useMemo(() => (detail.data?.lots ?? []).map((lot) => lot.lotId), [detail.data]),
  );
  const decisionRows = useMemo(
    () => (decisions.data?.items ?? []).map(toDecisionRow),
    [decisions.data],
  );

  const [form, setForm] = useState<DecisionFormValue>(EMPTY_DECISION_FORM);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<PendingWriteTarget | null>(null);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  const write = useMasterWrite<DecisionWriteVariables, DispositionDecisionCreatedForward005>({
    request: async (variables, headers) => {
      const result = await client.POST(
        '/quality/nonconformances/{nonconformanceId}/disposition-decisions',
        {
          params: {
            path: { nonconformanceId: variables.nonconformanceId },
            header: {
              'Idempotency-Key': headers['Idempotency-Key'],
              'If-Match': requireIfMatch(headers),
            },
          },
          body: variables.body,
        },
      );

      if (result.response.status !== 409 || !isRecord(result.error)) return result;

      const raw = result.error as Record<string, unknown>;
      if (raw.code === 'DISPOSITION_QTY_EXCEEDED') {
        const remainingText = formatQty(
          typeof raw.remainingQty === 'number' ? raw.remainingQty : undefined,
        );
        return {
          ...result,
          error: { ...raw, message: t.form.qtyExceededByServer(remainingText) },
        };
      }
      if (raw.code === 'INVALID_STATE') {
        const message =
          variables.body.dispositionTypeCode === SORT ? t.form.sortRefused : t.form.alreadyClosed;
        return { ...result, error: { ...raw, message } };
      }

      return result;
    },
    etagPath: selectedId === null ? null : nonconformanceDetailPath(selectedId),
    invalidateKeys: [dispositionKeys.all, ...refreshKeys],
    knownFields: [
      'dispositionTypeCode',
      'returnPlanCode',
      'decisionQty',
      'uomId',
      'reason',
      'lotIds',
      'goodQty',
      'defectQty',
    ],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.form.success });
      setForm(EMPTY_DECISION_FORM);
      setShowErrors(false);
      setPendingTarget(null);
    },
  });

  const concessionWrite = useMasterWrite<ConcessionCreateForward005, ConcessionCreatedForward005>({
    request: (body, headers) =>
      client.POST('/quality/concessions', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [dispositionKeys.all, ...refreshKeys],
    knownFields: ['lotId', 'approvedQty', 'uomId', 'validFrom', 'validTo', 'reason'],
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      const count = data.concessionIds?.length ?? 0;
      const description = count > 1 ? t.concession.appliedLots(count) : t.concession.applied;
      toast.show({ variant: 'success', description });
      setForm(EMPTY_DECISION_FORM);
      setShowErrors(false);
    },
  });

  const writeError = useMemo(
    () => shownWriteError(write.error) ?? concessionWrite.error,
    [write.error, concessionWrite.error],
  );

  useEffect(() => {
    setForm(EMPTY_DECISION_FORM);
    setShowErrors(false);
    setIsConfirmOpen(false);
  }, [selectedId]);

  const origin = detailView?.origin ?? 'other';
  const returnPlanRequired = needsReturnPlan(form.dispositionTypeCode);
  const formContext = {
    remainingQty: remaining.value,
    lotCount: lotRows.length,
    returnPlanRequired,
  };
  const serverFieldErrors = { ...write.fieldErrors, ...concessionWrite.fieldErrors };
  const errors = { ...validateDecisionForm(form, formContext), ...serverFieldErrors };
  const optionContext: DispositionOptionContext = {
    isClosed:
      detail.data !== undefined &&
      isClosedNonconformance(detail.data.statusCode, remaining.isSettled),
    inboundLotNo: detailView?.inboundLotNo,
    lotCount: lotRows.length,
    decisionCount: decisions.data?.items.length ?? 0,
    isSortedOff: detailView?.sortedFrom !== null && detailView?.sortedFrom !== undefined,
    hasOpenConcession: (openConcessions.data ?? 0) > 0,
  };
  const selectableCodes = selectableDispositionCodes(dispositionTypeCodes, origin);
  const typeLabel = (code: string): string =>
    code === 'RETURN' && origin === 'transferArrival'
      ? t.values.interplantReturn
      : dispositionTypeLabel(code);
  const dispositionOptions = dispositionTypeOptions(selectableCodes).map((option) => {
    const lockReason = dispositionOptionLock(option.value, optionContext);
    return {
      ...option,
      label: typeLabel(option.value),
      ...(lockReason === undefined ? {} : { lockReason }),
    };
  });
  const concessionLock = dispositionOptionLock(CONCESSION, optionContext);
  const decisionOptions = [
    ...dispositionOptions,
    ...(isConcessionSelectable(origin)
      ? [
          {
            ...dispositionTypeOptions([CONCESSION])[0],
            ...(concessionLock === undefined ? {} : { lockReason: concessionLock }),
          } as (typeof dispositionOptions)[number],
        ]
      : []),
  ];
  const uomText = uomId === undefined ? '' : ` ${lookupDisplayLabel(uoms, uomId)}`;
  const confirmRows = (): DecisionConfirmRow[] => {
    const qty = (value: number | undefined): string => `${formatQty(value)}${uomText}`;
    const rows: DecisionConfirmRow[] = [
      {
        label: t.confirm.type,
        value: typeLabel(form.dispositionTypeCode),
        strong: true,
      },
      ...(returnPlanRequired
        ? [
            {
              label: t.returnPlan.label,
              value: returnPlanLabel(form.returnPlanCode) ?? '',
              strong: true,
            },
          ]
        : []),
    ];
    if (form.dispositionTypeCode === SORT) {
      const picked = new Set(form.sortLotIds);
      const moved = lotRows.filter((lot) => picked.has(lot.lotId));
      const rest = lotRows.filter((lot) => !picked.has(lot.lotId));
      rows.push(
        {
          label: t.confirm.sortRest,
          value: t.sort.previewTarget(lotNames(lotRows, rest), qty(sumQty(rest))),
        },
        {
          label: t.confirm.sortMoved,
          value: t.sort.previewTarget(lotNames(lotRows, moved), qty(sumQty(moved))),
        },
      );
    } else {
      rows.push(
        { label: t.confirm.target, value: t.confirm.targetLots(lotRows.length), strong: true },
        ...(removedLotCount > 1
          ? [
              {
                label: t.removedFrom.title,
                value: t.removedFrom.lotCount(removedLotCount),
                strong: true,
              },
            ]
          : []),
        { label: t.confirm.qty, value: qty(remaining.value), strong: true },
      );
    }
    if (form.dispositionTypeCode === CONCESSION) {
      rows.push({
        label: t.confirm.period,
        value: t.confirm.periodText(form.validFrom, form.validTo === '' ? null : form.validTo),
      });
    }
    rows.push({ label: t.confirm.reason, value: form.reason.trim() });
    return rows;
  };
  const isOtherTarget = pendingTarget !== null && pendingTarget.nonconformanceId !== selectedId;
  const lock = toDecisionLock({
    selectedId,
    isSaving: write.isSaving || concessionWrite.isSaving,
    writeError: write.error ?? concessionWrite.error,
    detailError,
    uomId,
    dispositionTypeCodes: selectableCodes,
    ...(isOtherTarget && pendingTarget !== null
      ? { otherPendingWriteNo: pendingTarget.nonconformanceNo }
      : {}),
  });

  const save = (): void => {
    setShowErrors(true);
    if (uomId === undefined || selectedId === null) return;
    if (hasBlockingError(validateDecisionForm(form, formContext))) return;
    setIsConfirmOpen(true);
  };

  const submit = (): void => {
    setIsConfirmOpen(false);
    if (uomId === undefined || selectedId === null) return;

    if (form.dispositionTypeCode === CONCESSION) {
      const remainingQty = remaining.value;
      if (hasBlockingError(validateDecisionForm(form, formContext)) || remainingQty === undefined)
        return;
      const onlyLot = lotRows.length === 1 ? lotRows[0] : undefined;
      concessionWrite.write({
        nonconformanceId: selectedId,
        ...(onlyLot === undefined ? {} : { lotId: onlyLot.lotId }),
        approvedQty: remainingQty,
        uomId,
        validFrom: form.validFrom,
        ...(form.validTo === '' ? {} : { validTo: form.validTo }),
        reason: form.reason.trim(),
      });
      return;
    }

    const body = toDecisionCreateBody(form, uomId, formContext);
    if (body === undefined) return;

    setPendingTarget({
      nonconformanceId: selectedId,
      nonconformanceNo: detail.data?.nonconformanceNo ?? String(selectedId),
    });
    write.write({ nonconformanceId: selectedId, body });
  };

  const checkOutcome = (): void => {
    const target = pendingTarget?.nonconformanceId ?? selectedId;
    if (target === null) return;
    void queryClient.invalidateQueries({ queryKey: dispositionKeys.detail(target) });
    void queryClient.invalidateQueries({ queryKey: dispositionKeys.decisions(target) });
    void queryClient.invalidateQueries({ queryKey: dispositionKeys.concessions(target) });
    if (target !== selectedId) openNonconformance(target);
    write.reset();
    concessionWrite.reset();
    setPendingTarget(null);
  };

  const statusChip =
    detail.data === undefined ? undefined : (
      <Chip size="sm" status={detail.data.statusCode === 'DECIDED' ? 'success' : 'warning'}>
        {codeValueLabel(status, detail.data.statusCode)}
      </Chip>
    );

  return (
    <section className="disposition-box" aria-label={t.box.title}>
      <h3 className="pane-title disposition-box-title">{t.box.title}</h3>
      <div className="disposition-side-part" aria-label={t.panes.detail} role="group">
        <DetailSlot
          selectedId={selectedId}
          detail={{
            isPending: detail.isPending,
            isError: detail.isError,
            isNotFound: isDetailNotFound,
            error: detail.error,
            view: detailView,
          }}
          items={items}
          severity={severity}
          uoms={uoms}
          onRetry={() => void detail.refetch()}
          emptyTitle={emptyTitle}
          lotStatuses={lotStatuses}
          remainingText={remaining.value === undefined ? undefined : `${remaining.text}${uomText}`}
          onOpenNonconformance={openNonconformance}
          derivedNonconformances={derivedNonconformances}
          status={statusChip}
        />
      </div>
      {selectedId !== null && detail.data !== undefined && !optionContext.isClosed && (
        <div
          className="disposition-side-part disposition-decision-card"
          role="group"
          aria-label={t.panes.decision}
        >
          <div className="disposition-side-head disposition-decision-head">
            <h3 className="pane-subtitle">{t.form.heading}</h3>
            {typeLockLines(decisionOptions).map((line) => (
              <p
                key={line}
                className="iqc-inspection-action-note"
                data-tone="info"
                aria-hidden="true"
              >
                <Icon name="info" size={14} aria-hidden />
                {line}
              </p>
            ))}
          </div>
          <DecisionFormPane
            value={form}
            errors={showErrors ? errors : serverFieldErrors}
            remainingQty={remaining.value}
            lockReason={lock.reason}
            isUncertain={lock.isUncertain}
            onCheckOutcome={checkOutcome}
            dispositionOptions={decisionOptions}
            returnPlanRequired={returnPlanRequired}
            today={today}
            lots={lotRows}
            removedLotCount={removedLotCount}
            inboundLotNo={detailView?.inboundLotNo}
            inspectionRequestNo={detailView?.inspectionRequestNo}
            uomId={uomId}
            uoms={uoms}
            writeError={writeError}
            isSaving={write.isSaving || concessionWrite.isSaving}
            canCancel={hasDecisionInput(form)}
            onChange={(next) => {
              if (next.dispositionTypeCode !== form.dispositionTypeCode)
                write.clearFieldError('dispositionTypeCode');
              if (next.returnPlanCode !== form.returnPlanCode)
                write.clearFieldError('returnPlanCode');
              if (next.reason !== form.reason) write.clearFieldError('reason');
              if (next.sortLotIds !== form.sortLotIds) write.clearFieldError('lotIds');
              if (next.goodQty !== form.goodQty) write.clearFieldError('goodQty');
              if (next.defectQty !== form.defectQty) write.clearFieldError('defectQty');
              if (next.reason !== form.reason) concessionWrite.clearFieldError('reason');
              if (next.validFrom !== form.validFrom) concessionWrite.clearFieldError('validFrom');
              if (next.validTo !== form.validTo) concessionWrite.clearFieldError('validTo');
              setForm(next);
            }}
            onSave={save}
            onCancel={() => {
              setForm(EMPTY_DECISION_FORM);
              setShowErrors(false);
              write.reset();
              concessionWrite.reset();
            }}
            onReload={checkOutcome}
          />
        </div>
      )}
      {selectedId !== null && detail.data !== undefined && optionContext.isClosed && (
        <div className="disposition-side-part disposition-history-card">
          <div className="disposition-side-head">
            <h3 className="pane-subtitle">
              {t.panes.decisions}{' '}
              {decisions.isPending ? null : (
                <span className="disposition-count-badge">
                  {t.decisions.count(decisionRows.length)}
                </span>
              )}
            </h3>
          </div>
          <DecisionHistory
            rows={decisionRows}
            uoms={uoms}
            isLoading={decisions.isPending}
            isError={decisions.isError}
          />
        </div>
      )}
      {isConfirmOpen && selectedId !== null && (
        <DecisionConfirmDialog
          rows={confirmRows()}
          isSaving={write.isSaving || concessionWrite.isSaving}
          onConfirm={submit}
          onCancel={() => setIsConfirmOpen(false)}
        />
      )}
    </section>
  );
};
