import { messages } from '@omf-mes/i18n';

import {
  PuButton,
  PuDialog,
  PuDigitCells,
  PuKeypad,
  PuNote,
  dateOfDigits,
  timeOfDigits,
  usePuDigitCells,
  type PuDigitCell,
} from '../../patterns/pop-uniform';

import { toTimeFieldDraft, type TimeFieldDraft } from './interval';

const t = messages.downtimeRegister.interval;

type CellKey = 'year' | 'month' | 'day' | 'hour' | 'minute';

const DATE_CELLS: readonly PuDigitCell<CellKey>[] = [
  { key: 'year', length: 4, label: t.pad.year },
  { key: 'month', length: 2, label: t.pad.month, before: '-' },
  { key: 'day', length: 2, label: t.pad.day, before: '-' },
];

const TIME_CELLS: readonly PuDigitCell<CellKey>[] = [
  { key: 'hour', length: 2, label: t.pad.hour },
  { key: 'minute', length: 2, label: t.pad.minute, before: ':' },
];

const CELLS = [...DATE_CELLS, ...TIME_CELLS];

export const TimePadDialog = ({
  title,
  initial,
  first,
  onCancel,
  onConfirm,
}: {
  title: string;
  initial: TimeFieldDraft;
  first: 'day' | 'hour';
  onCancel: () => void;
  onConfirm: (next: TimeFieldDraft) => void;
}) => {
  const pad = usePuDigitCells<CellKey>(
    CELLS,
    (() => {
      const date = initial.date === '' ? toTimeFieldDraft(new Date()).date : initial.date;

      return {
        year: date.slice(0, 4),
        month: date.slice(5, 7),
        day: date.slice(8, 10),
        hour: initial.time.slice(0, 2),
        minute: initial.time.slice(3, 5),
      };
    })(),
    first,
  );
  const { year, month, day, hour, minute } = pad.values;
  const date = dateOfDigits(year, month, day);
  const time = timeOfDigits(hour, minute);
  const isDateEmpty = year === '' && month === '' && day === '';
  const isTimeEmpty = hour === '' && minute === '';
  const isDateInvalid = year.length === 4 && month !== '' && day !== '' && date === '';
  const isTimeInvalid = hour !== '' && minute !== '' && time === '';
  const canConfirm = (isDateEmpty || date !== '') && (isTimeEmpty || time !== '');

  return (
    <PuDialog
      title={title}
      onClose={onCancel}
      keyboard={
        <PuKeypad
          targetLabel={pad.targetLabel}
          decimal={false}
          onKey={pad.pressKey}
          onClearAll={pad.clear}
        />
      }
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            disabled={!canConfirm}
            onClick={() => {
              if (canConfirm) onConfirm({ date, time });
            }}
          >
            {messages.popUniform.dialog.confirm}
          </PuButton>
        </>
      }
    >
      <div className="dt-pad">
        <div className="pu-field" role="group" aria-label={t.date}>
          <span className="pu-label">{t.date}</span>
          <PuDigitCells
            cells={DATE_CELLS}
            values={pad.values}
            targetKey={pad.targetKey}
            onSelect={pad.select}
          />
        </div>
        <div className="pu-field" role="group" aria-label={t.time}>
          <span className="pu-label">{t.time}</span>
          <PuDigitCells
            cells={TIME_CELLS}
            values={pad.values}
            targetKey={pad.targetKey}
            onSelect={pad.select}
          />
        </div>
      </div>
      {isDateInvalid ? <PuNote tone="bad">{t.pad.invalidDate}</PuNote> : null}
      {isTimeInvalid ? <PuNote tone="bad">{t.pad.invalidTime}</PuNote> : null}
    </PuDialog>
  );
};
