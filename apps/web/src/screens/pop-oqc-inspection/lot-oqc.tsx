import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import {
  emptyDefectRow,
  hasIncompleteDefectRow,
  toDefectInputs,
  useDefectChoices,
  type DefectRowDraft,
} from '../../patterns/defect-reason-rows';
import { flattenGroups } from '../../patterns/defect-code-groups';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { usePopOnline } from '../../patterns/pop-online';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuConfirm,
  PuEmpty,
  PuInput,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScrollList,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { formatDateTime } from '../oqc-inspection/types';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { oqcInspectionKeys, useLotLookup } from '../oqc-inspection/queries';
import { PopItemTable } from './item-table';
import { judgmentFromItems, judgmentTone } from './judgment';
import { PopLotCancelBlocked, PopLotCancelButton, useLotOqcCancel } from './lot-cancel';
import {
  LOT_OQC_JUDGMENTS,
  REINSPECTION_REASON_REQUIRED,
  blockedCodeOfError,
  blockedTextOf,
  canRemoveDefects,
  cancelBlockedTextOf,
  cancelTargetOf,
  errorCodesOf,
  missingRequiredCount,
  needsConfirm,
  needsReinspectionReason,
  requestToOpen,
  takesDefects,
  toLotOqcBody,
  type LotOqcCancelTarget,
  type LotOqcJudgmentCode,
  type LotOqcLookup,
  type RemovalInput,
  judgmentCodeOf,
} from './lot-model';
import { lotOqcKeys, useLotOqcLookup, useSaveLotOqc } from './lot-queries';
import { removalErrorOf, removalSummaryOf, savedDefectBoxTextOf } from './lot-removal';
import {
  changeReasonPadTarget,
  measurementPadTarget,
  padKeysOf,
  usePadFocus,
  type PadFocusRequest,
  type PadTarget,
} from './pad';
import { CHANGE_REASON_KEY, PopJudgmentPanel, PopWorkHead } from './work-parts';
import { hasMeasurementEntry } from './measurement-entry';

const t = messages.popLotOqc;
const judgmentNames = messages.oqcInspection.shipment.judgments;

export const judgmentName = (code: string): string =>
  code === 'ACCEPTED' || code === 'REJECTED' || code === 'HELD' ? judgmentNames[code] : code;

export const QTY_MAX_LENGTH = 12;

interface SavedNotice {
  judgment: LotOqcJudgmentCode;
  itemName: string;
  notes: string[];
  cancelTarget: LotOqcCancelTarget | null;
}

export const stockTextOf = (lookup: LotOqcLookup): string =>
  lookup.stocks.length === 0
    ? t.lot.noStock
    : lookup.stocks
        .map((stock) => t.lot.stockLine(stock.warehouseName, formatQty(stock.qty), lookup.uomCode))
        .join(', ');

export const lastRemovalTextOf = ({ lastJudgment, uomCode }: LotOqcLookup): string | null =>
  lastJudgment?.defectLot == null
    ? null
    : removalSummaryOf({
        removedQty: lastJudgment.defectLot.qty,
        refills: lastJudgment.refills ?? [],
        uomCode,
      });

const LotHead = ({ form, lookup }: { form: PopLotOqcForm; lookup: LotOqcLookup }) => {
  const last = lookup.lastJudgment;
  const lastRemoval = lastRemovalTextOf(lookup);

  return (
    <PopWorkHead
      name={lookup.itemName}
      code={lookup.itemCode}
      factsLabel={t.lot.section}
      chips={
        last !== null && (
          <PuChip tone={judgmentTone(last.judgmentCode)}>
            {t.lot.lastJudgment(last.round, judgmentName(last.judgmentCode))}
          </PuChip>
        )
      }
      action={
        last !== null &&
        last.cancelBlockedCode === null && (
          <PopLotCancelButton
            small
            form={form.cancel}
            target={cancelTargetOf(lookup, last)}
            disabled={form.busy || form.lookupFetching}
          />
        )
      }
      facts={[
        { label: t.lot.lotNo, value: lookup.lotNo },
        { label: t.lot.stock, value: stockTextOf(lookup) },
        ...(lookup.receivableQty > 0
          ? [
              {
                label: t.lot.receivable,
                value: t.lot.qtyLine(formatQty(lookup.receivableQty), lookup.uomCode),
              },
            ]
          : []),
        ...(last === null
          ? []
          : [{ label: t.lot.lastInspected, value: formatDateTime(last.inspectedAt) }]),
        ...(lastRemoval === null ? [] : [{ label: t.lot.lastRemoval, value: lastRemoval }]),
      ]}
    >
      {last !== null && last.cancelBlockedCode !== null && (
        <PopLotCancelBlocked text={cancelBlockedTextOf(last.cancelBlockedCode, last)} />
      )}
    </PopWorkHead>
  );
};

