import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatBaseQty, isCountUom } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { PopMissedScans } from '../../patterns/pop-missed-scans';
import { popScanPendingText, usePopScanQueue } from '../../patterns/pop-scan-queue';
import { scanFailureText } from '../../patterns/pop-scan-timeout';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuChip,
  PuDialog,
  PuInput,
  PuKeypad,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScrollList,
  applyKeypadKey,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { subtractQty } from '../product-lot-split/model';
import type { LotOqcLookup } from './lot-model';
import type { PopLotOqcForm } from './lot-oqc';
import { useFindRefillLot, useRefillCandidates } from './lot-queries';
import {
  defectBoxTextOf,
  defectTotalOf,
  lotQtyOf,
  refillBlockedTextOf,
  refillErrorOf,
  refillRowOf,
  refillTotalOf,
  removableQtyOf,
  removalBlockedTextOf,
  removalErrorOf,
  removalProblemOf,
  stockLocationLabel,
  toRemovalInput,
  type LotOqcRefillCandidate,
  type LotOqcStockLocation,
  type RefillRow,
  type RemovalDraft,
  type RemovalLimits,
} from './lot-removal';

const t = messages.popLotOqc.removal;
const closeText = messages.popUniform.dialog.cancel;

const REMOVED = 'removed';

const toNumber = (value: string | null): number | null => (value === null ? null : Number(value));

const LocationSelect = ({
  label,
  locations,
  uomCode,
  value,
  isLocked,
  onChange,
}: {
  label: string;
  locations: readonly LotOqcStockLocation[];
  uomCode: string;
  value: number | null;
  isLocked: boolean;
  onChange: (locationId: number | null) => void;
}) => (
  <PopSelect
    aria-label={label}
    placeholder={t.locationPlaceholder}
    options={locations.map((location) => ({
      value: String(location.locationId),
      label: `${stockLocationLabel(location)}, ${formatBaseQty(location.availableQty, uomCode)}`,
    }))}
    value={value === null ? null : String(value)}
    disabled={isLocked}
    onChange={(next) => {
      onChange(toNumber(next));
    }}
  />
);

const QtyInput = ({
  label,
  value,
  uomCode,
  isTarget,
  isLocked,
  autoFocus = false,
  onKey,
  onClear,
  onFocus,
}: {
  label: string;
  value: string;
  uomCode: string;
  isTarget: boolean;
  isLocked: boolean;
  autoFocus?: boolean;
  onKey: (key: PuKey) => void;
  onClear: () => void;
  onFocus: () => void;
}) => (
  <span className="oqc-removal-qty">
    <PuInput
      aria-label={label}
      autoFocus={autoFocus}
      numeric
      target={isTarget}
      value={value}
      {...puPadInputProps({ onKey, onClearAll: onClear, disabled: isLocked })}
      disabled={isLocked}
      onFocus={onFocus}
    />
    <span className="pu-unit">{uomCode}</span>
  </span>
);

const locationText = (candidate: LotOqcRefillCandidate): string => {
  const [first] = candidate.locations;
  if (first === undefined) return '-';

  return candidate.locations.length === 1
    ? stockLocationLabel(first)
    : t.manyLocations(candidate.locations.length);
};

