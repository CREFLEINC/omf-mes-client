import { AlertBanner, IconButton, Select, TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { useLocations } from '../../patterns/locations';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { ScanReplaceDialog } from '../../patterns/scan-replace-dialog';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { useItemsByCode, useWarehouses } from './queries';
import {
  canSubmit,
  qtyProblem,
  itemOfCode,
  toOutboxDraft,
  type RecycleDraft,
  type RecycleEntry,
} from './recycle';
import './screen.css';

const t = messages.recycleEntry;

type Outcome = 'queued' | 'sent' | 'rejected';

const emptyDraft: RecycleDraft = {
  itemCode: '',
  warehouseId: null,
  location: null,
  quantity: '',
  remarks: '',
};

export const RecycleEntryScreen = () => {
  useScreenTitle(t.title);

  const { enqueue, flush, isRejected, loaded } = useOutbox();
  const { worker } = useWorkerSession();

  const [draft, setDraft] = useState<RecycleDraft>(emptyDraft);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [searching, setSearching] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [lotNo, setLotNo] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);

  const patch = (next: Partial<RecycleDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  };

  const take = (value: string) => {
    const code = value.trim();

    if (code === '') {
      return;
    }

    setSearching(code);

    setDraft({ ...emptyDraft, itemCode: code });
    setSaveFailed(false);
  };

  const scanField = useScanField({ onScan: take, applied: draft.itemCode });

  const rows = useItemsByCode(searching);
  const warehouses = useWarehouses();
  const locations = useLocations(draft.warehouseId);
  const uoms = useUomCodes(true);

  const item = rows.data === undefined ? null : itemOfCode(rows.data, searching ?? '');
  const missing = rows.data !== undefined && item === null;

  const ready = loaded && canSubmit(draft, item, worker !== null);
  const uom = item?.baseUomId === undefined ? null : (uoms.data?.get(item.baseUomId) ?? null);

  const qtyMessage = (): string | undefined => {
    const problem = qtyProblem(draft.quantity);

    return problem === null || draft.quantity === '' ? undefined : t.qty[problem];
  };

  const restart = () => {
    setDraft(emptyDraft);
    setSearching(null);
    setOutcome(null);
    setLotNo(null);
    setSaveFailed(false);
    scanField.focus();
  };

  const submit = async () => {
    if (
      worker === null ||
      item === null ||
      draft.warehouseId === null ||
      draft.location === null ||
      inFlight.current
    ) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const entry = toOutboxDraft(
        draft,
        item.itemId,
        draft.warehouseId,
        draft.location.locationId,
        new Date(),
        worker.workerNo,
      );

      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      if (result === null || result.remaining.some(mine)) {
        setOutcome('queued');
        return;
      }

      const sent = result.responses.get(entry.idempotencyKey) as RecycleEntry | undefined;

      setLotNo(sent?.lotNo ?? null);
      setOutcome('sent');
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="recycle">
        {outcome === 'sent' ? (
          <AlertBanner variant="success" title={t.sent.title}>
            {lotNo === null ? null : <p data-full-lot={lotNo}>{t.sent.lotNo(lotNo)}</p>}
          </AlertBanner>
        ) : null}
        {outcome === 'queued' ? (
          <AlertBanner variant="warning" title={t.queued.title}>
            <p>{t.queued.description}</p>
            <p>{t.queued.labelLater}</p>
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button className="recycle__wide" variant="filled" size="2xl" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  const padOpen = keypadOpen && item !== null;

  return (
    <div className={padOpen ? 'recycle docked-pad-open' : 'recycle'}>
      <section className="recycle__section">
        <h2>{t.item.legend}</h2>
        <ScanZone
          field={scanField}
          label={t.item.label}
          prompt={t.item.placeholder}
          tools={
            <IconButton
              icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
              size="lg"
              aria-label={scanField.manual ? t.item.manualSubmit : t.item.manualLabel}
              onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
            />
          }
        />

        {rows.isPending && searching !== null ? <p role="status">{t.item.searching}</p> : null}
        {rows.isError ? <AlertBanner variant="error" title={t.item.loadFailed} /> : null}
        {missing ? (
          <AlertBanner variant="warning" title={t.item.notFound(searching ?? draft.itemCode)}>
            {t.item.notFoundWhy}
          </AlertBanner>
        ) : null}

        {item === null ? null : (
          <Card bordered>
            <Card.Body className="card-body recycle__card">
              <strong>{t.item.chosen(item.itemCode, item.itemName)}</strong>
              <p>{uom === null ? t.item.uomUnknown : t.item.uom(uom)}</p>
            </Card.Body>
          </Card>
        )}
      </section>

      {item === null ? null : (
        <>
          <section className="recycle__section">
            <h2>{t.place.legend}</h2>
            {warehouses.isPending ? <p role="status">{t.place.warehouseLoading}</p> : null}
            {warehouses.isError ? (
              <AlertBanner variant="error" title={t.place.warehouseLoadFailed} />
            ) : null}
            {warehouses.isSuccess && warehouses.data.length === 0 ? (
              <AlertBanner variant="warning" title={t.place.warehouseNone} />
            ) : null}
            {warehouses.data === undefined ? null : (
              <div className="recycle__field">
                <label htmlFor="recycle-warehouse">{t.place.warehouseLabel}</label>
                <Select
                  id="recycle-warehouse"
                  placeholder={t.place.warehousePlaceholder}
                  size="xl"
                  value={draft.warehouseId === null ? null : String(draft.warehouseId)}
                  onChange={(value) => {
                    patch({ warehouseId: Number(value), location: null });
                  }}
                  options={warehouses.data.map((each) => ({
                    value: String(each.warehouseId),
                    label: each.warehouseName,
                  }))}
                />
              </div>
            )}

            {draft.warehouseId === null ? null : (
              <>
                {locations.isPending ? <p role="status">{t.place.locationLoading}</p> : null}
                {locations.isError ? (
                  <AlertBanner variant="error" title={t.place.locationLoadFailed} />
                ) : null}
                {locations.isSuccess && locations.data.length === 0 ? (
                  <AlertBanner variant="warning" title={t.place.locationNone} />
                ) : null}
                {locations.data === undefined ? null : (
                  <div className="recycle__field">
                    <label htmlFor="recycle-location">{t.place.locationLabel}</label>
                    <Select
                      id="recycle-location"
                      placeholder={t.place.locationPlaceholder}
                      size="xl"
                      value={draft.location === null ? null : String(draft.location.locationId)}
                      onChange={(value) => {
                        patch({
                          location:
                            locations.data.find((each) => each.locationId === Number(value)) ??
                            null,
                        });
                      }}
                      options={locations.data.map((each) => ({
                        value: String(each.locationId),
                        label: `${each.locationCode} ${each.locationName}`,
                      }))}
                    />
                  </div>
                )}
              </>
            )}
          </section>

          <section className="recycle__section">
            <h2>{t.qty.legend}</h2>
            <TextField
              label={t.qty.label}
              inputMode="none"
              size="xl"
              fullWidth
              value={draft.quantity}
              onChange={(event) => {
                patch({ quantity: event.target.value });
              }}
              onFocus={() => {
                setKeypadOpen(true);
              }}
              error={qtyMessage()}
            />
            <TextArea
              label={t.qty.remarks}
              size="xl"
              fullWidth
              value={draft.remarks}
              onChange={(event) => {
                patch({ remarks: event.target.value });
              }}
            />
          </section>

          <section className="recycle__section">
            {saveFailed ? (
              <AlertBanner variant="error" title={t.saveFailed.title}>
                {t.saveFailed.description}
              </AlertBanner>
            ) : null}
            <p className="recycle__note">{t.numberLater}</p>
            <Button
              className="recycle__wide"
              variant="filled"
              size="2xl"
              disabled={!ready}
              onClick={() => void submit()}
            >
              {t.submit}
            </Button>
          </section>
        </>
      )}

      <ScanReplaceDialog field={scanField} />

      {!padOpen ? null : (
        <DockedNumberPad
          head={t.qty.label}
          value={draft.quantity}
          onChange={(value) => {
            patch({ quantity: value });
          }}
          onClose={() => {
            setKeypadOpen(false);
          }}
          allowDecimal
        />
      )}
    </div>
  );
};
