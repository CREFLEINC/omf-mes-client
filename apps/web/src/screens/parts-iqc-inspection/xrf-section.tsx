import { Chip, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DateTimeField } from '../../patterns/date-time-field';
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

const t = messages.partsIqcInspection;

export interface XrfSectionProps {
  parts: readonly XrfPart[];
  form: XrfForm;
  disabled: boolean;
  onChange: (next: XrfForm) => void;
}

interface PartProps {
  part: XrfPart;
  form: XrfForm;
  disabled: boolean;
  onChange: (next: XrfForm) => void;
}

const XrfPartBlock = ({ part, form, disabled, onChange }: PartProps) => {
  const input = form[part.partNo];
  const title = t.xrf.part(part.partNo, part.partName);
  const headingId = `parts-iqc-xrf-part-${String(part.partNo)}`;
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
            onChange(withXrfPart(form, part.partNo, { sampleName: event.target.value }))
          }
        />
        <DateTimeField
          label={t.xrf.testedAt}
          value={input?.testedAt ?? ''}
          disabled={disabled}
          onChange={(testedAt) => onChange(withXrfPart(form, part.partNo, { testedAt }))}
        />
      </div>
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
                      className={bad ? 'parts-iqc-cell parts-iqc-cell-ng' : 'parts-iqc-cell'}
                      inputMode="decimal"
                      aria-label={t.xrf.cell(title, code)}
                      aria-invalid={bad || undefined}
                      value={nd ? t.xrf.nd : (reading?.text ?? '')}
                      disabled={disabled || nd}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) =>
                        onChange(
                          withXrfReading(form, part.partNo, code, {
                            text: withLeadingZero(event.target.value),
                          }),
                        )
                      }
                    />
                    <Chip
                      variant="filter"
                      aria-label={t.xrf.ndLabel(title, code)}
                      aria-pressed={nd}
                      selected={nd}
                      disabled={disabled}
                      onSelectedChange={(on) =>
                        onChange(withXrfReading(form, part.partNo, code, { nd: on, text: '' }))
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

export const XrfSection = ({ parts, form, disabled, onChange }: XrfSectionProps) => {
  if (parts.length === 0) return null;
  const summary = xrfSummaryOf(parts, form);
  return (
    <section className="parts-iqc-card" aria-labelledby="parts-iqc-xrf">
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
            key={part.partNo}
            part={part}
            form={form}
            disabled={disabled}
            onChange={onChange}
          />
        ))}
      </div>
    </section>
  );
};
