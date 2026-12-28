import type { InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuIcon,
  PuNote,
  PuSeg,
  PuTickOption,
  puCx,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useOqcSerialRecords } from '../oqc-inspection/queries';
import { toSerialInputs, type SerialRow } from '../oqc-inspection/serials';
import {
  useShipmentMeasurements,
  type ShipmentMeasurements,
} from '../oqc-inspection/shipment-measurements';
import {
  defaultMatchOf,
  OPEN_STATUSES,
  overviewOfViews,
  pickedLotViewsOf,
  ruleCodeOf,
} from '../oqc-inspection/shipment-oqc';
import {
  useSaveShipmentResult,
  useShipmentOqcRequest,
  useShipmentRequestRef,
  type ShipmentRequestRef,
} from '../oqc-inspection/shipment-oqc-queries';
import { SHIPMENT_JUDGMENTS } from '../oqc-inspection/shipment-result-drawer';
import type { InspectionRequestResponse } from '../oqc-inspection/types';
import { withUom } from '../oqc-inspection/uom-lookup';
import { overriddenLotsOf } from '../parts-iqc-inspection/lot-judgment';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { judgmentText } from '../parts-iqc-inspection/result-list';
import { PopItemTable } from './item-table';
import { judgmentFromItems } from './judgment';
import {
  changeReasonPadTarget,
  hasPadRows,
  measurementPadTarget,
  nextPadKey,
  padKeysOf,
  usePadFocus,
  type PadFocusRequest,
} from './pad';
import { shipmentStateChip } from './queue-list';
import { PopPlanDialog, usePlanView } from './request-summary';
import { PopSerialDialog } from './serial-step';
import { PopLotTable, PopPlanItems, PopResultList } from './shipment-tables';
import { CHANGE_REASON_KEY, PopJudgmentPanel, PopWorkHead, type PopFact } from './work-parts';
import { hasMeasurementEntry } from './measurement-entry';

const pop = messages.popOqcInspection;
const ps = messages.popOqcInspection.shipment;
const tXrf = messages.partsIqcInspection.xrf;
const s = messages.oqcInspection.shipment;
const itemsText = messages.pqcInspectionRegister.web.items;

