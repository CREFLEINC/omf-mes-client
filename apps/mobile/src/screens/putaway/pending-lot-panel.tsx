import { AlertBanner, Checkbox, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DialogNote } from '../../patterns/dialog-note';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { aliasedPathOf, useLocationLineages } from '../../patterns/locations';
import { isLongLotLabel, listLotNos } from '../../patterns/lot-short-no';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { useItem } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { ApiRequestError } from '../../patterns/request';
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
import { PutAwayPlace } from './put-away-place';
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

export interface PendingLotPanelProps {
  found: PendingLotLookup & { lot: PendingLot };
  more?: readonly PendingLot[];
  workerNo: string;
  onClose: () => void;
  onRecorded: (recorded: DirectRecorded[], summary: DirectSummary) => void;
}

export const PendingLotPanel = ({
  found,
  more = [],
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
    if (allChosen) onClose();
    else setLots((prev) => prev.filter((each) => !checked.has(each.lotId)));
  };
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
  useBackStep(!menuOpen && check !== null, rescan);
  useBackStep(!menuOpen && check === null, onClose);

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
    const entries: { lot: PendingLot; entry: ReturnType<typeof toDirectDraft> }[] = [];

    try {
      for (const each of targets) {
        const entry = toDirectDraft(
          each,
          { locationId, name: placeNameOf(target) },
          confirmUndesignated,
          now,
          workerNo,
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

  const locationField = useScanField({
    onScan: (value) => {
      void judge(value.trim());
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
  const placeLinesOf = (target: LocationCheck): string[] => [
    placeNameOf(target),
    ...(target.locationPath === undefined
      ? []
      : [
          aliasedPathOf(
            target.locationPath,
            target.locationId === undefined ? undefined : lineageOf(target.locationId),
          ),
        ]),
  ];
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
      return { tone: check.variant, title: check.title, details: [check.detail ?? null] };
    }
    if (verdict === null || kind === null) return idleStatus;
    if (kind === 'record') {
      return {
        tone: 'success',
        title: d.verdict.DESIGNATED,
        details: placeLinesOf(verdict),
      };
    }
    if (kind === 'confirm') {
      return {
        tone: 'warning',
        title: d.verdict.UNDESIGNATED,
        details: [
          ...placeLinesOf(verdict),
          verdict.designationAddable ? d.addsDesignation(lot.itemCode) : null,
        ],
      };
    }
    return {
      tone: 'error',
      title: wrongWarehouse
        ? wrongWarehouseText(expectedType)
        : (verdictTextOf(verdict.verdictCode) ?? verdict.message),
      details: [...placeLinesOf(verdict), d.notRecorded],
    };
  };
  const cardStatus = statusOf();

  return (
    <>
      <ScanZone
        field={locationField}
        label={required(t.location.scanLabel)}
        prompt={t.location.scanPlaceholder}
      />
      <div className="putaway__task-wrap">
        <WorkCard
          label={lot.itemCode}
          status={cardStatus}
          action={
            cardStatus.tone === 'idle' ? (
              <IconButton
                icon="more_vert"
                size="md"
                aria-label={d.more}
                onClick={() => {
                  setMenuOpen((open) => !open);
                }}
              />
            ) : (
              <IconButton icon="close" size="md" aria-label={t.result.close} onClick={rescan} />
            )
          }
          item={{
            code: lot.itemCode,
            name: lot.itemName,
            lot: (
              <span data-full-lot={lot.lotNo}>
                {many
                  ? d.lotMore(lot.lotNo, lots.length - 1)
                  : lot.inboundLotNo === undefined
                    ? `LOT ${lot.lotNo}`
                    : `LOT ${lot.lotNo} / ${d.inboundLotLabel} ${lot.inboundLotNo}`}
              </span>
            ),
          }}
        >
          <p className="work-card__total">
            <strong>{qty}</strong>
          </p>
          {check?.kind === 'notice' && check.putAway !== undefined ? (
            <PutAwayPlace putAway={check.putAway} />
          ) : null}
        </WorkCard>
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
        {check?.kind === 'checking' ? <p role="status">{d.checking}</p> : null}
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
                disabled={busy || chosen.length === 0}
                onClick={() => {
                  setUnscanning(true);
                }}
              >
                {d.unscan(chosen.length)}
              </Button>
            </div>
            <div className="list-box">
              <table className="lot-table putaway-lots" aria-label={d.lotList}>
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
                  {lots.map((each, index) => (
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
                      <td className="putaway-lots__no">{index + 1}</td>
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
          </>
        ) : null}

        {check === null ||
        check.kind === 'checking' ||
        check.kind === 'failed' ||
        check.kind === 'notice' ? (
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

      {(kind === 'confirm' || kind === 'record') && verdict !== null ? (
        <BottomActionBar
          primary={{
            label: many ? d.confirmCount(lots.length) : d.confirmUndesignated,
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
