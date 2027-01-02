import type { PutawayBatchItem } from '@omf-mes/api-client';
import { AlertBanner, Checkbox, Dialog, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { ActionMenu } from '../../patterns/action-menu';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DialogNote } from '../../patterns/dialog-note';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLocationLineages } from '../../patterns/locations';
import { isLongLotLabel, listLotNos } from '../../patterns/lot-short-no';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { useItem } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { ApiRequestError } from '../../patterns/request';
import { Steady } from '../../patterns/steady';
import { ScanZone } from '../../patterns/scan-zone';
import { WorkCard, type WorkStatus } from '../../patterns/work-card';
import { useScanField } from '../../patterns/use-scan-field';
import {
  addVerdictOf,
  errorCodesOf,
  fitsWarehouse,
  modeTextOf,
  reasonTextOf,
  rejectionTextOf,
  toBatchDraft,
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
import { PutAwayPlace } from './put-away-place';
import {
  useCheckLocation,
  useLookupPendingLot,
  useTerminalWarehouse,
  useWarehouseFacts,
} from './queries';
import { useTerminalWarehouseId } from '../../patterns/this-terminal';
import '../../patterns/lot-table.css';
import '../../patterns/list-box.css';
import '../../patterns/item-sheet.css';

const t = messages.putaway;
const d = messages.putaway.direct;
const RECENT_LOTS = 3;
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
      hint?: string;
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

export interface PendingLotPanelProps {
  found: PendingLotLookup & { lot: PendingLot };
  more?: readonly PendingLot[];
  nextScans?: readonly string[];
  workerNo: string;
  onClose: () => void;
  onRecorded: (recorded: DirectRecorded[], summary: DirectSummary) => void;
}

export const PendingLotPanel = ({
  found,
  more = [],
  nextScans = [],
  workerNo,
  onClose,
  onRecorded,
}: PendingLotPanelProps) => {
  const failureText = useLoadFailure();
  const navigate = useNavigate();
  const { enqueue, flush, isRejected } = useOutbox();
  const checkLocation = useCheckLocation();
  const lookupPendingLot = useLookupPendingLot();
  const warehouseOf = useWarehouseFacts();
  const terminalWarehouse = useTerminalWarehouse();
  const terminalWarehouseId = useTerminalWarehouseId();
  const [lots, setLots] = useState<PendingLot[]>(() => [
    found.lot,
    ...more.filter((each) => addVerdictOf([found.lot], each) === 'ok'),
  ]);
  const lotsRef = useRef(lots);
  lotsRef.current = lots;
  const [addedId, setAddedId] = useState<number | null>(null);
  const lot = lots[0] ?? found.lot;
  const many = lots.length > 1;
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [unscanning, setUnscanning] = useState(false);
  const [showingAll, setShowingAll] = useState(false);
  const chosen = lots.filter((each) => checked.has(each.lotId));
  const allChosen = chosen.length === lots.length;

  const toggle = (lotId: number): void => {
    const next = new Set(checked);
    if (!next.delete(lotId)) next.add(lotId);
    setChecked(next);
  };

  const unscan = (): void => {
    setUnscanning(false);
    setChecked(new Set());
    setAddedId(null);
    setShowingAll(false);
    if (allChosen) onClose();
    else setLots((prev) => prev.filter((each) => !checked.has(each.lotId)));
  };
  const item = useItem(lot.itemId);
  const expectedType = warehouseTypeFor(item.data?.itemTypeCode);
  const defective = lot.lotStatusCode === 'DEFECTIVE';
  const elsewhere = (warehouseId: number | undefined): boolean =>
    !defective &&
    warehouseId !== undefined &&
    typeof terminalWarehouseId === 'number' &&
    warehouseId !== terminalWarehouseId;
  const fits = (warehouseId: number | undefined): boolean =>
    warehouseId === undefined ||
    (!elsewhere(warehouseId) && fitsWarehouse(expectedType, defective, warehouseOf(warehouseId)));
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
  const qtyOf = (each: PendingLot) => totalQtyText([each]);
  const qty = many ? totalQtyText(lots) : qtyOf(lot);
  const shortNos = listLotNos(lots.map((each) => each.lotNo));
  const shortOf = (lotNo: string) => shortNos.get(lotNo) ?? lotNo;
  const unitOf = useLotUnits(lots);

  const verdict = check?.kind === 'verdict' ? check.check : null;
  const wrongWarehouse =
    verdict !== null &&
    verdictKindOf(verdict.verdictCode) !== 'blocked' &&
    !fits(verdict.warehouseId);
  const kind =
    verdict === null ? null : wrongWarehouse ? 'blocked' : verdictKindOf(verdict.verdictCode);

  const rescan = () => {
    checkSeq.current += 1;
    setCheck(null);
    setSaveFailed(false);
  };

  useBackStep(menuOpen, () => {
    setMenuOpen(false);
  });
  useBackStep(showingAll, () => {
    setShowingAll(false);
  });
  useBackStep(!menuOpen && !showingAll && check !== null, rescan);
  useBackStep(!menuOpen && !showingAll && check === null, onClose);

  const record = async (target: LocationCheck, confirmUndesignated: boolean) => {
    const locationId = target.locationId;
    if (locationId === undefined || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setSaveFailed(false);
    const targets = lotsRef.current;
    const now = new Date();
    const place = { locationId, name: placeNameOf(target) };
    const batch =
      targets.length > 1 ? toBatchDraft(targets, place, confirmUndesignated, now, workerNo) : null;
    const entries: { lot: PendingLot; sentKey: string; key: string }[] = [];

    try {
      if (batch !== null) {
        try {
          await enqueue(batch);
          entries.push(
            ...targets.map((each, index) => ({
              lot: each,
              sentKey: batch.idempotencyKey,
              key: batch.parts[index]?.key ?? batch.idempotencyKey,
            })),
          );
        } catch {
          setSaveFailed(true);
          playErrorTone();
        }
      } else {
        for (const each of targets) {
          const entry = toDirectDraft(each, place, confirmUndesignated, now, workerNo);
          try {
            await enqueue(entry);
          } catch {
            setSaveFailed(true);
            playErrorTone();
            break;
          }
          entries.push({ lot: each, sentKey: entry.idempotencyKey, key: entry.idempotencyKey });
        }
      }

      if (entries.length === 0) {
        return;
      }

      const result = await flush().catch(() => null);
      const recorded = entries.map(({ lot: each, sentKey, key }): DirectRecorded => {
        const rejection = result?.rejected.find(
          (one) => one.entry.idempotencyKey === key || one.entry.idempotencyKey === sentKey,
        );
        const outcome: DirectOutcome =
          rejection !== undefined || isRejected(key) || isRejected(sentKey)
            ? 'rejected'
            : result === null || result.remaining.some((one) => one.idempotencyKey === sentKey)
              ? 'queued'
              : 'sent';
        const answer = result?.responses.get(sentKey);
        const response = (
          batch === null
            ? answer
            : (answer as { results?: PutawayBatchItem[] } | undefined)?.results?.find(
                (one) => one.lotId === each.lotId,
              )
        ) as PutawayDirectResult | undefined;

        return {
          key,
          lotNo: each.lotNo,
          itemCode: each.itemCode,
          placeName: placeNameOf(target),
          qty: qtyOf(each),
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
      ...(verdict === 'sameItemOnly'
        ? { detail: `${next.itemCode} ${next.itemName}`, hint: d.sameItemHint }
        : {}),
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

    setCheck({ code, kind: 'verdict', check: answer });

    if (verdictKindOf(answer.verdictCode) === 'record' && fits(answer.warehouseId)) {
      signal('confirm');
    } else {
      playErrorTone();
    }
  };

  const queueScan = useScanQueue(judge);
  const firstScans = useRef(nextScans);

  useEffect(() => {
    firstScans.current.forEach(queueScan);
    firstScans.current = [];
  }, [queueScan]);

  const locationField = useScanField({
    onScan: (value) => {
      if (inFlight.current) {
        playErrorTone();
        return;
      }
      queueScan(value.trim());
    },
  });

  const dismissCheck = { onDismiss: rescan, dismissLabel: t.result.close };

  const verdictLocationId = verdict?.locationId;
  const lineageOf = useLocationLineages(verdictLocationId === undefined ? [] : [verdictLocationId]);
  const placeNameOf = (target: LocationCheck): string => {
    const lineage = target.locationId === undefined ? undefined : lineageOf(target.locationId);
    const alias = found.designated
      ?.flatMap((warehouse) => warehouse.locations)
      .find((location) => location.locationId === target.locationId)?.aliasName;

    return lineage?.at(-1) ?? alias ?? target.locationCode;
  };
  const idleStatus: WorkStatus = { tone: 'idle', title: defective ? d.defective : d.normal };
  const statusOf = (): WorkStatus => {
    if (check?.kind === 'reason') {
      return {
        tone: 'error',
        title: reasonTextOf(check.reasonCode) ?? check.reasonCode,
        details: [d.notRecorded],
      };
    }
    if (check?.kind === 'notice') {
      return {
        tone: check.variant,
        title: check.title,
        details: [check.detail ?? null, check.hint ?? null],
      };
    }
    if (verdict === null || kind === null) return idleStatus;
    if (kind === 'record') {
      return {
        tone: 'success',
        title: d.verdict.DESIGNATED,
      };
    }
    if (kind === 'confirm') {
      return {
        tone: 'warning',
        title: d.verdict.UNDESIGNATED,
        details: [verdict.designationAddable ? d.addsDesignationHere : null],
      };
    }
    return {
      tone: 'error',
      title: wrongWarehouse
        ? elsewhere(verdict?.warehouseId)
          ? d.otherWarehouse
          : wrongWarehouseText(expectedType)
        : (verdictTextOf(verdict.verdictCode) ?? verdict.message),
      details: [d.notRecorded],
    };
  };
  const cardStatus = statusOf();

  return (
    <>
      <ScanZone
        field={locationField}
        label={required(t.location.scanLabel)}
        prompt={t.location.scanPlaceholder}
        checking={check?.kind === 'checking' ? d.checking : null}
      />
      <div className="putaway__task-wrap">
        <Steady holds={check?.kind === 'checking'}>
          <WorkCard
            label={lot.itemCode}
            status={cardStatus}
            action={
              cardStatus.tone === 'idle' ? (
                <IconButton
                  icon="more_vert"
                  size="md"
                  aria-label={d.more}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => {
                    setMenuOpen((open) => !open);
                  }}
                />
              ) : (
                <IconButton icon="close" size="md" aria-label={t.result.close} onClick={rescan} />
              )
            }
            item={null}
          >
            <dl className="putaway-facts">
              {verdict?.locationId === undefined ? null : (
                <>
                  <dt>{d.facts.location}</dt>
                  <dd>{placeNameOf(verdict)}</dd>
                </>
              )}
              <dt>{d.facts.itemCode}</dt>
              <dd>{lot.itemCode}</dd>
              <dt>{d.facts.itemName}</dt>
              <dd>{lot.itemName}</dd>
              <dt>{d.facts.lotNo}</dt>
              <dd data-full-lot={lot.lotNo} className="putaway-facts__lot">
                {lot.lotNo}
                {many ? (
                  <span className="putaway-facts__more">{d.andMore(lots.length - 1)}</span>
                ) : null}
              </dd>
            </dl>
            <p className="work-card__total">
              <strong>{qty}</strong>
            </p>
            {check?.kind === 'notice' && check.putAway !== undefined ? (
              <PutAwayPlace putAway={check.putAway} />
            ) : null}
          </WorkCard>
        </Steady>
        {menuOpen ? (
          <ActionMenu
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
        {check?.kind === 'failed' ? (
          <FailureBanner
            variant="error"
            title={failureText(check.error, d.checkFailed)}
            {...dismissCheck}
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
            <div className="putaway-lots__head">
              <h3 className="putaway__list-title putaway__candidates-title">
                {d.lotList}
                <span className="putaway__list-count">{d.lotCount(lots.length)}</span>
              </h3>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  setShowingAll(true);
                }}
              >
                {d.showAllLots}
              </Button>
            </div>
            <div className="list-box">
              <table className="lot-table putaway-lots" aria-label={d.lotList}>
                <tbody>
                  {[...lots]
                    .reverse()
                    .slice(0, RECENT_LOTS)
                    .map((each, index) => (
                      <tr key={each.lotId} data-latest={each.lotId === addedId}>
                        <td className="putaway-lots__no">{lots.length - index}</td>
                        <td
                          data-full-lot={each.lotNo}
                          data-long={isLongLotLabel(shortOf(each.lotNo))}
                          className="lot-table__no"
                        >
                          {shortOf(each.lotNo)}
                          <LotUnit after unit={unitOf(each)} />
                        </td>
                        <td className="putaway-lots__qty">{totalQtyText([each])}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {lots.length > RECENT_LOTS ? (
                <p className="putaway-lots__omitted">
                  <Icon name="more_vert" size={16} />
                  {d.omittedLots(lots.length - RECENT_LOTS)}
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        {check === null ||
        check.kind === 'checking' ||
        check.kind === 'failed' ||
        check.kind === 'notice' ? (
          <>
            {designated.length === 0 && fallbackWarehouse === null ? (
              <>
                <h3 className="putaway__candidates-title">{d.designatedLabel}</h3>
                <p className="putaway__note">{d.designatedNone}</p>
              </>
            ) : (
              <DesignatedTree
                title={d.designatedLabel}
                designated={designated}
                terminalWarehouse={fallbackWarehouse}
                codeOf={(warehouseId) => warehouseOf(warehouseId)?.code}
              />
            )}
          </>
        ) : null}
      </section>

      {(kind === 'confirm' || kind === 'record') && verdict !== null ? (
        <BottomActionBar
          primary={{
            label: d.confirmUndesignated,
            note: many ? d.lotCount(lots.length) : undefined,
            disabled: busy,
            onClick: () => void record(verdict, kind === 'confirm'),
          }}
          secondary={{ label: d.cancelUndesignated, onClick: rescan }}
        />
      ) : (
        <BottomActionBar
          prompt={
            <p className="putaway__auto-note">
              <Icon name="barcode_scanner" size={20} />
              <span>{d.scanMore}</span>
            </p>
          }
        />
      )}

      {many && showingAll ? (
        <Dialog
          open
          onClose={() => {
            setShowingAll(false);
          }}
          title={d.allLots}
          size="sm"
          className="item-sheet"
        >
          <div className="putaway-lots__sheet">
            <div className="list-box">
              <table className="lot-table putaway-lots" aria-label={d.allLots}>
                <thead>
                  <tr>
                    <th scope="col" className="putaway-lots__check">
                      <Checkbox
                        aria-label={d.checkAll}
                        checked={allChosen}
                        indeterminate={chosen.length > 0 && !allChosen}
                        disabled={busy}
                        onChange={() => {
                          setChecked(
                            allChosen ? new Set() : new Set(lots.map((each) => each.lotId)),
                          );
                        }}
                      />
                    </th>
                    <th scope="col" className="putaway-lots__no">
                      {d.columns.no}
                    </th>
                    <th scope="col">{d.lotLabel}</th>
                    <th scope="col" className="putaway-lots__qty">
                      {d.columns.qty}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...lots].reverse().map((each, index) => (
                    <tr
                      key={each.lotId}
                      data-latest={each.lotId === addedId}
                      onClick={(event) => {
                        if ((event.target as Element).closest('label') !== null) return;
                        if (!busy) toggle(each.lotId);
                      }}
                    >
                      <td className="putaway-lots__check">
                        <Checkbox
                          aria-label={d.check(each.lotNo)}
                          checked={checked.has(each.lotId)}
                          disabled={busy}
                          onChange={() => {
                            toggle(each.lotId);
                          }}
                        />
                      </td>
                      <td className="putaway-lots__no">{lots.length - index}</td>
                      <td
                        data-full-lot={each.lotNo}
                        data-long={isLongLotLabel(shortOf(each.lotNo))}
                        className="lot-table__no"
                      >
                        {shortOf(each.lotNo)}
                        <LotUnit after unit={unitOf(each)} />
                      </td>
                      <td className="putaway-lots__qty">{totalQtyText([each])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              variant="outlined"
              size="lg"
              disabled={busy || chosen.length === 0}
              note={chosen.length === 0 ? undefined : d.lotCount(chosen.length)}
              onClick={() => {
                setUnscanning(true);
              }}
            >
              {d.unscanDialog.proceed}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {unscanning ? (
        <ConfirmDialog
          open
          title={d.unscanDialog.title(chosen.length)}
          cancelLabel={d.unscanDialog.cancel}
          proceedLabel={d.unscanDialog.proceed}
          proceedDisabled={busy || chosen.length === 0}
          onCancel={() => {
            setUnscanning(false);
          }}
          onProceed={unscan}
        >
          <p>{d.unscanDialog.body(totalQtyText(chosen))}</p>
          {allChosen ? <DialogNote tone="warning" title={d.unscanDialog.all} /> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
};