export const usePopShipmentForm = (
  inspectionRequestId: number | null,
  workerNo: string | null,
  isCheckedPerItem: boolean,
) => {
  const query = useShipmentOqcRequest(inspectionRequestId);
  const request = query.data;
  const ref = useShipmentRequestRef(request?.targetId ?? null, request?.itemId ?? 0);
  const views = request === undefined ? null : pickedLotViewsOf(request);
  const results = request?.results ?? [];

  const [matched, setMatched] = useState<number[]>([]);
  const [judgment, setJudgment] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [changeReason, setChangeReason] = useState('');
  const [serialRows, setSerialRows] = useState<SerialRow[]>([]);
  const [serialOpen, setSerialOpen] = useState(false);
  const [savedSeq, setSavedSeq] = useState<number | null>(null);
  const [reinspecting, setReinspecting] = useState(false);
  const [draftGen, setDraftGen] = useState(0);
  const [padKey, setPadKey] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<PadFocusRequest | null>(null);

  const resetKey =
    request === undefined
      ? null
      : `${String(request.inspectionRequestId)}#${String(results.length)}#${String(draftGen)}`;
  /* #508 작업자가 검사 항목을 고쳤을 때만 최종 판정을 항목 결과에 맞춘다. 자동으로 넣은 판정만 비운다. */
  const itemEditedRef = useRef(false);
  const autoJudgmentRef = useRef(false);
  useEffect(() => {
    if (resetKey === null || views === null) return;
    setMatched(defaultMatchOf(views.active));
    autoJudgmentRef.current = false;
    setJudgment(null);
    setReason(null);
    setChangeReason('');
    setSerialRows([]);
    setPadKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  useEffect(() => {
    setSavedSeq(null);
    setReinspecting(false);
  }, [inspectionRequestId]);
  const measurements = useShipmentMeasurements({
    planVersionId: request?.inspectionPlanVersionId,
    resultId: null,
    resetKey: resetKey ?? '',
    isCheckedPerItem,
  });
  useEffect(() => {
    if (!itemEditedRef.current) return;
    itemEditedRef.current = false;
    const fromItems = judgmentFromItems(measurements.rows, measurements.drafts);
    if (fromItems !== null) {
      autoJudgmentRef.current = true;
      setJudgment(fromItems);
    } else if (autoJudgmentRef.current) {
      autoJudgmentRef.current = false;
      setJudgment(null);
    }
    // 항목 입력값(drafts)이 바뀐 때만 따진다 — rows 는 같은 렌더의 값을 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measurements.drafts]);
  const popMeasurements: ShipmentMeasurements = {
    ...measurements,
    changeValue: (rowKey, value) => {
      itemEditedRef.current = true;
      measurements.changeValue(rowKey, value);
    },
    changeJudgment: (rowKey, code) => {
      itemEditedRef.current = true;
      measurements.changeJudgment(rowKey, code);
    },
  };

  useHoldWarehouse(
    'unsaved',
    judgment !== null || serialRows.length > 0 || hasMeasurementEntry(measurements),
  );

  const seqNo =
    request?.nextResultSeqNo ?? results.reduce((max, result) => Math.max(max, result.seqNo), 0) + 1;
  const save = useSaveShipmentResult(
    inspectionRequestId,
    () => {
      setSavedSeq(seqNo);
      setReinspecting(false);
    },
    workerNo ?? undefined,
  );

  const overridden = overriddenLotsOf({
    results,
    editingResultId: null,
    seqNo,
    matchedLotIds: matched,
    judgmentCode: judgment,
  });
  const needsReason = overridden.length > 0;
  const needsChangeReason =
    judgment === 'ACCEPTED' &&
    judgmentFromItems(measurements.rows, measurements.drafts) === 'REJECTED';

  const blockedReason: string | null = (() => {
    if (request === undefined || views === null) return pop.bar.blocked.loading;
    if (request.statusCode === 'SKIPPED') return ps.bar.blocked.skipped;
    if (!OPEN_STATUSES.includes(request.statusCode)) return ps.bar.blocked.completed;
    if (views.active.length === 0) return ps.bar.blocked.noLots;
    if (workerNo === null) return pop.bar.blocked.worker;
    if (matched.length === 0) return ps.bar.blocked.match;
    if (judgment === null) return ps.bar.blocked.judgment;
    if (needsReason && reason === null) return ps.bar.blocked.reason;
    if (needsChangeReason && changeReason.trim() === '') return ps.bar.blocked.changeReason;
    if (measurements.hasError) return ps.bar.blocked.measurement;
    return null;
  })();

  const writable =
    request !== undefined &&
    views !== null &&
    OPEN_STATUSES.includes(request.statusCode) &&
    views.active.length > 0;
  const judgedOpen =
    writable && views.active.every((view) => view.judgmentCode !== 'NOT_INSPECTED');
  const entryOpen = writable && (!judgedOpen || reinspecting);

  const submit = () => {
    if (blockedReason !== null || request === undefined || judgment === null) return;
    setSavedSeq(null);
    const inspectedAt = new Date().toISOString();
    save.write({
      inspectionRequestId: request.inspectionRequestId,
      uomId: request.uomId,
      judgmentCode: judgment,
      matchedLotIds: matched,
      reinspectionReasonCode: needsReason ? reason : null,
      inspectedAt,
      measurements: measurements.inputs(inspectedAt),
      serials: toSerialInputs(serialRows),
      ...(needsChangeReason ? { judgmentChangeReason: changeReason.trim() } : {}),
      editing: null,
    });
  };

  return {
    query,
    request,
    ref: ref.data,
    views,
    results,
    seqNo,
    matched,
    setMatched,
    judgment,
    setJudgment: (code: string | null) => {
      autoJudgmentRef.current = false;
      setJudgment(code);
    },
    reason,
    setReason,
    changeReason: needsChangeReason ? { value: changeReason, onChange: setChangeReason } : null,
    serialRows,
    setSerialRows,
    serialOpen,
    setSerialOpen,
    writable,
    entryOpen,
    judgedOpen,
    reinspect: () => {
      setSavedSeq(null);
      setReinspecting(true);
    },
    cancelReinspect: () => {
      setReinspecting(false);
      setDraftGen((gen) => gen + 1);
    },
    measurements: popMeasurements,
    padOpen: entryOpen && (hasPadRows(popMeasurements) || needsChangeReason),
    padKey,
    padTarget: !entryOpen
      ? null
      : padKey === CHANGE_REASON_KEY
        ? needsChangeReason
          ? changeReasonPadTarget(changeReason, setChangeReason)
          : null
        : measurementPadTarget(popMeasurements, padKey),
    pickPad: setPadKey,
    focusRequest,
    goNextPad: (from: string | null) => {
      const next = nextPadKey(padKeysOf(popMeasurements), from);
      setPadKey(next);
      if (next === null) {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }
      setFocusRequest((current) => ({ key: next, seq: (current?.seq ?? 0) + 1 }));
    },
    overridden,
    needsReason,
    blockedReason,
    savedSeq,
    save,
    submit,
  };
};

export type PopShipmentForm = ReturnType<typeof usePopShipmentForm>;

const ShipmentHead = ({
  request,
  refData,
  uom,
  state,
  measurements,
}: {
  request: InspectionRequestResponse;
  refData: ShipmentRequestRef | undefined;
  uom: string;
  state: { text: string; tone: PuChipTone };
  measurements: ShipmentMeasurements;
}) => {
  const [planOpen, setPlanOpen] = useState(false);
  const planId = request.inspectionPlanVersionId ?? null;
  const plan = usePlanView(request.inspectionRequestId, planId);
  const code = request.itemCode ?? refData?.itemCode ?? '';
  const name = request.itemName ?? refData?.itemName ?? '';
  const qty = (value: number | undefined): string =>
    value === undefined ? '-' : withUom(formatQty(value), uom || null);
  const facts: PopFact[] = [
    {
      label: ps.refs.shipmentRequest,
      value: request.shipmentRequestNo ?? refData?.shipmentRequestNo ?? '-',
    },
    { label: ps.target, value: qty(refData?.targetQty) },
    { label: ps.picked, value: qty(refData?.pickedQty) },
    { label: ps.refs.request, value: request.inspectionRequestNo },
    { label: ps.refs.customer, value: refData?.customerName ?? '-' },
    { label: ps.refs.shipTo, value: refData?.shipToName ?? '-' },
    ...(plan.canView ? [] : [{ label: ps.refs.plan, value: plan.label }]),
  ];

  return (
    <>
      <PopWorkHead
        name={name || code || pop.detail.idValue(request.itemId)}
        code={name === '' || code === '' ? null : code}
        note={`${ps.refs.requestedAt} ${listDateTimeText(request.requestedAt) ?? '-'}`}
        facts={facts}
        factsLabel={ps.bandLabel}
        chips={
          <>
            {refData !== undefined && refData.overQty > 0 && (
              <PuChip tone="warn">
                <span>{ps.over}</span>
                <b>{qty(refData.overQty)}</b>
              </PuChip>
            )}
            <PuChip tone={state.tone}>{state.text}</PuChip>
          </>
        }
        action={
          plan.canView && (
            <PuButton
              size="sm"
              onClick={() => {
                setPlanOpen(true);
              }}
            >
              {pop.detail.viewPlan}
            </PuButton>
          )
        }
      />
      {planOpen && (
        <PopPlanDialog
          inspectionTypeCode={request.inspectionTypeCode}
          planId={planId}
          planLabel={plan.label}
          guides={plan.guides}
          title={ps.refs.plan}
          items={<PopPlanItems form={measurements} />}
          onClose={() => {
            setPlanOpen(false);
          }}
        />
      )}
    </>
  );
};

type EntryTab = 'lots' | 'items' | 'results';

export const PopShipmentDetail = ({
  form,
  uomCode,
}: {
  form: PopShipmentForm;
  uomCode: string | null;
}) => {
  const { request, views } = form;
  const requestId = request?.inspectionRequestId ?? null;
  const [pickedTab, setPickedTab] = useState<EntryTab>('lots');
  const pickPad = form.pickPad;
  const setTab = (next: EntryTab): void => {
    setPickedTab(next);
    if (next !== 'items') pickPad(null);
  };
  useEffect(() => {
    setPickedTab('lots');
  }, [requestId]);
  const savedRuleCode = ruleCodeOf(form.save.error);
  useEffect(() => {
    if (
      savedRuleCode === 'MATCHED_LOT_REQUIRED' ||
      savedRuleCode === 'REINSPECTION_REASON_REQUIRED'
    ) {
      setPickedTab('lots');
      pickPad(null);
    }
  }, [savedRuleCode, pickPad]);
  usePadFocus(form.focusRequest);
  const reasons = useReinspectionReasons(form.needsReason);
  const serialRecords = useOqcSerialRecords(requestId, true).data ?? [];
  if (request === undefined || views === null) return <PuNote>{pop.detail.loading}</PuNote>;

  const uom = request.uomCode ?? uomCode ?? '';
  const lots = request.lots ?? [];
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);
  const results: InspectionResultSummaryForward[] = [...form.results].sort(
    (a, b) => a.seqNo - b.seqNo,
  );
  const activeIds = views.active.map((view) => view.lot.lotId);
  const pickedTotal = views.active.reduce((sum, view) => sum + view.lot.lotQty, 0);
  const itemCount = form.measurements.rows.filter((row) => row.sampleNo === 1).length;
  const hasItems = itemCount > 0 || form.measurements.loadError !== null;
  const hasResults = results.length > 0;
  const tab: EntryTab =
    (pickedTab === 'items' && !hasItems) || (pickedTab === 'results' && !hasResults)
      ? 'lots'
      : pickedTab;
  const entryTitle = form.judgedOpen
    ? ps.form.reinspectHeading(form.seqNo)
    : ps.form.heading(form.seqNo);
  const isAllMatched = form.matched.length === activeIds.length;
  const [firstOverridden] = form.overridden;
  const locked = form.save.isSaving;

  const lotsTotal =
    views.active.length === 0 ? null : (
      <span className="oqc-total">
        {s.lots.total(withUom(formatQty(pickedTotal), uom || null))}
      </span>
    );
  const lotsBody = (picking: boolean) =>
    views.active.length === 0 && views.replaced.length === 0 ? (
      OPEN_STATUSES.includes(request.statusCode) ? (
        <PuNote tone="warn">{ps.form.noLots}</PuNote>
      ) : (
        <PuEmpty icon="box" title={ps.lotsEmpty} />
      )
    ) : (
      <PopLotTable
        views={views.active}
        replaced={views.replaced}
        refData={form.ref}
        uom={uom}
        pick={
          picking
            ? {
                value: form.matched,
                disabled: locked,
                results,
                onToggle: (lotId) => {
                  form.setMatched(
                    activeIds.filter((id) => form.matched.includes(id) !== (id === lotId)),
                  );
                },
              }
            : null
        }
        heading={
          picking ? (
            <span className="oqc-pick-all">
              {!hasItems && !hasResults && <b>{ps.form.match.matchHeading}</b>}
              <PuTickOption
                checked={isAllMatched}
                disabled={locked}
                onToggle={() => {
                  form.setMatched(isAllMatched ? [] : activeIds);
                }}
              >
                {ps.form.match.selectAll}
              </PuTickOption>
              {lotsTotal}
            </span>
          ) : (
            <h2>
              {ps.lotsTitle} <PuCount>{views.active.length}</PuCount>
              {lotsTotal}
            </h2>
          )
        }
      />
    );
  const resultsBody = (heading: boolean) =>
    hasResults ? (
      <PopResultList
        results={results}
        lotNoOf={lotNoOf}
        replacedIds={views.replaced.map((lot) => lot.lotId)}
        serials={serialRecords}
        heading={
          heading ? (
            <h2>
              {s.results.title} <PuCount>{results.length}</PuCount>
            </h2>
          ) : undefined
        }
      />
    ) : (
      <PuEmpty icon="list" title={s.results.empty} />
    );

  return (
    <>
      <ShipmentHead
        request={request}
        refData={form.ref}
        uom={uom}
        state={shipmentStateChip(
          request.statusCode,
          overviewOfViews(request.statusCode, views.active),
        )}
        measurements={form.measurements}
      />
      {request.statusCode === 'SKIPPED' && <PuNote>{`${s.skipped} ${s.skippedMore}`}</PuNote>}

      {form.entryOpen ? (
        <section className="oqc-entry" aria-label={entryTitle}>
          <div className="oqc-entry-head">
            <h2>{entryTitle}</h2>
            {(hasItems || hasResults) && (
              <PuSeg<EntryTab>
                label={entryTitle}
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'lots', label: ps.form.match.matchHeading },
                  ...(hasItems
                    ? [
                        {
                          value: 'items' as const,
                          label: (
                            <>
                              {itemsText.heading} <PuCount>{itemCount}</PuCount>
                            </>
                          ),
                        },
                      ]
                    : []),
                  ...(hasResults
                    ? [
                        {
                          value: 'results' as const,
                          label: (
                            <>
                              {s.results.title} <PuCount>{results.length}</PuCount>
                            </>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </div>
          {form.measurements.xrfPartCount > 0 && (
            <PuNote>{tXrf.onWeb(form.measurements.xrfPartCount)}</PuNote>
          )}
          {tab === 'items' ? (
            <PopItemTable
              form={form.measurements}
              locked={locked}
              targetKey={form.padKey}
              onValueFocus={form.pickPad}
              onValueEnter={form.goNextPad}
            />
          ) : tab === 'results' ? (
            resultsBody(false)
          ) : (
            <section className="oqc-region" aria-label={ps.lotsTitle}>
              {lotsBody(true)}
              {savedRuleCode === 'MATCHED_LOT_REQUIRED' && (
                <PuNote tone="bad">{s.drawer.ruleErrors.MATCHED_LOT_REQUIRED}</PuNote>
              )}
            </section>
          )}
          <PopJudgmentPanel
            label={s.drawer.judgmentHeading}
            codes={SHIPMENT_JUDGMENTS}
            nameOf={(code) => s.judgments[code]}
            value={SHIPMENT_JUDGMENTS.find((code) => code === form.judgment) ?? null}
            disabled={locked}
            onChange={form.setJudgment}
            changeReason={form.changeReason}
            isChangeTarget={form.padKey === CHANGE_REASON_KEY}
            onChangeFocus={() => {
              form.pickPad(CHANGE_REASON_KEY);
            }}
            reason={
              firstOverridden === undefined || form.judgment === null
                ? null
                : {
                    label: s.drawer.reasonHeading,
                    placeholder: s.drawer.reasonPlaceholder,
                    options: reasons.data,
                    value: form.reason,
                    hint: [
                      s.drawer.reasonLine(
                        lotNoOf(firstOverridden.lotId),
                        firstOverridden.previousSeqNo,
                        judgmentText(firstOverridden.previousJudgmentCode),
                        judgmentText(form.judgment),
                      ),
                      ...(form.overridden.length > 1
                        ? [ps.otherLots(form.overridden.length - 1)]
                        : []),
                    ].join(' '),
                    error: reasons.isError
                      ? s.drawer.reasonLoadFailed
                      : savedRuleCode === 'REINSPECTION_REASON_REQUIRED'
                        ? s.drawer.ruleErrors.REINSPECTION_REASON_REQUIRED
                        : null,
                    onChange: form.setReason,
                  }
            }
          />
        </section>
      ) : views.active.length === 0 && !hasResults ? (
        <section className="oqc-region" aria-label={ps.lotsTitle}>
          {lotsBody(false)}
        </section>
      ) : (
        <div className="oqc-split">
          <section className="oqc-region" aria-label={ps.lotsTitle}>
            {lotsBody(false)}
          </section>
          <section className="oqc-region" aria-label={s.results.title}>
            {resultsBody(true)}
          </section>
        </div>
      )}

      {form.entryOpen && form.serialOpen && (
        <PopSerialDialog
          inspectionRequestId={request.inspectionRequestId}
          itemId={request.itemId}
          rows={form.serialRows}
          onChange={form.setSerialRows}
          disabled={locked}
          onClose={() => {
            form.setSerialOpen(false);
          }}
        />
      )}
    </>
  );
};

export const shippableNoOf = (form: PopShipmentForm): string | null => {
  const active = form.views?.active ?? [];
  const isPassed =
    active.length > 0 &&
    active.every((view) => view.judgmentCode === 'ACCEPTED' || view.judgmentCode === 'SKIPPED');

  return isPassed ? (form.request?.shipmentRequestNo ?? form.ref?.shipmentRequestNo ?? null) : null;
};

export const ruleErrorTextOf = (error: PopShipmentForm['save']['error']): string | null => {
  const ruleCode = ruleCodeOf(error);

  if (ruleCode === null) return null;
  return ruleCode === 'CONFIRMED_BY_SHIPMENT_COMPLETION'
    ? s.drawer.confirmedByShipment
    : s.drawer.ruleErrors[ruleCode];
};

export const shipmentCompletePathOf = (shipmentRequestNo: string): string =>
  `/pop/shipment-complete?no=${encodeURIComponent(shipmentRequestNo)}`;

export const PopShipmentBar = ({ form }: { form: PopShipmentForm }) => {
  const { blockedReason, save, savedSeq } = form;
  const navigate = useNavigate();
  const shippableNo = shippableNoOf(form);
  const ruleError = ruleErrorTextOf(save.error);
  const canSave = blockedReason === null && !save.isSaving;
  const noteId = useId();

  const note = save.isSaving ? (
    <p className="oqc-bar-note">{ps.bar.saving}</p>
  ) : savedSeq !== null ? (
    <p className="oqc-bar-note is-saved">
      <PuIcon name="ok" />
      <span>{ps.bar.saved(savedSeq)}</span>
    </p>
  ) : ruleError !== null ? (
    <p className="oqc-bar-note is-blocked">
      <PuIcon name="bad" />
      <span>{ruleError}</span>
    </p>
  ) : save.error !== null ? (
    <SaveErrorBanner error={save.error} onReload={() => void form.query.refetch()} />
  ) : blockedReason !== null ? (
    <p
      className={puCx(
        'oqc-bar-note is-blocked',
        blockedReason === ps.bar.blocked.measurement && 'is-shown',
      )}
    >
      <PuIcon name="info" />
      <span>{blockedReason}</span>
    </p>
  ) : (
    <p className="oqc-bar-note is-ready">
      <PuIcon name="ok" />
      <span>{ps.bar.ready}</span>
    </p>
  );

  if (form.writable && !form.entryOpen) {
    return (
      <PuActionBar
        lead={
          <div className="pop-action-note" aria-live="polite">
            {savedSeq === null ? null : (
              <p className="oqc-bar-note is-saved">
                <PuIcon name="ok" />
                <span>{ps.bar.saved(savedSeq)}</span>
              </p>
            )}
          </div>
        }
      >
        {shippableNo !== null ? (
          <>
            <PuButton onClick={form.reinspect}>{ps.bar.reinspect}</PuButton>
            <PuButton
              variant="primary"
              icon="arrow"
              onClick={() => {
                void navigate(shipmentCompletePathOf(shippableNo));
              }}
            >
              {ps.bar.goShip}
            </PuButton>
          </>
        ) : (
          <PuButton variant="primary" onClick={form.reinspect}>
            {ps.bar.reinspect}
          </PuButton>
        )}
      </PuActionBar>
    );
  }

  return (
    <PuActionBar
      lead={
        <div id={noteId} className="pop-action-note" aria-live="polite">
          {note}
        </div>
      }
    >
      {form.judgedOpen && (
        <PuButton disabled={save.isSaving} onClick={form.cancelReinspect}>
          {messages.common.cancel}
        </PuButton>
      )}
      {form.writable && (
        <PuButton
          disabled={save.isSaving}
          onClick={() => {
            form.setSerialOpen(true);
          }}
        >
          {pop.serial.open}
          {form.serialRows.length > 0 && <PuCount>{form.serialRows.length}</PuCount>}
        </PuButton>
      )}
      <PuButton
        variant="primary"
        disabled={!canSave}
        aria-describedby={canSave ? undefined : noteId}
        onClick={form.submit}
      >
        {save.isSaving ? ps.bar.saving : ps.bar.save}
      </PuButton>
    </PuActionBar>
  );
};
