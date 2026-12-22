import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import {
  emptyDefectRow,
  hasIncompleteDefectRow,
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
  PuField,
  PuInput,
  PuKv,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuSection,
  PuTiles,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import {
  ShipmentMeasurementSection,
  useShipmentMeasurements,
} from '../oqc-inspection/shipment-measurements';
import { formatDateTime } from '../oqc-inspection/types';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { oqcInspectionKeys, useLotLookup } from '../oqc-inspection/queries';
import { judgeOf, judgmentFromItems, judgmentTone } from './judgment';
import {
  LOT_OQC_JUDGMENTS,
  REINSPECTION_REASON_REQUIRED,
  blockedCodeOfError,
  blockedTextOf,
  errorCodesOf,
  missingRequiredCount,
  needsConfirm,
  needsReinspectionReason,
  requestToOpen,
  toLotOqcBody,
  type LotOqcJudgmentCode,
  type LotOqcLookup,
  judgmentCodeOf,
} from './lot-model';
import { useLotOqcLookup, useSaveLotOqc } from './lot-queries';
import {
  measurementPadTarget,
  padKeysOf,
  usePadFocus,
  type PadFocusRequest,
  type PadTarget,
} from './pad';

const t = messages.popLotOqc;
const judgmentNames = messages.oqcInspection.shipment.judgments;

const judgmentName = (code: string): string =>
  code === 'ACCEPTED' || code === 'REJECTED' || code === 'HELD' ? judgmentNames[code] : code;

const QTY_MAX_LENGTH = 12;

interface SavedNotice {
  judgment: LotOqcJudgmentCode;
  itemName: string;
  nonconformanceNo: string | null;
}

const LotCard = ({ lookup }: { lookup: LotOqcLookup }) => {
  const last = lookup.lastJudgment;
  const blocked = lookup.blockedCode === null ? null : blockedTextOf(lookup.blockedCode);
  const stocks =
    lookup.stocks.length === 0
      ? t.lot.noStock
      : lookup.stocks
          .map((stock) =>
            t.lot.stockLine(stock.warehouseName, formatQty(stock.qty), lookup.uomCode),
          )
          .join(', ');

  return (
    <div className="plo-lot">
      <div className="plo-lot__title">
        <b>{`${lookup.itemName} (${lookup.itemCode})`}</b>
        {last === null ? null : (
          <PuChip tone={judgmentTone(last.judgmentCode)}>
            {t.lot.lastJudgment(last.round, judgmentName(last.judgmentCode))}
          </PuChip>
        )}
      </div>
      <PuKv
        items={[
          { label: t.lot.lotNo, value: lookup.lotNo },
          { label: t.lot.stock, value: stocks },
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
        ]}
      />
      {blocked === null ? null : (
        <PuNote tone="bad">
          <b>{blocked.title}</b> {blocked.detail}
        </PuNote>
      )}
    </div>
  );
};

type PadPick = { kind: 'item' | 'defect'; key: string };

const DEFECT_PAD_PREFIX = 'defect:';

const domKeyOf = (pick: PadPick): string =>
  pick.kind === 'item' ? pick.key : `${DEFECT_PAD_PREFIX}${pick.key}`;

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
    <PuField label={t.entry.defects} optional={t.entry.defectsOptional}>
      <div className="plo-defects">
        {choices.isError ? <PuNote tone="bad">{t.entry.defectsLoadFailed}</PuNote> : null}
        {rows.map((row) => (
          <div key={row.key} className="plo-defects__row">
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
      </div>
    </PuField>
  );
};

export const usePopLotOqc = ({
  workerNo,
  onScan,
  onOpenRequest,
}: {
  workerNo: string | null;
  onScan: () => void;
  onOpenRequest: (inspectionRequestId: number) => void;
}) => {
  const online = usePopOnline();
  const queryClient = useQueryClient();
  const findPicked = useLotLookup();

  const [lotNoDraft, setLotNoDraft] = useState('');
  const [lotNo, setLotNo] = useState<string | null>(null);
  const [scanGen, setScanGen] = useState(0);
  const [judgment, setJudgment] = useState<LotOqcJudgmentCode | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>([]);
  const [confirming, setConfirming] = useState(false);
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

  const needsReason = open && needsReinspectionReason(lookup);
  const reasons = useReinspectionReasons(needsReason);

  const clearEntry = (): void => {
    autoJudgmentRef.current = false;
    setJudgment(null);
    setReason(null);
    setDefectRows([]);
    setConfirming(false);
    setPadPick(null);
  };

  const save = useSaveLotOqc((result) => {
    if (lookup !== null) {
      const savedJudgment = judgmentCodeOf(result.overallJudgmentCode);
      setSaved({
        judgment: savedJudgment,
        itemName: lookup.itemName,
        nonconformanceNo: result.nonconformanceNo,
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
  useEffect(() => {
    if (conflictBlocked !== null) void refetchLookup();
  }, [conflictBlocked, refetchLookup]);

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

  const defectPadTarget = (key: string): PadTarget | null => {
    const row = defectRows.find((each) => each.key === key);
    if (row === undefined || judgment !== 'REJECTED') return null;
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
        ...(judgment === 'REJECTED'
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
        : measurementPadTarget(itemForm, padPick.key);

  const missing = missingRequiredCount(measurements.rows, measurements.drafts);
  const defectIncomplete = judgment === 'REJECTED' && hasIncompleteDefectRow(defectRows);

  const blockedReason: string | null = (() => {
    if (workerNo === null) return t.bar.worker;
    if (!online) return t.bar.offline;
    if (lotNo === null) return t.bar.scan;
    if (found.isLoading) return t.bar.loading;
    if (lookup === null) return t.bar.scan;
    if (lookup.blockedCode !== null) return t.bar.blocked;
    if (measurements.isLoading) return t.bar.loading;
    if (measurements.xrfPartCount > 0) return t.bar.xrf;
    if (measurements.hasError) return t.bar.measurement;
    if (missing > 0) return t.bar.items(missing);
    if (judgment === null) return t.bar.judgment;
    if (needsReason && reason === null) return t.bar.reason;
    if (defectIncomplete) return t.bar.defects;
    return null;
  })();
  const busy = save.isSaving;
  const canSave = blockedReason === null && !busy && lookup !== null && judgment !== null;

  const send = (): void => {
    if (!canSave || workerNo === null) return;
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
      }),
      workerNo,
    );
  };

  const submit = (): void => {
    if (!canSave) return;
    if (needsConfirm(judgment)) setConfirming(true);
    else send();
  };

  const saveError =
    save.error === null ||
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
    lotNoDraft,
    setLotNoDraft,
    scanRef,
    lotMissing,
    lookupFailed: found.isError,
    lookupLoading: found.isLoading,
    lookup,
    open,
    planVersionId,
    itemForm,
    judgment,
    pickJudgment: (code: LotOqcJudgmentCode) => {
      autoJudgmentRef.current = false;
      setJudgment(code);
    },
    needsReason,
    reasons,
    reason,
    setReason,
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
    saved,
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
    <PuSection grow={false}>
      <PuScanField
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
    </PuSection>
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
      >
        <b>{t.saved[form.saved.judgment](form.saved.itemName)}</b>
        {form.saved.nonconformanceNo === null ? null : (
          <> {t.saved.nonconformance(form.saved.nonconformanceNo)}</>
        )}
      </PuNote>
    )}
  </>
);

export const PopLotOqcDetail = ({ form }: { form: PopLotOqcForm }) => {
  const reasonId = useId();
  usePadFocus(form.focusRequest);
  const lookup = form.lookup;
  const lastJudgmentCode = lookup?.lastJudgment?.judgmentCode ?? null;

  if (lookup === null) {
    return form.lookupLoading ? (
      <PuNote>{t.bar.loading}</PuNote>
    ) : (
      <PuEmpty icon="box" title={t.lot.empty} />
    );
  }

  return (
    <div className="plo-entry__body">
      <LotCard lookup={lookup} />
      {!form.open ? null : (
        <>
          {form.conflictBlocked === null ? null : <PuNote tone="bad">{t.errors.changed}</PuNote>}
          {form.itemForm.xrfPartCount === 0 ? null : <PuNote tone="warn">{t.bar.xrf}</PuNote>}
          <div className="plo-entry__items">
            <ShipmentMeasurementSection
              form={form.itemForm}
              locked={form.busy}
              targetKey={form.itemPadKey}
              onValueFocus={form.pickItemPad}
              onValueEnter={form.itemEnter}
            />
          </div>
          <PuField label={t.entry.judgment} required>
            <PuTiles
              label={t.entry.judgment}
              cols={3}
              value={form.judgment}
              disabled={form.busy}
              options={LOT_OQC_JUDGMENTS.map((code) => ({
                value: code,
                label: judgmentName(code),
                judge: judgeOf(code),
              }))}
              onChange={form.pickJudgment}
            />
          </PuField>
          {form.needsReason && lastJudgmentCode !== null ? (
            <PuField
              label={t.entry.reason}
              required
              htmlFor={reasonId}
              aside={t.entry.reasonHelp(judgmentName(lastJudgmentCode))}
            >
              <PopSelect
                id={reasonId}
                aria-label={t.entry.reason}
                placeholder={t.entry.reasonPlaceholder}
                options={form.reasons.data ?? []}
                value={form.reason}
                disabled={form.busy || form.reasons.data === undefined}
                invalid={form.reason === null}
                onChange={form.setReason}
              />
              {form.reasons.isError ? <PuNote tone="bad">{t.entry.reasonLoadFailed}</PuNote> : null}
              {form.saveCodes.includes(REINSPECTION_REASON_REQUIRED) ? (
                <PuNote tone="bad">{t.errors.reasonRequired}</PuNote>
              ) : null}
            </PuField>
          ) : null}
          {form.judgment === 'REJECTED' ? (
            <DefectRows
              planVersionId={form.planVersionId}
              rows={form.defectRows}
              onChange={form.setDefectRows}
              disabled={form.busy}
              targetKey={form.defectPadKey}
              onQtyFocus={form.pickDefectPad}
              onQtyEnter={form.defectEnter}
            />
          ) : null}
          <SaveErrorBanner error={form.saveError === null ? null : toApiError(form.saveError)} />
        </>
      )}
    </div>
  );
};

export const PopLotOqcBar = ({ form }: { form: PopLotOqcForm }) => (
  <PuActionBar
    label={t.title}
    lead={
      <p
        className={puCx('plo-next', form.blockedReason === null && !form.busy && 'is-ready')}
        aria-live="polite"
      >
        {form.busy ? t.bar.saving : (form.blockedReason ?? t.bar.ready)}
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
      onConfirm={form.send}
      onCancel={form.cancelConfirm}
    >
      {t.confirm[form.judgment].body}
    </PuConfirm>
  ) : null;
