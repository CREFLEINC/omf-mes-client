import {
  AlertBanner,
  Chip,
  Progress,
  RadioGroup,
  Radio,
  Select,
  TextArea,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useEquipments, type Equipment } from '../../patterns/equipments';
import { playErrorTone } from '../../patterns/error-tone';
import { ListLoading } from '../../patterns/list-loading';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  DAILY,
  MONTHLY,
  NG,
  OK,
  canSubmit,
  hasRange,
  isMeasurement,
  itemsOfType,
  missingRequired,
  needsRemarks,
  resultOf,
  tally,
  toOutboxDraft,
  type Entry,
  type InspectionType,
} from './inspection';
import { NONE, useInspectionItems, useTodaysInspection, type InspectionItem } from './queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.equipmentInspection;
const required = messages.common.required;

type Outcome = 'queued' | 'sent' | 'rejected';

const receivedLabel = (iso: string): string => {
  const at = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

const qtyFieldId = (key: number): string => `inspection-measured-${key}`;

const ItemCard = ({
  item,
  entry,
  uom,
  onFocus,
  onChange,
}: {
  item: InspectionItem;
  entry: Entry | undefined;
  uom: string;
  onFocus: () => void;
  onChange: (next: Entry) => void;
}) => {
  const result = resultOf(item, entry);
  const measurable = hasRange(item);

  return (
    <Card bordered>
      <Card.Body className="card-body inspection__item">
        <div className="inspection__item-head">
          <strong>{`${String(item.sequenceNo)}. ${item.itemName}`}</strong>
          {item.requiredFlag ? <Chip size="sm">{t.items.required}</Chip> : null}
          {result === null ? null : (
            <Chip status={result === OK ? 'success' : 'error'}>
              {result === OK ? t.items.ok : t.items.ng}
            </Chip>
          )}
        </div>

        {measurable ? (
          <>
            <p className="inspection__item-note">
              {t.items.range(String(item.lowerLimit), String(item.upperLimit), uom)}
            </p>
            <TextField
              id={qtyFieldId(item.equipmentInspectionItemId)}
              label={required(t.items.measured)}
              inputMode="none"
              size="lg"
              fullWidth
              value={entry?.measured ?? ''}
              onFocus={onFocus}
              onChange={(event) => {
                onChange({ ...entry, measured: event.target.value });
              }}
            />
          </>
        ) : (
          <>
            {isMeasurement(item) ? (
              <p className="inspection__item-note">{t.items.noRange}</p>
            ) : null}
            <div className="inspection__judge">
              <Button
                variant={entry?.judged === OK ? 'filled' : 'outlined'}
                size="lg"
                onClick={() => {
                  onChange({ ...entry, judged: OK });
                }}
              >
                {t.items.ok}
              </Button>
              <Button
                variant={entry?.judged === NG ? 'filled' : 'outlined'}
                size="lg"
                onClick={() => {
                  onChange({ ...entry, judged: NG });
                }}
              >
                {t.items.ng}
              </Button>
            </div>
          </>
        )}
      </Card.Body>
    </Card>
  );
};

export const EquipmentInspectionScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, countPending, isRejected } = useOutbox();
  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const equipments = useEquipments();

  const [selected, setSelected] = useState<Equipment | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [type, setType] = useState<InspectionType>(DAILY);
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const [remarks, setRemarks] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const typeSection = useRef<HTMLDivElement | null>(null);
  const itemsSection = useRef<HTMLDivElement | null>(null);

  const scanField = useScanField({
    onScan: (value) => {
      setScanned(value);
      setScanSeq((seq) => seq + 1);
    },
  });
  const items = useInspectionItems(selected?.equipmentId ?? null);
  const uoms = useUomCodes(selected !== null);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);
  const today = useTodaysInspection(selected?.equipmentId ?? null, type);

  useEffect(() => {
    if (scanned === null || equipments.data === undefined) {
      return;
    }

    const found = equipments.data.find((item) => item.equipmentCode === scanned);

    if (found !== undefined) {
      setSelected(found);
      setScanned(null);
      setEntries({});
    }
  }, [equipments.data, scanned]);

  const scanMiss =
    scanned !== null && equipments.data !== undefined && selected?.equipmentCode !== scanned
      ? scanned
      : null;

  const ofType = itemsOfType(items.data?.effective ?? [], type);
  const measurables = ofType.filter((item) => hasRange(item));
  const keypadAt = measurables.findIndex((item) => item.equipmentInspectionItemId === keypadFor);
  const keypad =
    keypadAt === -1 ? null : { at: keypadAt, item: measurables[keypadAt] as InspectionItem };

  const counts = tally(ofType, entries);
  const remaining = missingRequired(ofType, entries);
  const submission = {
    equipmentId: selected?.equipmentId ?? 0,
    type,
    items: ofType,
    entries,
    remarks,
  };
  const ready = selected !== null && canSubmit(submission, worker !== null);
  const unsent = countPending(t.record);

  useEffect(() => {
    if (scanMiss !== null) {
      playErrorTone();
    }
  }, [scanMiss, scanSeq]);

  useAdvanceTo(selected !== null, typeSection);
  useAdvanceTo(ofType.length > 0, itemsSection);

  useBackStep(selected !== null, () => {
    setSelected(null);
    setEntries({});
    setKeypadFor(null);
    scanField.focus();
  });

  const complete = async () => {
    if (selected === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    const draft = toOutboxDraft(submission, new Date().toISOString(), worker.workerNo);

    try {
      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (entry: { idempotencyKey: string }) =>
        entry.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((item) => mine(item.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      void queryClient.invalidateQueries({ queryKey: ['equipment-inspection-today'] });

      setOutcome(result === null || result.remaining.some(mine) ? 'queued' : 'sent');
    } finally {
      inFlight.current = false;
    }
  };

  const restart = () => {
    setSelected(null);
    setScanned(null);
    setEntries({});
    setRemarks('');
    setOutcome(null);
    scanField.focus();
  };

  if (outcome !== null) {
    return (
      <div className="inspection">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'queued' ? (
          <AlertBanner variant="warning" title={t.queued.title}>
            {t.queued.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  return (
    <div className={keypad === null ? 'inspection' : 'inspection docked-pad-open'}>
      {unsent === 0 ? null : <AlertBanner variant="warning" title={t.unsent(unsent)} />}

      <section className="inspection__section">
        <h2>{t.equipment.legend}</h2>
        <ScanZone
          field={scanField}
          label={t.equipment.scanLabel}
          prompt={t.equipment.scanPlaceholder}
          error={scanMiss === null ? undefined : t.equipment.notFound(scanMiss)}
        />
        {equipments.isPending ? <ListLoading label={t.equipment.loading} rows={2} /> : null}
        {equipments.isError ? <AlertBanner variant="error" title={t.equipment.loadFailed} /> : null}
        {equipments.data === undefined ? null : (
          <div className="inspection__field">
            <label htmlFor="inspection-pick">{t.equipment.pickLabel}</label>
            <Select
              id="inspection-pick"
              placeholder={t.equipment.pickPlaceholder}
              size="lg"
              value={selected === null ? null : String(selected.equipmentId)}
              onChange={(value) => {
                const picked = Number(value);
                setSelected(equipments.data.find((item) => item.equipmentId === picked) ?? null);
                setEntries({});
              }}
              options={equipments.data.map((item) => ({
                value: String(item.equipmentId),
                label: `${item.equipmentCode} ${item.equipmentName}`,
              }))}
            />
          </div>
        )}
      </section>

      <section className="inspection__section" ref={typeSection}>
        <h2>{t.type.legend}</h2>
        <RadioGroup
          name="inspection-type"
          value={type}
          onChange={(value) => {
            setType(value as InspectionType);
            setEntries({});
          }}
        >
          <Radio value={DAILY}>{t.type.daily}</Radio>
          <Radio value={MONTHLY}>{t.type.monthly}</Radio>
        </RadioGroup>
        {selected === null ? null : today.isError ? (
          <p className="inspection__note">{t.type.todayUnknown}</p>
        ) : today.data == null ? (
          today.isSuccess ? (
            <p className="inspection__note">{t.type.todayNone}</p>
          ) : null
        ) : (
          <AlertBanner
            variant="info"
            title={t.type.todayDone(
              receivedLabel(today.data.inspectedAt),
              today.data.inspectorWorkerNo,
            )}
          />
        )}
      </section>

      {selected === null ? null : (
        <section className="inspection__section" ref={itemsSection}>
          <h2>{t.items.legend}</h2>
          {items.isPending ? <ListLoading label={t.items.loading} /> : null}
          {items.isError ? (
            <FailureBanner variant="error" title={failureText(items.error, t.items.loadFailed)} />
          ) : null}
          {items.data === undefined ? null : (
            <>
              <p className="inspection__note">
                {t.items.receivedAt(receivedLabel(items.data.receivedAt))}
              </p>
              {items.data.resolvedFromLevelCode === NONE ? (
                <AlertBanner variant="warning" title={t.items.none} />
              ) : ofType.length === 0 ? (
                <AlertBanner variant="warning" title={t.items.noneForType} />
              ) : (
                <>
                  <Progress value={counts.judged} max={ofType.length} />
                  <p className="inspection__note">
                    {t.items.progress(counts.judged, ofType.length)}
                  </p>
                  <ul className="list-box list-box--rows">
                    {ofType.map((item) => (
                      <li key={item.equipmentInspectionItemId}>
                        <ItemCard
                          item={item}
                          entry={entries[item.equipmentInspectionItemId]}
                          uom={uomOf(item.uomId)}
                          onFocus={() => {
                            setKeypadFor(item.equipmentInspectionItemId);
                          }}
                          onChange={(next) => {
                            setEntries((current) => ({
                              ...current,
                              [item.equipmentInspectionItemId]: next,
                            }));
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </section>
      )}

      {ofType.length === 0 ? null : (
        <section className="inspection__section">
          <h2>{t.summary.legend}</h2>
          <p>{t.summary.counts(counts.ok, counts.ng)}</p>
          {counts.ng === 0 ? null : <AlertBanner variant="warning" title={t.summary.ngNotice} />}
          <TextArea
            label={needsRemarks(counts) ? required(t.summary.remarks) : t.summary.remarks}
            size="lg"
            fullWidth
            rows={2}
            value={remarks}
            onChange={(event) => {
              setRemarks(event.target.value);
            }}
            error={
              needsRemarks(counts) && remarks.trim() === '' ? t.summary.remarksRequired : undefined
            }
          />
          {remaining === null ? null : (
            <p className="inspection__note">{t.summary.remainingRequired(remaining.itemName)}</p>
          )}
          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
          <div className="action-bar">
            <Button
              className="inspection__wide"
              variant="filled"
              size="2xl"
              disabled={!ready}
              onClick={() => void complete()}
            >
              {t.submit}
            </Button>
          </div>
        </section>
      )}
      {keypad === null ? null : (
        <DockedNumberPad
          head={t.items.measuredOf(keypad.item.itemName)}
          fieldId={qtyFieldId(keypad.item.equipmentInspectionItemId)}
          value={entries[keypad.item.equipmentInspectionItemId]?.measured ?? ''}
          onChange={(next) => {
            setEntries((current) => ({
              ...current,
              [keypad.item.equipmentInspectionItemId]: {
                ...current[keypad.item.equipmentInspectionItemId],
                measured: next,
              },
            }));
          }}
          onClose={() => {
            setKeypadFor(null);
          }}
          move={{
            canPrevious: keypad.at > 0,
            canNext: keypad.at < measurables.length - 1,
            onPrevious: () => {
              setKeypadFor(measurables[keypad.at - 1]?.equipmentInspectionItemId ?? null);
            },
            onNext: () => {
              setKeypadFor(measurables[keypad.at + 1]?.equipmentInspectionItemId ?? null);
            },
            previousLabel: t.items.previousItem,
            nextLabel: t.items.nextItem,
          }}
          allowDecimal
        />
      )}
    </div>
  );
};