const RemovalForm = ({
  form,
  lookup,
  locations,
  hasPad,
}: {
  form: PopLotOqcForm;
  lookup: LotOqcLookup;
  locations: readonly LotOqcStockLocation[];
  hasPad: boolean;
}) => {
  const { uomCode, lotId } = lookup;
  const [draft, setDraft] = useState<RemovalDraft>({
    qty: '',
    locationId: locations.length === 1 ? (locations[0]?.locationId ?? null) : null,
    refills: [],
  });
  const [target, setTarget] = useState<string>(REMOVED);
  const [scanText, setScanText] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);

  const { refills } = draft;
  const isLocked = form.busy;
  const limits: RemovalLimits = {
    defectTotal: defectTotalOf(form.defectRows),
    lotQty: lotQtyOf(lookup),
    locations,
    uomCode,
  };
  const removedQty = removableQtyOf(draft, limits);
  const source =
    removedQty === null
      ? null
      : { lotId, removalLocationId: locations.length > 1 ? draft.locationId : null };
  const findLot = useFindRefillLot(source);
  const candidates = useRefillCandidates(source);
  const unscanned = (candidates.data ?? []).filter(
    (candidate) => !refills.some((row) => row.lot.lotId === candidate.lotId),
  );
  const problem =
    removalProblemOf(draft, limits) ??
    (removedQty === null && form.changeReasonMissing ? messages.popLotOqc.bar.changeReason : null);
  const refilledQty = refillTotalOf(refills);
  const shortQty = removedQty === null ? 0 : subtractQty(removedQty, refilledQty);
  const takesRefill = draft.qty === '' || Number(draft.qty) !== 0;
  const qtyText = (qty: number): string => formatBaseQty(qty, uomCode);
  const afterQty = qtyText(subtractQty(limits.lotQty, shortQty));
  const isShort = problem === null && shortQty > 0;
  const boxText = removedQty === null ? null : defectBoxTextOf(lookup, draft, removedQty);
  const serverProblem = refillErrorOf(form.save.error, refills) ?? removalErrorOf(form.save.error);

  const edit = (change: (current: RemovalDraft) => RemovalDraft): void => {
    form.save.clearError();
    setDraft(change);
  };
  const changeRow = (id: number, patch: Partial<RefillRow>): void => {
    edit((current) => ({
      ...current,
      refills: current.refills.map((row) => (row.lot.lotId === id ? { ...row, ...patch } : row)),
    }));
  };
  const textOf = (key: string): string =>
    key === REMOVED ? draft.qty : (refills.find((row) => String(row.lot.lotId) === key)?.qty ?? '');
  const changeText = (key: string, next: string): void => {
    if (key === REMOVED) edit((current) => ({ ...current, qty: next }));
    else changeRow(Number(key), { qty: next });
  };
  const padOf = (key: string) => ({
    onKey: (pressed: PuKey) => {
      changeText(key, applyKeypadKey(textOf(key), pressed, { decimal: !isCountUom(uomCode) }));
    },
    onClear: () => {
      changeText(key, '');
    },
    onFocus: () => {
      setTarget(key);
    },
  });

  const scans = usePopScanQueue({
    lookup: findLot,
    isTyping: scanText !== '',
    onStart: () => {
      setScanError(null);
    },
    canStart: (lotNo) => {
      const refusal =
        source === null || removedQty === null
          ? problem
          : refills.some((row) => row.lot.lotNo === lotNo)
            ? t.already(lotNo)
            : shortQty <= 0
              ? t.full
              : null;
      setScanError(refusal);

      return source !== null && refusal === null;
    },
    onFound: (found, lotNo) => {
      if (found === null || removedQty === null) {
        setScanError(t.notFound(lotNo));
        return false;
      }
      if (found.blockedCode !== null) {
        setScanError(t.refillFailed(lotNo, refillBlockedTextOf(found.blockedCode)));
        return false;
      }
      edit((current) => ({
        ...current,
        refills: [...current.refills, refillRowOf(found, removedQty, current.refills)],
      }));
      setTarget(String(found.lotId));
      return true;
    },
    onFailed: (cause) => {
      setScanError(scanFailureText(cause, t.findFailed));
    },
    stopsQueue: () => true,
  });

  const scan = (raw: string): void => {
    const lotNo = raw.trim();
    if (lotNo === '') return;
    setScanText('');
    scans.enqueue(lotNo);
  };

  const targetRow = refills.find((row) => String(row.lot.lotId) === target);
  const targetLabel = targetRow === undefined ? t.removedQty : t.qtyOf(targetRow.lot.lotNo);
  const pad = padOf(targetRow === undefined ? REMOVED : target);

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={() => {
        if (!isLocked) form.closeRemoval();
      }}
      keyboard={
        hasPad ? (
          <PuKeypad
            targetLabel={targetLabel}
            decimal={!isCountUom(uomCode)}
            disabled={isLocked}
            onKey={pad.onKey}
            onClearAll={pad.onClear}
          />
        ) : undefined
      }
      footer={
        <>
          <span className="oqc-dialog-lead">
            <span role="status" className={isShort ? 'oqc-removal-short' : undefined}>
              {problem ?? (isShort ? t.short(qtyText(shortQty), afterQty) : t.ready(afterQty))}
            </span>
          </span>
          <PuButton disabled={isLocked} onClick={form.closeRemoval}>
            {closeText}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={isLocked || problem !== null || scans.isWorking || !form.canSave}
            aria-busy={isLocked || undefined}
            onClick={() => {
              form.send(toRemovalInput(draft, limits, plantToday()));
            }}
          >
            {isLocked ? messages.popLotOqc.bar.saving : t.save}
          </PuButton>
        </>
      }
    >
      {serverProblem === null ? (
        <SaveErrorBanner error={form.save.error} />
      ) : (
        <PuNote tone="bad">{serverProblem}</PuNote>
      )}
      <div className="oqc-removal-top">
        <div className="oqc-removal-field">
          <span className="pu-label">{t.removedQty}</span>
          <QtyInput
            label={t.removedQty}
            value={draft.qty}
            uomCode={uomCode}
            isTarget={hasPad && targetRow === undefined}
            isLocked={isLocked}
            autoFocus
            {...padOf(REMOVED)}
          />
          {boxText === null ? <small>{t.removedHint(qtyText(limits.defectTotal))}</small> : null}
        </div>
        {locations.length < 2 ? null : (
          <div className="oqc-removal-field">
            <span className="pu-label">{t.location}</span>
            <LocationSelect
              label={t.location}
              locations={locations}
              uomCode={uomCode}
              value={draft.locationId}
              isLocked={isLocked || scans.isWorking}
              onChange={(locationId) => {
                edit((current) => ({ ...current, locationId, refills: [] }));
              }}
            />
          </div>
        )}
        {boxText === null ? null : (
          <p className="oqc-removal-box" role="status">
            {boxText}
          </p>
        )}
      </div>
      {!takesRefill ? null : (
        <section className="oqc-refill" aria-label={t.refill}>
          <div className="oqc-refill-head">
            <span className="pu-label">{t.refill}</span>
            <small>{t.refillHint}</small>
          </div>
          <PuScanField
            bare
            label={t.scan}
            ariaLabel={t.scan}
            value={scanText}
            pendingText={popScanPendingText(scans)}
            disabled={isLocked}
            error={scanError ?? undefined}
            manual={{ label: t.scan }}
            onChange={(next) => {
              setScanText(next);
              if (!scans.isWorking) setScanError(null);
            }}
            onSubmit={scan}
          />
          <PopMissedScans codes={scans.missedCodes} onDismiss={scans.dismissMissed} />
          {removedQty === null ? null : (
            <>
              {candidates.isError ? <PuNote tone="warn">{t.loadFailed}</PuNote> : null}
              {candidates.isPending ? <PuNote live>{t.loading}</PuNote> : null}
              {candidates.data?.length === 0 && refills.length === 0 ? (
                <PuNote tone="warn">{t.none}</PuNote>
              ) : null}
              {refills.length + unscanned.length === 0 ? null : (
                <PuScrollList className="table oqc-refill-list" label={t.refill}>
                  <table className="pu-table lg oqc-refill-rows" aria-label={t.refill}>
                    <thead>
                      <tr>
                        <th scope="col">{t.columns.lotNo}</th>
                        <th scope="col">{t.columns.location}</th>
                        <th scope="col">{t.columns.available}</th>
                        <th scope="col">{t.columns.qty}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {refills.map((row) => {
                        const key = String(row.lot.lotId);

                        return (
                          <tr key={key} data-scroll-row={key}>
                            <td className="oqc-wrap">{row.lot.lotNo}</td>
                            <td className="oqc-wrap">
                              {row.lot.locations.length < 2 ? (
                                locationText(row.lot)
                              ) : (
                                <LocationSelect
                                  label={t.locationOf(row.lot.lotNo)}
                                  locations={row.lot.locations}
                                  uomCode={uomCode}
                                  value={row.locationId}
                                  isLocked={isLocked}
                                  onChange={(locationId) => {
                                    changeRow(row.lot.lotId, { locationId });
                                  }}
                                />
                              )}
                            </td>
                            <td className="num">{qtyText(row.lot.availableQty)}</td>
                            <td>
                              <span className="oqc-refill-qty">
                                <QtyInput
                                  label={t.qtyOf(row.lot.lotNo)}
                                  value={row.qty}
                                  uomCode={uomCode}
                                  isTarget={hasPad && target === key}
                                  isLocked={isLocked}
                                  {...padOf(key)}
                                />
                                <PuRemoveButton
                                  label={t.remove(row.lot.lotNo)}
                                  disabled={isLocked}
                                  onClick={() => {
                                    edit((current) => ({
                                      ...current,
                                      refills: current.refills.filter((each) => each !== row),
                                    }));
                                    setTarget(REMOVED);
                                  }}
                                />
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {unscanned.map((candidate, index) => (
                        <tr key={candidate.lotId} data-scroll-row={candidate.lotId}>
                          <td className="oqc-wrap">{candidate.lotNo}</td>
                          <td className="oqc-wrap">{locationText(candidate)}</td>
                          <td className="num">{qtyText(candidate.availableQty)}</td>
                          <td className="mid">
                            {index === 0 && refills.length === 0 ? (
                              <PuChip tone="info">{t.recommended}</PuChip>
                            ) : null}{' '}
                            {t.needsScan}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </PuScrollList>
              )}
            </>
          )}
        </section>
      )}
      {removedQty === null || hasPad ? null : (
        <dl className="oqc-removal-result" aria-label={t.result.label}>
          <div>
            <dt>{t.result.before}</dt>
            <dd>{qtyText(limits.lotQty)}</dd>
          </div>
          <div>
            <dt>{t.result.removed}</dt>
            <dd>−{qtyText(removedQty)}</dd>
          </div>
          <div>
            <dt>{t.result.refilled}</dt>
            <dd>+{qtyText(refilledQty)}</dd>
          </div>
          <div>
            <dt>{t.result.after}</dt>
            <dd>
              <b>{afterQty}</b>
            </dd>
          </div>
        </dl>
      )}
    </PuDialog>
  );
};

const RemovalBlocked = ({
  form,
  code,
}: {
  form: PopLotOqcForm;
  code: NonNullable<LotOqcLookup['removalBlockedCode']>;
}) => (
  <PuDialog
    title={t.title}
    onClose={() => {
      if (!form.busy) form.closeRemoval();
    }}
    footer={
      <>
        <PuButton disabled={form.busy} onClick={form.closeRemoval}>
          {closeText}
        </PuButton>
        <PuButton
          variant="primary"
          disabled={!form.canSave || form.changeReasonMissing}
          onClick={() => {
            form.send(null);
          }}
        >
          {t.saveWithoutRemoval}
        </PuButton>
      </>
    }
  >
    <SaveErrorBanner error={form.save.error} />
    <PuNote tone="warn">
      <b>{t.blockedTitle}</b> {removalBlockedTextOf(code)}
    </PuNote>
    {form.changeReasonMissing ? (
      <PuNote tone="warn">{messages.popLotOqc.bar.changeReason}</PuNote>
    ) : null}
  </PuDialog>
);

export const PopLotRemovalDialog = ({ form, hasPad }: { form: PopLotOqcForm; hasPad: boolean }) => {
  const { lookup } = form;
  if (!form.isRemovalOpen || lookup === null) return null;
  const blockedCode = lookup.removalBlockedCode ?? null;

  return blockedCode === null ? (
    <RemovalForm
      form={form}
      lookup={lookup}
      locations={lookup.removalLocations ?? []}
      hasPad={hasPad}
    />
  ) : (
    <RemovalBlocked form={form} code={blockedCode} />
  );
};
