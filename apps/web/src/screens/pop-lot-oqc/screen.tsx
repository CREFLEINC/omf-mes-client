import { messages } from '@omf-mes/i18n';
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
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuConfirm,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKv,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScreen,
  PuSection,
  PuStack,
  PuTiles,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  ShipmentMeasurementSection,
  useShipmentMeasurements,
} from '../oqc-inspection/shipment-measurements';
import { formatDateTime } from '../oqc-inspection/types';
import { useReinspectionReasons } from '../parts-iqc-inspection/reinspection-reason-field';
import { judgeOf, judgmentFromItems, judgmentTone } from '../pop-oqc-inspection/judgment';
import {
  LOT_OQC_JUDGMENTS,
  REINSPECTION_REASON_REQUIRED,
  blockedCodeOfError,
  blockedTextOf,
  errorCodesOf,
  missingRequiredCount,
  needsConfirm,
  needsReinspectionReason,
  stockTotalOf,
  toLotOqcBody,
  withJudgedLot,
  type JudgedLot,
  type LotOqcJudgmentCode,
  type LotOqcLookup,
  judgmentCodeOf,
} from './model';
import { useLotOqcLookup, useSaveLotOqc } from './queries';

import './uniform.css';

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

const HistoryList = ({ list }: { list: readonly JudgedLot[] }) =>
  list.length === 0 ? (
    <PuEmpty icon="list" title={t.history.empty} />
  ) : (
    <ul className="plo-history" aria-label={t.history.section}>
      {list.map((row) => (
        <li key={row.key} className="plo-history__row">
          <span className="plo-history__main">
            <b>{row.itemName}</b>
            <span className="plo-history__sub">
              <span>{row.lotNo}</span>
              <span>{`${formatQty(row.qty)} ${row.uomCode}`}</span>
            </span>
          </span>
          <PuChip tone={judgmentTone(row.judgment)}>{judgmentName(row.judgment)}</PuChip>
        </li>
      ))}
    </ul>
  );

