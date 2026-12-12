import { Button, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { TimeField, type TimeFieldLabels } from '../../patterns/time-field';

const td = messages.shiftManagement.dialog;

export interface BreakDraft {
  key: string;
  breakName: string;
  startTime: string;
  endTime: string;
}

export const MAX_BREAKS = 10;

export const breakFieldKey = (index: number, field: 'breakName' | 'startTime' | 'endTime') =>
  `breaks[${String(index)}].${field}`;

export const BREAK_FIELDS = Array.from({ length: MAX_BREAKS }, (_, index) =>
  (['breakName', 'startTime', 'endTime'] as const).map((field) => breakFieldKey(index, field)),
).flat();

const labelsOf = (n: number, edge: 'start' | 'end'): TimeFieldLabels => ({
  field: edge === 'start' ? td.breakStart(n) : td.breakEnd(n),
  hourList: edge === 'start' ? td.breakStartHour(n) : td.breakEndHour(n),
  minuteList: edge === 'start' ? td.breakStartMinute(n) : td.breakEndMinute(n),
  hourHead: td.hourHead,
  minuteHead: td.minuteHead,
  placeholder: edge === 'start' ? td.breakStartPlaceholder : td.breakEndPlaceholder,
});

export const BreakRows = ({
  rows,
  fieldErrors,
  onAdd,
  onChange,
  onRemove,
}: {
  rows: readonly BreakDraft[];
  fieldErrors: Readonly<Record<string, string | undefined>>;
  onAdd: () => void;
  onChange: (key: string, patch: Partial<BreakDraft>) => void;
  onRemove: (key: string) => void;
}) => (
  <section className="shift-management-breaks" aria-label={td.breaks}>
    <div className="shift-management-breaks-head">
      <span className="field-label">{td.breaks}</span>
      <Button
        variant="outlined"
        size="sm"
        leadingIcon={<Icon name="add" size={18} />}
        disabled={rows.length >= MAX_BREAKS}
        onClick={onAdd}
      >
        {td.breakAdd}
      </Button>
    </div>
    {rows.length === 0 ? (
      <p className="field-note">{td.breakEmpty}</p>
    ) : (
      <ol className="shift-management-break-list">
        {rows.map((row, index) => {
          const n = index + 1;
          const nameError = fieldErrors[breakFieldKey(index, 'breakName')];
          const startError = fieldErrors[breakFieldKey(index, 'startTime')];
          const endError = fieldErrors[breakFieldKey(index, 'endTime')];
          const error = nameError ?? startError ?? endError;
          return (
            <li key={row.key} className="shift-management-break-row">
              <div className="shift-management-break-fields">
                <TextField
                  aria-label={td.breakName(n)}
                  placeholder={td.breakNamePlaceholder}
                  maxLength={100}
                  required
                  value={row.breakName}
                  onChange={(event) => onChange(row.key, { breakName: event.target.value })}
                />
                <TimeField
                  labels={labelsOf(n, 'start')}
                  hour={row.startTime.slice(0, 2)}
                  minute={row.startTime.slice(3, 5)}
                  disabled={false}
                  invalid={startError !== undefined}
                  blockedTimes={row.endTime === '' ? undefined : [row.endTime]}
                  onChange={(hour, minute) => onChange(row.key, { startTime: `${hour}:${minute}` })}
                  onClear={() => onChange(row.key, { startTime: '' })}
                />
                <TimeField
                  labels={labelsOf(n, 'end')}
                  hour={row.endTime.slice(0, 2)}
                  minute={row.endTime.slice(3, 5)}
                  disabled={false}
                  invalid={endError !== undefined}
                  blockedTimes={row.startTime === '' ? undefined : [row.startTime]}
                  onChange={(hour, minute) => onChange(row.key, { endTime: `${hour}:${minute}` })}
                  onClear={() => onChange(row.key, { endTime: '' })}
                />
                <IconButton
                  icon="delete"
                  size="md"
                  aria-label={td.breakRemove(n)}
                  onClick={() => onRemove(row.key)}
                />
              </div>
              {error !== undefined && (
                <p className="shift-management-break-error" role="alert">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    )}
  </section>
);
