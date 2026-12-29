import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { aliasedPathOf, useLocationLineages } from '../../patterns/locations';
import { isLongLotLabel, listLotNos } from '../../patterns/lot-short-no';
import { useItem } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { QtyPanel } from '../../patterns/qty-panel';
import { ApiRequestError } from '../../patterns/request';
import { ScanZone } from '../../patterns/scan-zone';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import {
  addVerdictOf,
  errorCodesOf,
  fitsWarehouse,
  modeTextOf,
  reasonTextOf,
  rejectionTextOf,
  toDirectDraft,
  totalQtyText,
  verdictKindOf,
  verdictTextOf,
  warehouseTypeFor,
  type LocationCheck,
  type PendingLot,
  type PendingLotLookup,
  type PutawayDirectResult,
} from './direct';
import { DesignatedTree } from './designated-tree';
import { LotMenu } from './lot-menu';
import { PlacedTable, type PlacedRow } from './placed-table';
import { PutAwayPlace } from './put-away-place';
import {
  boxesOf,
  countsBoxes,
  dividesQty,
  entryOf,
  initialModeOf,
  initialTextOf,
  lotAfter,
  partlyPutAway,
  remainingBoxesOf,
  switchedTextOf,
  type EntryMode,
  type PutawayEntry,
} from './putaway-entry';
import {
  useCheckLocation,
  useLookupPendingLot,
  useTerminalWarehouse,
  useWarehouseFacts,
} from './queries';
import '../../patterns/lot-table.css';
import '../../patterns/list-box.css';

const t = messages.putaway;
const d = messages.putaway.direct;
const required = messages.common.required;

export type DirectOutcome = 'queued' | 'sent' | 'rejected';

export interface DirectRecorded {
  key: string;
  lotNo: string;
  itemCode: string;
  placeName: string;
  qty: string;
  outcome: DirectOutcome;
  note: string | null;
  mode: string | null;
  reason?: string | null;
}

export interface DirectSummary extends DirectRecorded {
  lines: string[];
  count?: { done: number; total: number };
}

type Check =
  | { code: string; kind: 'checking' }
  | { code: string; kind: 'failed'; error: unknown }
  | { code: string; kind: 'verdict'; check: LocationCheck }
  | { code: string; kind: 'reason'; reasonCode: string }
  | {
      code: string;
      kind: 'notice';
      variant: 'warning' | 'error';
      title: string;
      detail?: string;
      putAway?: PutAway;
    };

const reasonCodeOf = (error: unknown): string | null => {
  if (!(error instanceof ApiRequestError)) return null;
  const api = error.apiError;
  if (api.kind === 'network' || api.status !== 409) return null;
  const codes =
    api.kind === 'validation' || api.kind === 'stateLocked'
      ? api.errors.map((item) => item.code)
      : api.code === undefined
        ? []
        : [api.code];

  return codes.find((code) => reasonTextOf(code) !== null) ?? null;
};

const wrongWarehouseText = (expectedType: string | null): string =>
  expectedType === 'MATERIAL'
    ? d.wrongWarehouse.MATERIAL
    : expectedType === 'PRODUCT'
      ? d.wrongWarehouse.PRODUCT
      : d.wrongWarehouse.other;

type PutAway = NonNullable<PendingLotLookup['putAway']>;

const numberText = (value: number): string =>
  value.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

const fieldIdOf = (mode: EntryMode): string => `putaway-qty-${mode.toLowerCase()}`;

export interface PendingLotPanelProps {
  found: PendingLotLookup & { lot: PendingLot };
  more?: readonly PendingLot[];
  workerNo: string;
  onClose: () => void;
  onRecorded: (recorded: DirectRecorded[], summary: DirectSummary) => void;
  onPartRecorded: (recorded: DirectRecorded[]) => void;
  onPadOpen: (open: boolean) => void;
}

