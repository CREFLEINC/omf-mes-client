import { AlertBanner, Button, Chip, EmptyState, Skeleton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { causeNote, PLACEHOLDER_CAUSE_CODES } from './code-options';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';
import {
  completeLockReason,
  openDowntimeWarning,
  saveLockReason,
  startHandlingLockReason,
} from './transitions';
import { formatMoment, occurrenceLabel, statusLabel, type BreakdownDetailView } from './types';

const t = messages.equipmentFailure;

interface ReadOnlyRowProps {
  label: string;
  value: string;
}

const ReadOnlyRow = ({ label, value }: ReadOnlyRowProps) => (
  <div className="field-cell equipment-failure-readonly">
    <span className="field-label">{label}</span>
    <span>{value}</span>
  </div>
);

export interface DetailPaneProps {
  detail: BreakdownDetailView | null;
  isLoading: boolean;
  causeCode: string;
  handlingNote: string;
  fieldErrors: Record<string, string>;
  isSaving: boolean;
  onChangeCause: (value: string) => void;
  onChangeNote: (value: string) => void;
  onSave: () => void;
  onStartHandling: () => void;
  onComplete: () => void;
}

export const DetailPane = ({
  detail,
  isLoading,
  causeCode,
  handlingNote,
  fieldErrors,
  isSaving,
  onChangeCause,
  onChangeNote,
  onSave,
  onStartHandling,
  onComplete,
}: DetailPaneProps) => {
  const noteId = useId();

  if (isLoading) return <Skeleton variant="rect" height="18rem" />;

  if (detail === null) {
    return <EmptyState size="sm" title={t.detail.emptyTitle} description={t.detail.empty} />;
  }

  const startReason = startHandlingLockReason(detail);
  const completeReason = completeLockReason(detail, causeCode, handlingNote);
  const saveReason = saveLockReason(detail);
  const downtimeWarning = openDowntimeWarning(detail);

  return (
    <>
      <div className="notification-card-meta">
        <strong>{detail.breakdownNo ?? String(detail.breakdownId)}</strong>
        <Chip size="sm">{statusLabel(detail.statusCode)}</Chip>
      </div>

      <h3>{t.detail.reportHeading}</h3>
      <p className="pane-lead">{t.detail.reportReadOnly}</p>

      <div className="form-grid">
        <ReadOnlyRow label={t.detail.symptom} value={detail.symptom} />
        <ReadOnlyRow
          label={t.detail.occurrenceState}
          value={occurrenceLabel(detail.occurrenceStateCode)}
        />
        <ReadOnlyRow
          label={t.detail.stoppedAt}
          value={
            detail.stoppedAt === null ? t.detail.stoppedAtUnknown : formatMoment(detail.stoppedAt)
          }
        />
        <ReadOnlyRow label={t.detail.reportedAt} value={formatMoment(detail.reportedAt)} />
        <ReadOnlyRow label={t.detail.reporter} value={detail.reporterWorkerNo} />
        <ReadOnlyRow
          label={t.detail.photos}
          value={
            detail.attachmentCount === 0
              ? t.detail.noPhotos
              : `${t.detail.photoCount(detail.attachmentCount)} · ${t.detail.photosNotViewable}`
          }
        />
      </div>

      <h3>{t.detail.downtimeHeading}</h3>
      <div className="form-grid">
        <ReadOnlyRow
          label={t.detail.downtimeCountLabel}
          value={t.detail.downtimeCount(detail.linkedDowntimeCount)}
        />
        <ReadOnlyRow
          label={t.detail.downtimeMinutesLabel}
          value={
            detail.linkedDowntimeMinutes === null
              ? t.detail.downtimeMinutesUnknown
              : t.detail.downtimeMinutes(detail.linkedDowntimeMinutes)
          }
        />
      </div>

      {downtimeWarning !== null && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={downtimeWarning} />
        </div>
      )}

      <h3>{t.detail.handlingHeading}</h3>
      <div className="form-grid">
        <SelectField
          label={t.detail.causeCode}
          options={[...PLACEHOLDER_CAUSE_CODES]}
          value={causeCode}
          note={causeNote()}
          error={fieldErrors.causeCode}
          placeholder={t.codes.selectPlaceholder}
          disabled={PLACEHOLDER_CAUSE_CODES.length === 0 || saveReason !== null}
          wide
          required
          onChange={onChangeCause}
        />

        <div className="field-cell form-grid-full">
          <FieldLabel htmlFor={noteId} label={t.detail.handlingNote} required />
          <TextField
            id={noteId}
            aria-required="true"
            value={handlingNote}
            disabled={saveReason !== null}
            error={fieldErrors.handlingNote}
            onChange={(event) => {
              onChangeNote(event.target.value);
            }}
          />
        </div>

        <ReadOnlyRow
          label={t.detail.maintenanceOrder}
          value={
            detail.handling.maintenanceOrderId === null
              ? t.detail.noMaintenanceOrder
              : String(detail.handling.maintenanceOrderId)
          }
        />
        <ReadOnlyRow
          label={t.detail.handledAt}
          value={
            detail.handling.handledAt === null
              ? t.table.notAvailable
              : formatMoment(detail.handling.handledAt)
          }
        />
      </div>

      <div className="form-actions">
        <Button variant="outlined" onClick={onSave} disabled={isSaving || saveReason !== null}>
          {t.detail.save}
        </Button>
        <Button
          variant="outlined"
          onClick={onStartHandling}
          disabled={isSaving || startReason !== null}
        >
          {t.actions.startHandling}
        </Button>
        <Button onClick={onComplete} disabled={isSaving || completeReason !== null}>
          {t.actions.complete}
        </Button>
      </div>

      {saveReason !== null && <p className="pane-lead">{saveReason}</p>}
      {startReason !== null && <p className="pane-lead">{startReason}</p>}
      {completeReason !== null && <p className="pane-lead">{completeReason}</p>}
    </>
  );
};