type PadPick = { kind: 'item' | 'defect' | 'changeReason'; key: string };

const DEFECT_PAD_PREFIX = 'defect:';

const domKeyOf = (pick: PadPick): string =>
  pick.kind !== 'defect' ? pick.key : `${DEFECT_PAD_PREFIX}${pick.key}`;

const defectPadLabel = (rows: readonly DefectRowDraft[], key: string): string => {
  const index = rows.findIndex((row) => row.key === key);
  return rows.length > 1 ? `${t.entry.defectQty} ${String(index + 1)}` : t.entry.defectQty;
};

const DefectRows = ({
  planVersionId,
  rows,
  onChange,
  disabled,
  targetKey,
  onQtyFocus,
  onQtyEnter,
}: {
  planVersionId: number | null;
  rows: readonly DefectRowDraft[];
  onChange: (rows: DefectRowDraft[]) => void;
  disabled: boolean;
  targetKey: string | null;
  onQtyFocus: (key: string) => void;
  onQtyEnter: (key: string) => void;
}) => {
  const choices = useDefectChoices(planVersionId);
  const options = flattenGroups(choices.groups ?? []).map((choice) => ({
    value: String(choice.id),
    label: `${choice.group.name} > ${choice.name}`,
  }));
  const update = (key: string, patch: Partial<DefectRowDraft>): void => {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <PuScrollList
      className="oqc-defects"
      label={t.entry.defects}
      revealKey={targetKey ?? rows.at(-1)?.key ?? null}
      heading={
        <span className="oqc-defects-head">
          <span className="pu-label">
            {t.entry.defects}
            <span className="opt">{t.entry.defectsOptional}</span>
          </span>
          <PuButton
            size="sm"
            icon="plus"
            disabled={disabled}
            onClick={() => {
              onChange([...rows, emptyDefectRow()]);
            }}
          >
            {t.entry.defectAdd}
          </PuButton>
        </span>
      }
    >
      {choices.isError && <PuNote tone="bad">{t.entry.defectsLoadFailed}</PuNote>}
      {rows.map((row) => (
        <div key={row.key} data-scroll-row={row.key} className="oqc-defect">
          <PopSelect
            aria-label={t.entry.defectCode}
            placeholder={t.entry.defectCode}
            options={options}
            value={row.defectCodeId === '' ? null : row.defectCodeId}
            disabled={disabled || options.length === 0}
            onChange={(value) => {
              update(row.key, { defectCodeId: value });
            }}
          />
          <PuInput
            aria-label={t.entry.defectQty}
            placeholder={t.entry.defectQty}
            numeric
            inputMode="decimal"
            autoComplete="off"
            target={targetKey === row.key}
            data-pad-key={`${DEFECT_PAD_PREFIX}${row.key}`}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              onQtyEnter(row.key);
            }}
            value={row.qty}
            disabled={disabled}
            onFocus={() => {
              onQtyFocus(row.key);
            }}
            onChange={(event) => {
              const next = event.target.value;
              if (next.length <= QTY_MAX_LENGTH) update(row.key, { qty: next });
            }}
          />
          <PuRemoveButton
            label={t.entry.defectRemove}
            disabled={disabled}
            onClick={() => {
              onChange(rows.filter((each) => each.key !== row.key));
            }}
          />
        </div>
      ))}
    </PuScrollList>
  );
};