const DefectRows = ({
  planVersionId,
  rows,
  onChange,
  disabled,
}: {
  planVersionId: number | null;
  rows: readonly DefectRowDraft[];
  onChange: (rows: DefectRowDraft[]) => void;
  disabled: boolean;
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
              value={row.qty}
              disabled={disabled}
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

export const PopLotOqcScreen = () => {
  const titleId = useId();
  const reasonId = useId();
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || workerSession?.worker.workerNo?.trim() || null;
  const online = usePopOnline();

  const [lotNoDraft, setLotNoDraft] = useState('');
  const [lotNo, setLotNo] = useState<string | null>(null);
  const [scanGen, setScanGen] = useState(0);
  const [judgment, setJudgment] = useState<LotOqcJudgmentCode | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [history, setHistory] = useState<JudgedLot[]>([]);
  const [saved, setSaved] = useState<SavedNotice | null>(null);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 항목 입력이 바뀐 때만 판정을 다시 정한다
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
  };

  const save = useSaveLotOqc((result) => {
    if (lookup !== null) {
      setHistory((list) =>
        withJudgedLot(list, {
          key: `${String(result.inspectionResultId)}`,
          itemName: lookup.itemName,
          lotNo: lookup.lotNo,
          qty: stockTotalOf(lookup),
          uomCode: lookup.uomCode,
          judgment: result.overallJudgmentCode,
        }),
      );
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

  const find = (raw: string): void => {
    const next = raw.trim();
    setLotNoDraft(next);
    setSaved(null);
    save.reset();
    clearEntry();
    setScanGen((gen) => gen + 1);
    setLotNo(next === '' ? null : next);
  };

  useEffect(() => {
    if (lotMissing) setLotNoDraft('');
  }, [lotMissing]);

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

  const hasInput = lotNoDraft !== '' || lotNo !== null;
  const lastJudgmentCode = lookup?.lastJudgment?.judgmentCode ?? null;
  const saveError =
    save.error === null ||
    conflictBlocked !== null ||
    saveCodes.includes(REINSPECTION_REASON_REQUIRED)
      ? null
      : save.error;

  const lead = (
    <p
      className={puCx('plo-next', blockedReason === null && !busy && 'is-ready')}
      aria-live="polite"
    >
      {busy ? t.bar.saving : (blockedReason ?? t.bar.ready)}
    </p>
  );

  return (
    <PuScreen
      className="plo-screen"
      labelledBy={titleId}
      actionBar={
        <PuActionBar label={t.title} lead={lead}>
          <PuButton
            icon="reset"
            disabled={!hasInput || busy}
            onClick={() => {
              find('');
            }}
          >
            {t.bar.reset}
          </PuButton>
          <PuButton variant="primary" disabled={!canSave} onClick={submit}>
            {t.bar.submit}
          </PuButton>
        </PuActionBar>
      }
    >
      <h1 id={titleId} className="visually-hidden">
        {t.title}
      </h1>
      <PuCols variant="list" className="plo-cols">
        <PuStack className="plo-left">
          <PuSection grow={false}>
            <PuScanField
              label={t.scan.label}
              ariaLabel={t.scan.label}
              required
              value={lotNoDraft}
              onChange={setLotNoDraft}
              onSubmit={find}
              done={lookup !== null}
              autoFocus
              disabled={!online || busy}
              inputRef={scanRef}
              error={lotMissing ? t.scan.notFound : found.isError ? t.scan.loadFailed : undefined}
              manual={{ label: t.scan.label }}
            />
          </PuSection>
          {saved === null ? null : (
            <PuNote
              tone={
                saved.judgment === 'ACCEPTED' ? 'ok' : saved.judgment === 'HELD' ? 'warn' : 'bad'
              }
              live
            >
              <b>{t.saved[saved.judgment](saved.itemName)}</b>
              {saved.nonconformanceNo === null ? null : (
                <> {t.saved.nonconformance(saved.nonconformanceNo)}</>
              )}
            </PuNote>
          )}
          <PuSection title={t.lot.section} grow={false}>
            {lookup === null ? (
              <PuEmpty icon="box" title={t.lot.empty} />
            ) : (
              <LotCard lookup={lookup} />
            )}
          </PuSection>
          <PuSection
            title={t.history.section}
            meta={history.length === 0 ? undefined : t.history.count(history.length)}
            className="plo-history-card"
          >
            <HistoryList list={history} />
          </PuSection>
        </PuStack>

        <PuSection title={t.entry.section} disabled={!open} className="plo-entry">
          {!open ? (
            <PuEmpty icon="list" title={lookup === null ? t.lot.empty : t.entry.empty} />
          ) : (
            <div className="plo-entry__body">
              {conflictBlocked === null ? null : <PuNote tone="bad">{t.errors.changed}</PuNote>}
              {measurements.xrfPartCount === 0 ? null : <PuNote tone="warn">{t.bar.xrf}</PuNote>}
              <div className="plo-entry__items">
                <ShipmentMeasurementSection form={itemForm} locked={busy} />
              </div>
              <PuField label={t.entry.judgment} required>
                <PuTiles
                  label={t.entry.judgment}
                  cols={3}
                  value={judgment}
                  disabled={busy}
                  options={LOT_OQC_JUDGMENTS.map((code) => ({
                    value: code,
                    label: judgmentName(code),
                    judge: judgeOf(code),
                  }))}
                  onChange={(code) => {
                    autoJudgmentRef.current = false;
                    setJudgment(code);
                  }}
                />
              </PuField>
              {needsReason && lastJudgmentCode !== null ? (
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
                    options={reasons.data ?? []}
                    value={reason}
                    disabled={busy || reasons.data === undefined}
                    invalid={reason === null}
                    onChange={setReason}
                  />
                  {reasons.isError ? <PuNote tone="bad">{t.entry.reasonLoadFailed}</PuNote> : null}
                  {saveCodes.includes(REINSPECTION_REASON_REQUIRED) ? (
                    <PuNote tone="bad">{t.errors.reasonRequired}</PuNote>
                  ) : null}
                </PuField>
              ) : null}
              {judgment === 'REJECTED' ? (
                <DefectRows
                  planVersionId={planVersionId}
                  rows={defectRows}
                  onChange={setDefectRows}
                  disabled={busy}
                />
              ) : null}
              <SaveErrorBanner error={saveError === null ? null : toApiError(saveError)} />
            </div>
          )}
        </PuSection>
      </PuCols>

      {confirming && judgment !== null && (judgment === 'REJECTED' || judgment === 'HELD') ? (
        <PuConfirm
          title={t.confirm[judgment].title}
          confirmLabel={t.confirm.submit}
          busy={busy}
          onConfirm={send}
          onCancel={() => {
            setConfirming(false);
          }}
        >
          {t.confirm[judgment].body}
        </PuConfirm>
      ) : null}
    </PuScreen>
  );
};
