import { Button, Chip, Field, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { useInspectionCellSelection } from '../../patterns/inspection-cell-selection';
import { DateTimeField } from '../../patterns/date-time-field';
import { inspectionPasteOf } from '../../patterns/inspection-grid-paste';
import { navigateInspectionGrid } from '../../patterns/inspection-grid-navigation';
import { withLeadingZero } from './form-state';
import { ACCEPTED, REJECTED } from './judgment';
import {
  isXrfTextInvalid,
  judgeXrf,
  withXrfPart,
  withXrfReading,
  xrfSummaryOf,
  type XrfForm,
  type XrfPart,
} from './xrf';
import type { XrfReports } from './xrf-report';

const t = messages.partsIqcInspection;

export interface XrfSectionProps {
  parts: readonly XrfPart[];
  form: XrfForm;
  disabled: boolean;
  onChange: (next: XrfForm) => void;
  reports?: XrfReports;
}

interface ReportFieldProps {
  title: string;
  attachmentId: number | null;
  reports: XrfReports;
  disabled: boolean;
  onPick: (attachmentId: number | null) => void;
}

const XrfReportField = ({ title, attachmentId, reports, disabled, onPick }: ReportFieldProps) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = () => fileInput.current?.click();
  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    const uploaded = await reports.upload(file);
    setBusy(false);
    if (uploaded === null) setError(t.xrf.reportFailed);
    else onPick(uploaded);
  };
  const open = async (id: number) => {
    setError(null);
    if (!(await reports.open(id))) setError(t.xrf.reportOpenFailed);
  };
  return (
    <Field
      label={t.xrf.report}
      labelAs="span"
      helperText={reports.ready ? undefined : t.xrf.reportAfterDraft}
      error={error ?? undefined}
    >
      <div className="parts-iqc-xrf-report">
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,image/*"
          hidden
          aria-label={t.xrf.reportPick(title)}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) void upload(file);
          }}
        />
        {attachmentId === null ? (
          <Button
            type="button"
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="upload" size={18} />}
            disabled={disabled || !reports.ready}
            loading={busy}
            onClick={choose}
          >
            {t.xrf.reportUpload}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="text"
              size="sm"
              leadingIcon={<Icon name="attach_file" size={18} />}
              onClick={() => void open(attachmentId)}
            >
              {reports.fileNameOf(attachmentId) ?? t.xrf.report}
            </Button>
            <Button
              type="button"
              variant="outlined"
              size="sm"
              disabled={disabled}
              loading={busy}
              onClick={choose}
            >
              {t.xrf.reportChange}
            </Button>
            <IconButton
              type="button"
              icon="close"
              size="sm"
              aria-label={t.xrf.reportRemove(title)}
              disabled={disabled || busy}
              onClick={() => onPick(null)}
            />
          </>
        )}
      </div>
    </Field>
  );
};

interface PartProps {
  onReading: (itemId: number, code: string, text: string) => void;
  part: XrfPart;
  form: XrfForm;
  disabled: boolean;
  onChange: (next: XrfForm) => void;
  reports?: XrfReports;
  latest: () => { form: XrfForm; onChange: (next: XrfForm) => void };
}

const XrfPartBlock = ({ part, form, disabled, onChange, reports, latest, onReading }: PartProps) => {
  const input = form[part.itemId];
  const title = part.name;
  const headingId = `parts-iqc-xrf-part-${String(part.itemId)}`;
  const anyInvalid = part.elements.some((element) =>
    isXrfTextInvalid(input?.readings[element.elementCode]),
  );
  return (
    <div className="parts-iqc-xrf-part" role="group" aria-labelledby={headingId}>
      <div className="parts-iqc-xrf-part-head">
        <h4 id={headingId}>{title}</h4>
        <span className="parts-iqc-muted">{t.xrf.material(part.materialName)}</span>
      </div>
      <div className="parts-iqc-xrf-fields">
        <TextField
          fullWidth
          label={t.xrf.sampleName}
          value={input?.sampleName ?? ''}
          maxLength={100}
          disabled={disabled}
          onChange={(event) =>
            onChange(withXrfPart(form, part.itemId, { sampleName: event.target.value }))
          }
        />
        <DateTimeField
          label={t.xrf.testedAt}
          value={input?.testedAt ?? ''}
          disabled={disabled}
          onChange={(testedAt) => onChange(withXrfPart(form, part.itemId, { testedAt }))}
        />
      </div>
      {reports === undefined ? null : (
        <XrfReportField
          title={title}
          attachmentId={input?.attachmentId ?? null}
          reports={reports}
          disabled={disabled}
          onPick={(attachmentId) => {
            const now = latest();
            now.onChange(withXrfPart(now.form, part.itemId, { attachmentId }));
          }}
        />
      )}
      <table className="parts-iqc-grid parts-iqc-xrf-grid">
        <thead>
          <tr>
            <th scope="col" className="parts-iqc-xrf-element">
              {t.xrf.element}
            </th>
            <th scope="col">{t.xrf.content}</th>
            <th scope="col" className="parts-iqc-xrf-limit">
              {t.xrf.limit}
            </th>
            <th scope="col" className="parts-iqc-verdict-head">
              {t.xrf.judgment}
            </th>
          </tr>
        </thead>
        <tbody>
          {part.elements.map((element) => {
            const code = element.elementCode;
            const reading = input?.readings[code];
            const nd = reading?.nd === true;
            const judgment = judgeXrf(reading, element.upperLimitPpm);
            const bad = judgment === REJECTED || isXrfTextInvalid(reading);
            return (
              <tr key={code}>
                <th scope="row">{code}</th>
                <td>
                  <div className="parts-iqc-xrf-value">
                    <input
                      data-inspection-cell
                      data-batch-cell={`${part.itemId}/${code}`}
                      data-xrf-item={part.itemId}
                      data-xrf-element={code}
                      className={bad ? 'parts-iqc-cell parts-iqc-cell-ng' : 'parts-iqc-cell'}
                      inputMode="decimal"
                      aria-label={t.xrf.cell(title, code)}
                      aria-invalid={bad || undefined}
                      value={nd ? t.xrf.nd : (reading?.text ?? '')}
                      disabled={disabled || nd}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) => onReading(part.itemId, code, event.target.value)}
                    />
                    <Chip
                      variant="filter"
                      aria-label={t.xrf.ndLabel(title, code)}
                      aria-pressed={nd}
                      selected={nd}
                      disabled={disabled}
                      onSelectedChange={(on) =>
                        onChange(withXrfReading(form, part.itemId, code, { nd: on, text: '' }))
                      }
                    >
                      {t.xrf.nd}
                    </Chip>
                  </div>
                </td>
                <td data-align="end" className="parts-iqc-xrf-limit">
                  {t.xrf.limitValue(element.upperLimitPpm)}
                </td>
                <td
                  data-align="center"
                  className={
                    judgment === REJECTED
                      ? 'parts-iqc-verdict parts-iqc-verdict-ng'
                      : judgment === ACCEPTED
                        ? 'parts-iqc-verdict parts-iqc-verdict-ok'
                        : 'parts-iqc-verdict'
                  }
                >
                  {judgment === null ? '' : t.judgment[judgment]}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {anyInvalid && (
        <p className="field-error" role="alert">
          {t.xrf.invalid}
        </p>
      )}
    </div>
  );
};

export const XrfSection = ({ parts, form, disabled, onChange, reports }: XrfSectionProps) => {
  const current = useRef({ form, onChange });
  current.current = { form, onChange };
  const batch = useInspectionCellSelection(parts.flatMap((part) => part.elements.map((element) => `${part.itemId}/${element.elementCode}`)), disabled);
  if (parts.length === 0) return null;
  const summary = xrfSummaryOf(parts, form);
  return (
    <section
      {...batch.bind}
      className="parts-iqc-card"
      aria-labelledby="parts-iqc-xrf"
      onKeyDown={navigateInspectionGrid}
      onPaste={(event) => {
        const edits = inspectionPasteOf(event, 'input[data-inspection-cell]');
        if (edits === null) return;
        const next = edits.reduce((value, { input, text }) => withXrfReading(
          value, Number(input.dataset.xrfItem), input.dataset.xrfElement!,
          text.toUpperCase() === 'ND' ? { nd: true, text: '' } : { nd: false, text: withLeadingZero(text) },
        ), form);
        onChange(next);
      }}
    >
      <div className="parts-iqc-block-head">
        <h3 id="parts-iqc-xrf">{t.xrf.heading}</h3>
        <span className="parts-iqc-muted">
          {t.xrf.progress(summary.filledParts, summary.parts, summary.exceeded)}
        </span>
      </div>
      <p className="parts-iqc-muted">{t.xrf.note}</p>
      <div className="parts-iqc-xrf-parts">
        {parts.map((part) => (
          <XrfPartBlock
            key={part.itemId}
            part={part}
            onReading={(itemId, code, text) => {
              const patch = text.trim().toUpperCase() === 'ND' ? { nd: true, text: '' } : { nd: false, text: withLeadingZero(text) };
              if (batch.selected.size < 2) { onChange(withXrfReading(form, itemId, code, patch)); return; }
              let next = form;
              for (const target of parts) for (const element of target.elements) {
                if (batch.selected.has(`${target.itemId}/${element.elementCode}`)) next = withXrfReading(next, target.itemId, element.elementCode, patch);
              }
              onChange(next);
            }}
            form={form}
            disabled={disabled}
            onChange={onChange}
            reports={reports}
            latest={() => current.current}
          />
        ))}
      </div>
    </section>
  );
};