export const usePopLotOqc = ({
  workerNo,
  onScan,
  onOpenRequest,
  isCheckedPerItem,
}: {
  workerNo: string | null;
  onScan: () => void;
  onOpenRequest: (inspectionRequestId: number) => void;
  isCheckedPerItem: boolean;
}) => {
  const online = usePopOnline();
  const queryClient = useQueryClient();
  const findPicked = useLotLookup();

  const [lotNoDraft, setLotNoDraft] = useState('');
  const [lotNo, setLotNo] = useState<string | null>(null);
  const [scanGen, setScanGen] = useState(0);
  const [judgment, setJudgment] = useState<LotOqcJudgmentCode | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [changeReason, setChangeReason] = useState('');
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [isRemovalOpen, setRemovalOpen] = useState(false);
  const [saved, setSaved] = useState<SavedNotice | null>(null);
  const [padPick, setPadPick] = useState<PadPick | null>(null);
  const [focusRequest, setFocusRequest] = useState<PadFocusRequest | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const found = useLotOqcLookup(lotNo);
  const lookup = found.data ?? null;
  const lotMissing = lotNo !== null && found.data === null;
  const open = lookup !== null && lookup.blockedCode === null;
  const planVersionId = open ? lookup.inspectionPlanVersionId : null;
  const lotKey = `${String(lookup?.lotId ?? 0)}#${String(scanGen)}`;

  const measurements = useShipmentMeasurements({
    planVersionId,
    resultId: null,
    resetKey: lotKey,
    isCheckedPerItem,
  });
  const itemEditedRef = useRef(false);
  const autoJudgmentRef = useRef(false);
  useEffect(() => {
    if (!itemEditedRef.current) return;
    itemEditedRef.current = false;
    const fromItems = judgmentFromItems(measurements.rows, measurements.drafts);
    if (fromItems === 'ACCEPTED' || fromItems === 'REJECTED') {
      autoJudgmentRef.current = true;
      setJudgment(fromItems);
    } else if (autoJudgmentRef.current) {
      autoJudgmentRef.current = false;
      setJudgment(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measurements.drafts]);
  const itemForm = {
    ...measurements,
    changeValue: (rowKey: string, value: string) => {
      itemEditedRef.current = true;
      measurements.changeValue(rowKey, value);
    },
    changeJudgment: (rowKey: string, code: string) => {
      itemEditedRef.current = true;
      measurements.changeJudgment(rowKey, code);
    },
  };

  useHoldWarehouse(
    'unsaved',
    open && (judgment !== null || defectRows.length > 0 || hasMeasurementEntry(measurements)),
  );

  const needsReason = open && needsReinspectionReason(lookup);
  const reasons = useReinspectionReasons(needsReason);

  const clearEntry = (): void => {
    autoJudgmentRef.current = false;
    setJudgment(null);
    setReason(null);
    setChangeReason('');
    setDefectRows([]);
    setConfirming(false);
    setRemovalOpen(false);
    setPadPick(null);
  };

  const save = useSaveLotOqc((result) => {
    if (lookup !== null) {
      const savedJudgment = judgmentCodeOf(result.overallJudgmentCode);
      const { defectLot = null, refills = [] } = result;
      const boxText = defectLot === null ? null : savedDefectBoxTextOf(lookup, defectLot);
      setSaved({
        judgment: savedJudgment,
        itemName: lookup.itemName,
        notes: [
          ...(defectLot === null
            ? []
            : [
                removalSummaryOf({
                  removedQty: defectLot.qty,
                  refills,
                  uomCode: lookup.uomCode,
                }),
                ...(boxText === null ? [] : [boxText]),
                t.saved.defectLot(defectLot.lotNo, defectLot.nonconformanceNo),
              ]),
          ...(result.nonconformanceNo === null
            ? []
            : [t.saved.nonconformance(result.nonconformanceNo)]),
        ],
        cancelTarget: cancelTargetOf(lookup, { ...result, judgmentCode: savedJudgment }),
      });
      puToast(
        t.saved[savedJudgment](lookup.itemName),
        savedJudgment === 'ACCEPTED' ? 'ok' : 'warn',
      );
    }
    void queryClient.invalidateQueries({ queryKey: oqcInspectionKeys.queues() });
    clearEntry();
    setLotNoDraft('');
    setLotNo(null);
    scanRef.current?.focus();
  });

  const saveCodes = errorCodesOf(save.error);
  const conflictBlocked = blockedCodeOfError(save.error);
  const refetchLookup = found.refetch;
  const isRemovalRefused = removalErrorOf(save.error) !== null;
  useEffect(() => {
    if (conflictBlocked !== null) setRemovalOpen(false);
    if (conflictBlocked !== null || isRemovalRefused) void refetchLookup();
  }, [conflictBlocked, isRemovalRefused, refetchLookup]);

  const reset = (raw: string): void => {
    const next = raw.trim();
    setLotNoDraft(next);
    setSaved(null);
    save.reset();
    clearEntry();
    setScanGen((gen) => gen + 1);
    setLotNo(next === '' ? null : next);
  };

  const find = (raw: string): void => {
    if (raw.trim() !== '') onScan();
    reset(raw);
  };

  const cancel = useLotOqcCancel({
    workerNo,
    online,
    onCancelled: (target) => {
      if (lookup?.lotNo === target.lotNo) {
        setReason(null);
        void queryClient.invalidateQueries({ queryKey: lotOqcKeys.lookups() });
        return;
      }
      void queryClient.resetQueries({ queryKey: lotOqcKeys.lookups() });
      find(target.lotNo);
    },
    onRefused: () => {
      void queryClient.invalidateQueries({ queryKey: lotOqcKeys.lookups() });
      setSaved((current) => (current === null ? null : { ...current, cancelTarget: null }));
    },
  });

  const close = (): void => {
    if (lotNo === null && saved === null) return;
    reset('');
  };

  useEffect(() => {
    if (lotMissing) setLotNoDraft('');
  }, [lotMissing]);

  const onOpenRequestRef = useRef(onOpenRequest);
  onOpenRequestRef.current = onOpenRequest;
  const pickedLotNo = lookup?.blockedCode === 'LOT_ALREADY_PICKED' ? lookup.lotNo : null;
  useEffect(() => {
    if (pickedLotNo === null) return;
    let live = true;
    void findPicked(pickedLotNo).then((result) => {
      const request = result.kind === 'found' ? requestToOpen(result.scan.pickedRequests) : null;
      if (!live || request === null) return;
      puToast(t.scan.openedRequest(request.inspectionRequestNo));
      setLotNoDraft('');
      setLotNo(null);
      onOpenRequestRef.current(request.inspectionRequestId);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedLotNo, scanGen]);

  const showsDefects = open && takesDefects(lookup, judgment);
  const needsChangeReason =
    open &&
    judgment === 'ACCEPTED' &&
    judgmentFromItems(measurements.rows, measurements.drafts) === 'REJECTED';
  const changeReasonMissing = needsChangeReason && changeReason.trim() === '';
  // 불량을 빼고 합격하면 뺀 수량이 이유라 사유를 묻지 않는다 — 빼지 않고 저장할 때만 필요하다.
  const opensRemoval =
    judgment === 'ACCEPTED' && canRemoveDefects(lookup) && toDefectInputs(defectRows).length > 0;
  const defectPadTarget = (key: string): PadTarget | null => {
    const row = defectRows.find((each) => each.key === key);
    if (row === undefined || !showsDefects) return null;
    return {
      key: `defect:${key}`,
      label: defectPadLabel(defectRows, key),
      numeric: true,
      value: row.qty,
      set: (next) => {
        if (next.length > QTY_MAX_LENGTH) return;
        setDefectRows((rows) =>
          rows.map((each) => (each.key === key ? { ...each, qty: next } : each)),
        );
      },
    };
  };
  const padOrder: PadPick[] = open
    ? [
        ...padKeysOf(itemForm).map((key): PadPick => ({ kind: 'item', key })),
        ...(showsDefects
          ? defectRows.map((row): PadPick => ({ kind: 'defect', key: row.key }))
          : []),
      ]
    : [];
  const goNextPad = (from: PadPick | null): void => {
    const index =
      from === null
        ? -1
        : padOrder.findIndex((pick) => pick.kind === from.kind && pick.key === from.key);
    const next = index < 0 ? undefined : padOrder[index + 1];
    if (next === undefined) {
      setPadPick(null);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return;
    }
    setPadPick(next);
    setFocusRequest((current) => ({ key: domKeyOf(next), seq: (current?.seq ?? 0) + 1 }));
  };
  const padTarget: PadTarget | null =
    !open || padPick === null
      ? null
      : padPick.kind === 'defect'
        ? defectPadTarget(padPick.key)
        : padPick.kind === 'changeReason'
          ? needsChangeReason
            ? changeReasonPadTarget(changeReason, setChangeReason)
            : null
          : measurementPadTarget(itemForm, padPick.key);

  const missing = missingRequiredCount(measurements.rows, measurements.drafts);
  const defectIncomplete = showsDefects && hasIncompleteDefectRow(defectRows);

  const blockedReason: string | null = (() => {
    if (workerNo === null) return t.bar.worker;
    if (!online) return t.bar.offline;
    if (lotNo === null) return t.bar.scan;
    if (found.isLoading) return t.bar.loading;
    if (lookup === null) return t.bar.scan;
    if (lookup.blockedCode !== null) return t.bar.blocked;
    if (measurements.isLoading) return t.bar.loading;
    if (measurements.hasError) return t.bar.measurement;
    if (judgment === null) return t.bar.judgment;
    if (needsReason && reason === null) return t.bar.reason;
    if (changeReasonMissing && !opensRemoval) return t.bar.changeReason;
    if (defectIncomplete) return t.bar.defects;
    return null;
  })();
  const busy = save.isSaving;
  const canSave = blockedReason === null && !busy && lookup !== null && judgment !== null;

  const send = (removal: RemovalInput | null): void => {
    if (!canSave || workerNo === null || (removal === null && changeReasonMissing)) return;
    setConfirming(false);
    setSaved(null);
    const inspectedAt = new Date().toISOString();
    save.save(
      toLotOqcBody(lookup, {
        judgment,
        reasonCode: reason,
        defectRows,
        measurements: measurements.inputs(inspectedAt),
        inspectedAt,
        removal,
        ...(needsChangeReason && removal === null ? { changeReason: changeReason.trim() } : {}),
      }),
      workerNo,
    );
  };

  const submit = (): void => {
    if (!canSave) return;
    if (needsConfirm(judgment)) setConfirming(true);
    else if (opensRemoval) setRemovalOpen(true);
    else send(null);
  };

  const saveError =
    save.error === null ||
    isRemovalOpen ||
    conflictBlocked !== null ||
    saveCodes.includes(REINSPECTION_REASON_REQUIRED)
      ? null
      : save.error;

  return {
    active: lotNo !== null,
    lotNo,
    online,
    busy,
    canSave,
    blockedReason,
    missing,
    lotNoDraft,
    setLotNoDraft,
    scanRef,
    lotMissing,
    lookupFailed: found.isError,
    lookupLoading: found.isLoading,
    lookupFetching: found.isFetching,
    lookup,
    open,
    planVersionId,
    itemForm,
    showsDefects,
    judgment,
    pickJudgment: (code: LotOqcJudgmentCode) => {
      autoJudgmentRef.current = false;
      setJudgment(code);
    },
    needsReason,
    reasons,
    reason,
    setReason,
    changeReason: needsChangeReason ? { value: changeReason, onChange: setChangeReason } : null,
    changeReasonMissing,
    isChangePad: padPick?.kind === 'changeReason',
    pickChangePad: () => {
      setPadPick({ kind: 'changeReason', key: CHANGE_REASON_KEY });
    },
    defectRows,
    setDefectRows,
    padTarget,
    itemPadKey: padPick?.kind === 'item' ? padPick.key : null,
    defectPadKey: padPick?.kind === 'defect' ? padPick.key : null,
    pickItemPad: (key: string) => {
      setPadPick({ kind: 'item', key });
    },
    pickDefectPad: (key: string) => {
      setPadPick({ kind: 'defect', key });
    },
    padEnter: () => {
      goNextPad(padPick);
    },
    itemEnter: (key: string) => {
      goNextPad({ kind: 'item', key });
    },
    defectEnter: (key: string) => {
      goNextPad({ kind: 'defect', key });
    },
    focusRequest,
    saveCodes,
    conflictBlocked,
    saveError,
    save,
    saved,
    workerNo,
    isRemovalOpen,
    closeRemoval: () => {
      save.clearError();
      setRemovalOpen(false);
    },
    cancel,
    confirming,
    cancelConfirm: () => {
      setConfirming(false);
    },
    find,
    close,
    submit,
    send,
  };
};

export type PopLotOqcForm = ReturnType<typeof usePopLotOqc>;

export const PopLotScan = ({ form, disabled }: { form: PopLotOqcForm; disabled: boolean }) => (
  <>
    <div className="oqc-scan">
      <PuScanField
        bare
        label={t.scan.label}
        ariaLabel={t.scan.label}
        value={form.lotNoDraft}
        onChange={form.setLotNoDraft}
        onSubmit={form.find}
        done={form.lookup !== null}
        autoFocus
        disabled={!form.online || form.busy || disabled}
        inputRef={form.scanRef}
        error={
          form.lotMissing ? t.scan.notFound : form.lookupFailed ? t.scan.loadFailed : undefined
        }
        manual={{ label: t.scan.label }}
      />
    </div>
    {form.saved === null ? null : (
      <PuNote
        tone={
          form.saved.judgment === 'ACCEPTED'
            ? 'ok'
            : form.saved.judgment === 'HELD'
              ? 'warn'
              : 'bad'
        }
        live
        action={
          form.saved.cancelTarget === null ? undefined : (
            <PopLotCancelButton
              small
              form={form.cancel}
              target={form.saved.cancelTarget}
              disabled={form.busy}
            />
          )
        }
      >
        <b>{t.saved[form.saved.judgment](form.saved.itemName)}</b>
        {form.saved.notes.length === 0 ? null : ` ${form.saved.notes.join('. ')}`}
      </PuNote>
    )}
  </>
);

export const PopLotOqcDetail = ({ form }: { form: PopLotOqcForm }) => {
  usePadFocus(form.focusRequest);
  const lookup = form.lookup;

  if (lookup === null) {
    return form.lookupLoading ? (
      <PuNote>{t.bar.loading}</PuNote>
    ) : (
      <PuEmpty icon="box" title={t.lot.empty} />
    );
  }
  if (lookup.blockedCode !== null) {
    const blocked = blockedTextOf(lookup.blockedCode);
    return (
      <>
        <LotHead form={form} lookup={lookup} />
        <PuNote tone="bad">
          <b>{blocked.title}</b> {blocked.detail}
        </PuNote>
      </>
    );
  }
  const lastJudgmentCode = lookup.lastJudgment?.judgmentCode ?? null;

  return (
    <>
      <LotHead form={form} lookup={lookup} />
      <section className="oqc-entry" aria-label={t.entry.section}>
        {form.conflictBlocked !== null && <PuNote tone="bad">{t.errors.changed}</PuNote>}
        {form.itemForm.xrfPartCount > 0 && (
          <PuNote tone="warn">{t.entry.xrfNotRecorded(form.itemForm.xrfPartCount)}</PuNote>
        )}
        <PopItemTable
          form={form.itemForm}
          locked={form.busy}
          targetKey={form.itemPadKey}
          onValueFocus={form.pickItemPad}
          onValueEnter={form.itemEnter}
        />
        {form.showsDefects && (
          <DefectRows
            planVersionId={form.planVersionId}
            rows={form.defectRows}
            onChange={form.setDefectRows}
            disabled={form.busy}
            targetKey={form.defectPadKey}
            onQtyFocus={form.pickDefectPad}
            onQtyEnter={form.defectEnter}
          />
        )}
        <SaveErrorBanner error={form.saveError === null ? null : toApiError(form.saveError)} />
        <PopJudgmentPanel
          label={t.entry.judgment}
          codes={LOT_OQC_JUDGMENTS}
          nameOf={judgmentName}
          value={form.judgment}
          disabled={form.busy}
          onChange={form.pickJudgment}
          changeReason={form.changeReason}
          isChangeTarget={form.isChangePad}
          onChangeFocus={form.pickChangePad}
          reason={
            form.needsReason && lastJudgmentCode !== null
              ? {
                  label: t.entry.reason,
                  placeholder: t.entry.reasonPlaceholder,
                  options: form.reasons.data,
                  value: form.reason,
                  hint: t.entry.reasonHelp(judgmentName(lastJudgmentCode)),
                  error: form.reasons.isError
                    ? t.entry.reasonLoadFailed
                    : form.saveCodes.includes(REINSPECTION_REASON_REQUIRED)
                      ? t.errors.reasonRequired
                      : null,
                  onChange: form.setReason,
                }
              : null
          }
        />
      </section>
    </>
  );
};

export const PopLotOqcBar = ({ form }: { form: PopLotOqcForm }) => (
  <PuActionBar
    label={t.title}
    lead={
      <p
        className={puCx(
          'oqc-next',
          form.blockedReason === null && !form.busy && (form.missing > 0 ? 'is-warn' : 'is-ready'),
        )}
        aria-live="polite"
      >
        {form.busy
          ? t.bar.saving
          : (form.blockedReason ??
            (form.missing > 0 ? t.bar.readyWithMissing(form.missing) : t.bar.ready))}
      </p>
    }
  >
    <PuButton icon="reset" disabled={form.busy} onClick={form.close}>
      {t.bar.reset}
    </PuButton>
    <PuButton variant="primary" disabled={!form.canSave} onClick={form.submit}>
      {t.bar.submit}
    </PuButton>
  </PuActionBar>
);

export const PopLotOqcConfirm = ({ form }: { form: PopLotOqcForm }) =>
  form.confirming && (form.judgment === 'REJECTED' || form.judgment === 'HELD') ? (
    <PuConfirm
      title={t.confirm[form.judgment].title}
      confirmLabel={t.confirm.submit}
      busy={form.busy}
      onConfirm={() => {
        form.send(null);
      }}
      onCancel={form.cancelConfirm}
    >
      {t.confirm[form.judgment].body}
    </PuConfirm>
  ) : null;