export const PendingLotPanel = ({
  found,
  more = [],
  workerNo,
  onClose,
  onRecorded,
  onPartRecorded,
  onPadOpen,
}: PendingLotPanelProps) => {
  const failureText = useLoadFailure();
  const navigate = useNavigate();
  const { enqueue, flush, isRejected } = useOutbox();
  const checkLocation = useCheckLocation();
  const lookupPendingLot = useLookupPendingLot();
  const warehouseOf = useWarehouseFacts();
  const terminalWarehouse = useTerminalWarehouse();
  const [lots, setLots] = useState<PendingLot[]>(() => [
    found.lot,
    ...more.filter((each) => addVerdictOf([found.lot], each) === 'ok'),
  ]);
  const lotsRef = useRef(lots);
  lotsRef.current = lots;
  const [addedId, setAddedId] = useState<number | null>(null);
  const lot = lots[0] ?? found.lot;
  const many = lots.length > 1;
  const item = useItem(lot.itemId);
  const expectedType = warehouseTypeFor(item.data?.itemTypeCode);
  const defective = lot.lotStatusCode === 'DEFECTIVE';
  const fits = (warehouseId: number | undefined): boolean =>
    warehouseId === undefined || fitsWarehouse(expectedType, defective, warehouseOf(warehouseId));
  const designated = (found.designated ?? []).filter((group) => fits(group.warehouseId));
  const fallbackWarehouse =
    terminalWarehouse !== null &&
    terminalWarehouse !== undefined &&
    warehouseOf(terminalWarehouse.warehouseId) !== undefined &&
    fits(terminalWarehouse.warehouseId)
      ? terminalWarehouse
      : null;
  const [check, setCheck] = useState<Check | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const checkSeq = useRef(0);
  const inFlight = useRef(false);
  const [mode, setMode] = useState<EntryMode>(() => initialModeOf(found.lot));
  const [text, setText] = useState(() => initialTextOf(found.lot, initialModeOf(found.lot)));
  const [padOpen, setPadOpen] = useState(false);
  const [placedHere, setPlacedHere] = useState<PlacedRow[]>([]);
  const [placedNote, setPlacedNote] = useState<{ title: string; queued: boolean } | null>(null);
  const sizable = !many && dividesQty(lot);
  const entry = sizable ? entryOf(lot, mode, text) : null;
  const byBox = mode === 'BOX';
  const restBoxes = sizable ? remainingBoxesOf(lot) : null;
  const partly = !many && (placedHere.length > 0 || partlyPutAway(lot));
  const qtyOf = (each: PendingLot) => `${String(each.qty)} ${each.uomCode}`;
  const amountText = (amount: number, boxes: number | null): string =>
    boxes === null
      ? totalQtyText([{ qty: amount, uomCode: lot.uomCode }])
      : `${d.boxCount(numberText(boxes))} ${totalQtyText([{ qty: amount, uomCode: lot.uomCode }])}`;
  const qty = many
    ? totalQtyText(lots)
    : restBoxes === null
      ? qtyOf(lot)
      : amountText(lot.qty, restBoxes);
  const placedRows: PlacedRow[] = many
    ? []
    : [
        ...(lot.putAways ?? []).map((each): PlacedRow => ({
          key: `receipt-${String(each.goodsReceiptId)}`,
          locationCode: each.locationCode,
          name: null,
          qty: each.qty,
          boxes: boxesOf(each.qty, lot),
        })),
        ...placedHere,
      ];
  const shortNos = listLotNos(lots.map((each) => each.lotNo));
  const shortOf = (lotNo: string) => shortNos.get(lotNo) ?? lotNo;

  const verdict = check?.kind === 'verdict' ? check.check : null;
  const wrongWarehouse =
    verdict !== null &&
    verdictKindOf(verdict.verdictCode) !== 'blocked' &&
    !fits(verdict.warehouseId);
  const kind =
    verdict === null ? null : wrongWarehouse ? 'blocked' : verdictKindOf(verdict.verdictCode);
  const settled = kind === 'record' || kind === 'confirm';
  const padShown = padOpen && sizable && settled;

  useEffect(() => {
    onPadOpen(padShown);

    return () => {
      onPadOpen(false);
    };
  }, [padShown, onPadOpen]);

  const rescan = () => {
    checkSeq.current += 1;
    setCheck(null);
    setSaveFailed(false);
    setPadOpen(false);
  };

  useBackStep(menuOpen, () => {
    setMenuOpen(false);
  });
  useBackStep(!menuOpen && check !== null, rescan);
  useBackStep(!menuOpen && check === null, onClose);
  useBackStep(padShown, () => {
    setPadOpen(false);
  });

  const record = async (
    target: LocationCheck,
    confirmUndesignated: boolean,
    part: PutawayEntry | null,
  ) => {
    const locationId = target.locationId;
    if (locationId === undefined || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setSaveFailed(false);
    const targets = lotsRef.current;
    const now = new Date();
    const entries: { lot: PendingLot; entry: ReturnType<typeof toDirectDraft> }[] = [];
    const divided = part !== null && part.rest !== null ? part : null;

    setPadOpen(false);

    try {
      for (const each of targets) {
        const entry = toDirectDraft(
          each,
          { locationId, name: placeNameOf(target) },
          confirmUndesignated,
          now,
          workerNo,
          divided?.qty,
        );
        try {
          await enqueue(entry);
        } catch {
          setSaveFailed(true);
          playErrorTone();
          break;
        }
        entries.push({ lot: each, entry });
      }

      if (entries.length === 0) {
        return;
      }

      const result = await flush().catch(() => null);
      const recorded = entries.map(({ lot: each, entry }): DirectRecorded => {
        const mine = (one: { idempotencyKey: string }) =>
          one.idempotencyKey === entry.idempotencyKey;
        const rejection = result?.rejected.find((one) => mine(one.entry));
        const outcome: DirectOutcome =
          rejection !== undefined || isRejected(entry.idempotencyKey)
            ? 'rejected'
            : result === null || result.remaining.some(mine)
              ? 'queued'
              : 'sent';
        const response = result?.responses.get(entry.idempotencyKey) as
          PutawayDirectResult | undefined;

        return {
          key: entry.idempotencyKey,
          lotNo: each.lotNo,
          itemCode: each.itemCode,
          placeName: placeNameOf(target),
          qty:
            divided === null
              ? qtyOf(each)
              : totalQtyText([{ qty: divided.qty, uomCode: each.uomCode }]),
          outcome,
          note:
            outcome === 'sent' && response !== undefined
              ? d.receipt(response.goodsReceiptNo, response.warehouseName)
              : null,
          mode:
            outcome === 'rejected'
              ? null
              : modeTextOf(
                  response?.putawayModeCode ??
                    (confirmUndesignated ? 'UNDESIGNATED' : 'DESIGNATED'),
                ),
          reason: rejection === undefined ? null : rejectionTextOf(errorCodesOf(rejection.error)),
        };
      });

      const rejected = recorded.filter((each) => each.outcome === 'rejected');
      const outcome: DirectOutcome =
        rejected.length > 0
          ? 'rejected'
          : recorded.some((each) => each.outcome === 'queued')
            ? 'queued'
            : 'sent';

      if (outcome === 'rejected') {
        playErrorTone();
      } else {
        signal(outcome === 'sent' ? 'confirm' : 'warn');
      }

      const [first] = recorded;
      if (first === undefined) return;

      const [current] = targets;
      if (divided !== null && divided.rest !== null && current !== undefined) {
        const response = result?.responses.get(first.key) as PutawayDirectResult | undefined;
        const remaining = response?.remainingQty ?? divided.rest.qty;

        if (first.outcome !== 'rejected' && remaining > 0) {
          const placeName = placeNameOf(target);

          setLots([lotAfter(current, remaining)]);
          setAddedId(null);
          setPlacedHere((prev) => [
            ...prev,
            {
              key: first.key,
              locationCode: target.locationCode,
              name: placeName,
              qty: divided.qty,
              boxes: divided.boxCount,
            },
          ]);
          setPlacedNote({
            title:
              byBox && divided.boxCount !== null
                ? d.placedBoxes(placeName, numberText(divided.boxCount))
                : d.placedQty(
                    placeName,
                    totalQtyText([{ qty: divided.qty, uomCode: current.uomCode }]),
                  ),
            queued: first.outcome === 'queued',
          });
          checkSeq.current += 1;
          setCheck(null);
          onPartRecorded(recorded);

          return;
        }
      }

      const summary: DirectSummary =
        targets.length === 1
          ? { ...first, lines: [] }
          : {
              ...first,
              key: recorded.map((each) => each.key).join(','),
              qty: d.lotsQty(targets.length, totalQtyText(targets)),
              outcome,
              note: null,
              mode: null,
              reason: null,
              lines: rejected.map((each) =>
                [shortOf(each.lotNo), each.reason ?? t.rejected.title].join(' '),
              ),
              count: { done: recorded.length - rejected.length, total: targets.length },
            };

      onRecorded(recorded, summary);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const addLot = async (code: string, seq: number, notFound: LocationCheck) => {
    let answer: PendingLotLookup;
    try {
      answer = await lookupPendingLot(code);
    } catch (error) {
      if (seq !== checkSeq.current) return;
      setCheck({ code, kind: 'failed', error });
      playErrorTone();
      return;
    }

    if (seq !== checkSeq.current) return;

    if (!answer.found) {
      setCheck({ code, kind: 'verdict', check: notFound });
      playErrorTone();
      return;
    }

    if (!answer.eligible || answer.lot === undefined) {
      const reasonCode = answer.reasonCode ?? 'NOT_INBOUND';
      setCheck({
        code,
        kind: 'notice',
        variant: 'error',
        title: reasonTextOf(reasonCode) ?? reasonCode,
        ...(answer.putAway === undefined ? {} : { putAway: answer.putAway }),
      });
      playErrorTone();
      return;
    }

    const next = answer.lot;
    const verdict = addVerdictOf(lotsRef.current, next);
    if (verdict === 'ok') {
      setLots((prev) => [...prev, next]);
      setAddedId(next.lotId);
      setCheck(null);
      signal('confirm');
      return;
    }

    setCheck({
      code,
      kind: 'notice',
      variant: verdict === 'alreadyListed' ? 'warning' : 'error',
      title: d[verdict],
      ...(verdict === 'sameItemOnly' ? { detail: `${next.itemCode} ${next.itemName}` } : {}),
    });
    if (verdict === 'alreadyListed') {
      signal('warn');
    } else {
      playErrorTone();
    }
  };

  const judge = async (code: string) => {
    if (code === '') return;
    checkSeq.current += 1;
    const seq = checkSeq.current;
    setSaveFailed(false);
    setPlacedNote(null);
    setPadOpen(false);

    if (lotsRef.current.some((each) => each.lotNo === code)) {
      setCheck({ code, kind: 'notice', variant: 'warning', title: d.alreadyListed });
      signal('warn');
      return;
    }

    setCheck({ code, kind: 'checking' });

    let answer: LocationCheck;
    try {
      answer = await checkLocation(lot.lotId, code);
    } catch (error) {
      if (seq !== checkSeq.current) return;
      const reasonCode = reasonCodeOf(error);
      setCheck(
        reasonCode === null
          ? { code, kind: 'failed', error }
          : { code, kind: 'reason', reasonCode },
      );
      playErrorTone();
      return;
    }

    if (seq !== checkSeq.current) return;

    if (answer.verdictCode === 'NOT_FOUND') {
      await addLot(code, seq, answer);
      return;
    }

    const [current] = lotsRef.current;
    if (current !== undefined) {
      setMode(initialModeOf(current));
      setText(initialTextOf(current, initialModeOf(current)));
    }
    setCheck({ code, kind: 'verdict', check: answer });

    if (verdictKindOf(answer.verdictCode) === 'record' && fits(answer.warehouseId)) {
      signal('confirm');
    } else {
      playErrorTone();
    }
  };

  const locationField = useScanField({
    onScan: (value) => {
      void judge(value.trim());
    },
  });

  const dismissCheck = { onDismiss: rescan, dismissLabel: t.result.close };
  const idle =
    check === null ||
    check.kind === 'checking' ||
    check.kind === 'failed' ||
    check.kind === 'notice';

  const verdictLocationId = verdict?.locationId;
  const lineageOf = useLocationLineages(verdictLocationId === undefined ? [] : [verdictLocationId]);
  const placeNameOf = (target: LocationCheck): string => {
    const lineage = target.locationId === undefined ? undefined : lineageOf(target.locationId);
    const alias = found.designated
      ?.flatMap((warehouse) => warehouse.locations)
      .find((location) => location.locationId === target.locationId)?.aliasName;

    return lineage?.at(-1) ?? alias ?? target.locationCode;
  };
  const where = (target: LocationCheck) => (
    <>
      <span className="putaway__verdict-line putaway__scanned">{placeNameOf(target)}</span>
      {target.locationPath === undefined ? null : (
        <span className="putaway__verdict-line putaway__path">
          {aliasedPathOf(
            target.locationPath,
            target.locationId === undefined ? undefined : lineageOf(target.locationId),
          )}
        </span>
      )}
    </>
  );

  return (
    <>
      <ScanZone
        field={locationField}
        label={required(t.location.scanLabel)}
        prompt={t.location.scanPlaceholder}
      />
      <div className="putaway__task-wrap">
        <TaskHeader
          fields={[
            { label: t.tasks.itemLabel, value: lot.itemCode, strong: true },
            { label: t.tasks.itemNameLabel, value: lot.itemName, caption: true },
            {
              label: d.statusLabel,
              value: lot.lotStatusCode === 'DEFECTIVE' ? d.defective : d.normal,
            },
            { label: partly ? d.restLabel : d.qtyLabel, value: qty },
            ...(many
              ? []
              : [
                  ...(lot.inboundLotNo === undefined
                    ? []
                    : [{ label: d.inboundLotLabel, value: lot.inboundLotNo, code: true }]),
                  { label: d.lotLabel, value: lot.lotNo, code: true },
                ]),
          ]}
          action={{
            icon: 'more_vert',
            label: d.more,
            onClick: () => {
              setMenuOpen((open) => !open);
            },
          }}
        />
        {menuOpen ? (
          <LotMenu
            label={d.more}
            onClose={() => {
              setMenuOpen(false);
            }}
            items={[
              ...(many
                ? []
                : [
                    {
                      icon: 'move_to_inbox',
                      label: messages.temporaryPutaway.lot.open,
                      onSelect: () => {
                        void navigate('/temporary-putaway', {
                          state: { pendingLot: { ...found, lot } },
                        });
                      },
                    },
                  ]),
              { icon: 'list', label: d.change, onSelect: onClose },
            ]}
          />
        ) : null}
      </div>

      <section className="putaway__section" aria-label={t.location.legend}>
        {placedNote === null ? null : (
          <AlertBanner
            className="putaway__verdict"
            variant={placedNote.queued ? 'warning' : 'success'}
            title={placedNote.title}
            onDismiss={() => {
              setPlacedNote(null);
            }}
            dismissLabel={t.result.close}
          >
            {placedNote.queued ? (
              <span className="putaway__verdict-line">{d.placedQueued}</span>
            ) : null}
          </AlertBanner>
        )}
        {check?.kind === 'checking' ? <p role="status">{d.checking}</p> : null}
        {check?.kind === 'failed' ? (
          <FailureBanner
            variant="error"
            title={failureText(check.error, d.checkFailed)}
            {...dismissCheck}
          />
        ) : null}

        {check?.kind === 'reason' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="error"
            title={reasonTextOf(check.reasonCode) ?? check.reasonCode}
            {...dismissCheck}
          >
            <span className="putaway__verdict-line">{d.notRecorded}</span>
          </AlertBanner>
        ) : null}

        {check?.kind === 'notice' ? (
          <AlertBanner
            className="putaway__verdict"
            variant={check.variant}
            title={check.title}
            {...dismissCheck}
          >
            {check.detail === undefined ? null : (
              <span className="putaway__verdict-line">{check.detail}</span>
            )}
            {check.putAway === undefined ? null : <PutAwayPlace putAway={check.putAway} />}
          </AlertBanner>
        ) : null}

        {verdict !== null && kind === 'record' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="success"
            title={d.verdict.DESIGNATED}
            {...dismissCheck}
          >
            {where(verdict)}
          </AlertBanner>
        ) : null}

        {verdict !== null && kind === 'confirm' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="warning"
            title={d.verdict.UNDESIGNATED}
            {...dismissCheck}
          >
            {where(verdict)}
            {verdict.designationAddable ? (
              <span className="putaway__verdict-line">{d.addsDesignation(lot.itemCode)}</span>
            ) : null}
          </AlertBanner>
        ) : null}

        {verdict !== null && kind === 'blocked' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="error"
            title={
              wrongWarehouse
                ? wrongWarehouseText(expectedType)
                : (verdictTextOf(verdict.verdictCode) ?? verdict.message)
            }
            {...dismissCheck}
          >
            {where(verdict)}
            <span className="putaway__verdict-line">{d.notRecorded}</span>
          </AlertBanner>
        ) : null}

        {sizable && entry !== null && settled ? (
          <QtyPanel
            id={fieldIdOf(mode)}
            label={byBox ? d.putBoxes : d.putQty}
            value={text}
            unit={byBox ? d.boxUnit : lot.uomCode}
            of={`/ ${numberText(byBox ? (restBoxes ?? 0) : lot.qty)}`}
            status={
              countsBoxes(lot) ? (
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => {
                    setText(switchedTextOf(lot, mode, text));
                    setMode(byBox ? 'QTY' : 'BOX');
                  }}
                >
                  {byBox ? d.byQty : d.byBox}
                </Button>
              ) : undefined
            }
            meter={{
              before: 0,
              now: !entry.valid ? 0 : byBox ? (entry.boxCount ?? 0) : entry.qty,
              total: byBox ? (restBoxes ?? 0) : lot.qty,
            }}
            legend={
              entry.valid ? (
                <>
                  {byBox ? (
                    <span>
                      {d.legendQty} <b>{amountText(entry.qty, null)}</b>
                    </span>
                  ) : entry.boxCount === null ? null : (
                    <span>
                      {d.legendBoxes} <b>{d.boxCount(numberText(entry.boxCount))}</b>
                    </span>
                  )}
                  {entry.rest === null ? null : (
                    <span>
                      {d.restAfter} <b>{amountText(entry.rest.qty, entry.rest.boxes)}</b>
                    </span>
                  )}
                </>
              ) : undefined
            }
            error={
              entry.valid || text.trim() === ''
                ? undefined
                : entry.fault === 'tooMany'
                  ? byBox
                    ? d.tooManyBoxes
                    : d.tooMuchQty
                  : byBox
                    ? d.invalidBoxes
                    : d.invalidQty
            }
            onChange={setText}
            onFocus={() => {
              setPadOpen(true);
            }}
          />
        ) : null}

        {saveFailed ? (
          <AlertBanner
            variant="error"
            title={t.saveFailed.title}
            onDismiss={() => {
              setSaveFailed(false);
            }}
            dismissLabel={t.result.close}
          >
            {t.saveFailed.description}
          </AlertBanner>
        ) : null}

        {many ? (
          <>
            <h3 className="putaway__list-title putaway__candidates-title">
              {d.lotList}
              <span className="putaway__list-count">{d.lotCount(lots.length)}</span>
            </h3>
            <div className="list-box">
              <table className="lot-table putaway-lots" aria-label={d.lotList}>
                <thead>
                  <tr>
                    <th scope="col" className="putaway-lots__no">
                      {d.columns.no}
                    </th>
                    <th scope="col">{d.lotLabel}</th>
                    <th scope="col" className="putaway-lots__qty">
                      {d.columns.qty}
                    </th>
                    <th scope="col" aria-label={d.removeColumn} />
                  </tr>
                </thead>
                <tbody>
                  {lots.map((each, index) => (
                    <tr key={each.lotId} data-latest={each.lotId === addedId}>
                      <td className="putaway-lots__no">{index + 1}</td>
                      <td
                        data-full-lot={each.lotNo}
                        data-long={isLongLotLabel(shortOf(each.lotNo))}
                        className="lot-table__no"
                      >
                        {shortOf(each.lotNo)}
                      </td>
                      <td className="putaway-lots__qty">{totalQtyText([each])}</td>
                      <td className="lot-table__x">
                        <IconButton
                          icon="close"
                          size="md"
                          aria-label={d.remove(each.lotNo)}
                          disabled={busy}
                          onClick={() => {
                            setLots((prev) => prev.filter((one) => one.lotId !== each.lotId));
                            setAddedId(null);
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {idle && placedRows.length > 0 ? (
          <PlacedTable rows={placedRows} uomCode={lot.uomCode} />
        ) : null}

        {idle ? (
          <>
            <h3 className="putaway__candidates-title">{d.designatedLabel}</h3>
            {designated.length === 0 && fallbackWarehouse === null ? (
              <p className="putaway__note">{d.designatedNone}</p>
            ) : (
              <DesignatedTree
                designated={designated}
                terminalWarehouse={fallbackWarehouse}
                codeOf={(warehouseId) => warehouseOf(warehouseId)?.code}
              />
            )}
          </>
        ) : null}
      </section>

      {settled && verdict !== null ? (
        <BottomActionBar
          primary={{
            label: many ? d.confirmCount(lots.length) : d.confirmUndesignated,
            disabled: busy || (entry !== null && !entry.valid),
            onClick: () => void record(verdict, kind === 'confirm', entry),
          }}
          secondary={{ label: d.cancelUndesignated, onClick: rescan }}
        />
      ) : (
        <BottomActionBar
          prompt={
            <p className="putaway__auto-note">
              <Icon name="barcode_scanner" size={20} />
              <span>
                {!partly
                  ? d.scanMore
                  : restBoxes === null
                    ? d.scanRest
                    : d.scanRestBoxes(numberText(restBoxes))}
              </span>
            </p>
          }
        />
      )}
      {padShown ? (
        <DockedNumberPad
          head={byBox ? d.putBoxes : d.putQty}
          fieldId={fieldIdOf(mode)}
          value={text}
          onChange={setText}
          onClose={() => {
            setPadOpen(false);
          }}
          allowDecimal={!byBox}
          replaceOnFirstKey
        />
      ) : null}
    </>
  );
};
