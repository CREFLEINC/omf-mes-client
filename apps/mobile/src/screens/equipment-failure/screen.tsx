import {
  AlertBanner,
  Checkbox,
  Radio,
  RadioGroup,
  Select,
  TextArea,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../patterns/button';
import { ListLoading } from '../../patterns/list-loading';
import { useOnlineStatus } from '../../patterns/online-status';
import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { playErrorTone } from '../../patterns/error-tone';
import { locationNameOrCode } from '../../patterns/location-label';
import { useLocation } from '../../patterns/locations';
import { capturePhoto, readCapturedPhoto, type CapturedPhoto } from '../../patterns/photo-capture';
import { useOutbox } from '../../patterns/outbox';
import { useScreenTitle } from '../../patterns/screen-title';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { useEquipments, type Equipment } from '../../patterns/equipments';
import { useOpenBreakdownCount, useRecentSymptoms } from './queries';
import {
  MAX_PHOTOS,
  PHOTO_QUEUE_LIMIT_BYTES,
  scanMissOf,
  toOutboxDraft,
  toPhotoDrafts,
  validateReport,
  type OccurrenceState,
} from './report';
import './screen.css';

const t = messages.equipmentFailureReport;
const required = messages.common.required;

type PendingPhoto = CapturedPhoto & { listKey: string };

type Outcome = 'queued' | 'sent' | 'rejected';

const EquipmentPicker = ({
  equipments,
  selected,
  onSelect,
}: {
  equipments: Equipment[];
  selected: Equipment | null;
  onSelect: (equipment: Equipment | null) => void;
}) => {
  const id = 'equipment-failure-pick';

  return (
    <div className="equipment-failure__field">
      <label htmlFor={id}>{t.equipment.pickLabel}</label>
      <Select
        id={id}
        placeholder={t.equipment.pickPlaceholder}
        size="lg"
        value={selected === null ? null : String(selected.equipmentId)}
        onChange={(value) => {
          const picked = Number(value);
          onSelect(equipments.find((item) => item.equipmentId === picked) ?? null);
        }}
        options={equipments.map((item) => ({
          value: String(item.equipmentId),
          label: `${item.equipmentCode} ${item.equipmentName}`,
        }))}
      />
    </div>
  );
};

export const EquipmentFailureScreen = () => {
  useScreenTitle(t.title);
  const online = useOnlineStatus();
  const { countPending, enqueue, flush, pendingBytes, isRejected } = useOutbox();
  const { worker } = useWorkerSession();
  const equipments = useEquipments();

  const [selected, setSelected] = useState<Equipment | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [symptom, setSymptom] = useState('');
  const [state, setState] = useState<OccurrenceState | null>(null);
  const [stoppedAt, setStoppedAt] = useState('');
  const [notify, setNotify] = useState(true);
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const [scanSeq, setScanSeq] = useState(0);
  const symptomSection = useRef<HTMLDivElement | null>(null);

  const openBreakdowns = useOpenBreakdownCount(selected?.equipmentId ?? null);
  const recent = useRecentSymptoms(selected?.equipmentId ?? null);
  const location = useLocation(selected?.locationId ?? null);

  const scanField = useScanField({
    onScan: (value) => {
      setScanned(value);
      setScanSeq((seq) => seq + 1);
    },
  });

  useEffect(() => {
    if (scanned === null || equipments.data === undefined) {
      return;
    }

    const found = equipments.data.find((item) => item.equipmentCode === scanned);

    if (found !== undefined) {
      setSelected(found);
      setScanned(null);
    }
  }, [equipments.data, scanned]);

  const scanMiss = scanMissOf(scanned, equipments.data !== undefined, selected?.equipmentCode);

  const validity = validateReport({
    equipmentId: selected?.equipmentId,
    symptom,
    occurrenceState: state ?? undefined,
  });

  const queuedBytes = pendingBytes + photos.reduce((total, photo) => total + photo.data.length, 0);
  const photoFull = photos.length >= MAX_PHOTOS;
  const photoTooHeavy = queuedBytes >= PHOTO_QUEUE_LIMIT_BYTES;

  const unsent = countPending(t.record.report);

  useEffect(() => {
    if (scanMiss !== null) {
      playErrorTone();
    }
  }, [scanMiss, scanSeq]);

  useAdvanceTo(selected !== null, symptomSection);

  useBackStep(selected !== null, () => {
    setSelected(null);
    scanField.focus();
  });

  const takePhoto = async () => {
    try {
      const captured = await readCapturedPhoto(await capturePhoto());
      setPhotos((current) => [...current, { ...captured, listKey: crypto.randomUUID() }]);
      setPhotoError(null);
    } catch {
      setPhotoError(t.photo.failed);
    }
  };

  const report = async () => {
    if (selected === null || state === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const occurredAt = new Date().toISOString();
      const reportId = crypto.randomUUID();
      const draft = toOutboxDraft(
        {
          equipmentId: selected.equipmentId,
          symptom,
          occurrenceState: state,
          stoppedAt: stoppedAt === '' ? null : stoppedAt,
          notifyAssignee: notify,
        },
        occurredAt,
        reportId,
        worker.workerNo,
      );

      try {
        await enqueue(draft);

        for (const photo of toPhotoDrafts(photos, draft, occurredAt, reportId)) {
          await enqueue(photo);
        }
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

      const stuck = result === null || result.remaining.some(mine);

      setOutcome(stuck ? 'queued' : 'sent');
    } finally {
      inFlight.current = false;
    }
  };

  const restart = () => {
    setSelected(null);
    setScanned(null);
    setSymptom('');
    setState(null);
    setStoppedAt('');
    setNotify(true);
    setPhotos([]);
    setPhotoError(null);
    setOutcome(null);
    setSaveFailed(false);
    scanField.focus();
  };

  if (outcome !== null) {
    return (
      <div className="equipment-failure">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'queued' ? (
          <AlertBanner variant="warning" title={t.queued.title}>
            {photos.length === 0
              ? t.queued.description
              : `${t.queued.description} ${t.photo.waiting(photos.length)}`}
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
    <div className="equipment-failure">
      {unsent === 0 ? null : (
        <AlertBanner variant="warning" title={t.unsent(unsent)}>
          {t.unsentHint}
        </AlertBanner>
      )}

      <section className="equipment-failure__section">
        <h2>{t.equipment.legend}</h2>
        <ScanZone
          field={scanField}
          label={required(t.equipment.scanLabel)}
          prompt={t.equipment.scanPlaceholder}
          error={scanMiss === null ? undefined : t.equipment.notFound(scanMiss)}
        />

        {equipments.isPending ? <ListLoading label={t.equipment.loading} rows={2} /> : null}
        {equipments.isError ? <AlertBanner variant="error" title={t.equipment.loadFailed} /> : null}
        {equipments.data === undefined ? null : (
          <EquipmentPicker
            equipments={equipments.data}
            selected={selected}
            onSelect={setSelected}
          />
        )}

        {selected === null ? null : location.isError ? (
          <p className="equipment-failure__note">{t.equipment.locationUnknown}</p>
        ) : location.data === undefined ? null : (
          <p className="equipment-failure__note">
            {t.equipment.location(locationNameOrCode(location.data))}
          </p>
        )}

        {openBreakdowns.data !== undefined && openBreakdowns.data > 0 ? (
          <AlertBanner variant="warning" title={t.equipment.openBreakdowns(openBreakdowns.data)} />
        ) : null}
      </section>

      <section className="equipment-failure__section" ref={symptomSection}>
        <h2>{t.symptom.legend}</h2>
        <TextArea
          label={required(t.symptom.label)}
          placeholder={t.symptom.placeholder}
          helperText={t.symptom.hint}
          size="lg"
          fullWidth
          rows={3}
          value={symptom}
          error={symptom !== '' && validity.symptomMissing ? t.symptom.required : undefined}
          onChange={(event) => {
            setSymptom(event.target.value);
          }}
        />
        {recent.data === undefined || recent.data.length === 0 ? null : (
          <>
            <p className="equipment-failure__note">{t.symptom.recentLegend}</p>
            <ul className="equipment-failure__recent">
              {recent.data.map((past) => (
                <li key={past}>
                  <Button
                    className="equipment-failure__wide"
                    variant="outlined"
                    size="lg"
                    onClick={() => {
                      setSymptom(past);
                    }}
                  >
                    {past}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="equipment-failure__section">
        <h2>{t.photo.legend}</h2>
        <Button
          variant="outlined"
          size="lg"
          disabled={selected === null || photoFull || photoTooHeavy}
          onClick={() => {
            void takePhoto();
          }}
        >
          {t.photo.take(photos.length, MAX_PHOTOS)}
        </Button>

        {photos.length === 0 ? null : (
          <ul className="equipment-failure__photos">
            {photos.map((photo) => (
              <li key={photo.listKey}>
                <img src={photo.previewUrl} alt={t.photo.thumbnail} />
              </li>
            ))}
          </ul>
        )}

        {photoFull ? <p className="equipment-failure__note">{t.photo.full}</p> : null}
        {photoTooHeavy ? <p className="equipment-failure__note">{t.photo.tooHeavy}</p> : null}
        {photoError === null ? null : <AlertBanner variant="warning" title={photoError} />}
      </section>

      <section className="equipment-failure__section">
        <h2>{t.state.legend}</h2>
        <RadioGroup
          name="occurrence-state"
          aria-label={t.state.label}
          value={state ?? undefined}
          onChange={(value) => {
            setState(value as OccurrenceState);
            if (value !== 'STOPPED') {
              setStoppedAt('');
            }
          }}
        >
          <Radio value="STOPPED">{t.state.stopped}</Radio>
          <Radio value="ABNORMAL">{t.state.abnormal}</Radio>
        </RadioGroup>

        {state === 'STOPPED' ? (
          <>
            <TextField
              type="time"
              label={t.state.stoppedAtLabel}
              helperText={t.state.stoppedAtHint}
              size="lg"
              value={stoppedAt}
              onChange={(event) => {
                setStoppedAt(event.target.value);
              }}
            />
            <p className="equipment-failure__note">{t.state.downtimeNotice}</p>
          </>
        ) : null}
      </section>

      <section className="equipment-failure__section">
        <h2>{t.notify.legend}</h2>
        <Checkbox
          checked={notify}
          onChange={(event) => {
            setNotify(event.target.checked);
          }}
        >
          {t.notify.label}
        </Checkbox>
        {online ? null : <p className="equipment-failure__note">{t.notify.offline}</p>}
      </section>

      {saveFailed ? (
        <AlertBanner variant="error" title={t.saveFailed.title}>
          {t.saveFailed.description}
        </AlertBanner>
      ) : null}

      <div className="action-bar">
        <Button
          className="equipment-failure__wide"
          variant="filled"
          size="xl"
          disabled={!validity.canSubmit || worker === null}
          onClick={() => {
            void report();
          }}
        >
          {t.submit}
        </Button>
      </div>
    </div>
  );
};
