import { messages } from '@omf-mes/i18n';

import {
  PuButton,
  PuDialog,
  PuDigitCells,
  PuKeypad,
  PuNote,
  dateOfDigits,
  usePuDigitCells,
  type PuDigitCell,
} from '../../patterns/pop-uniform';
import { MAX_PERIOD_DAYS, periodProblemOf, type Period } from './period';

const t = messages.popWorkHistory;

type CellKey = 'fromYear' | 'fromMonth' | 'fromDay' | 'toYear' | 'toMonth' | 'toDay';

const FROM_CELLS: readonly PuDigitCell<CellKey>[] = [
  { key: 'fromYear', length: 4, label: `${t.period.from} ${t.period.part.year}` },
  { key: 'fromMonth', length: 2, label: `${t.period.from} ${t.period.part.month}`, before: '-' },
  {
    key: 'fromDay',
    length: 2,
    label: `${t.period.from} ${t.period.part.day}`,
    before: '-',
    last: true,
  },
];

const TO_CELLS: readonly PuDigitCell<CellKey>[] = [
  { key: 'toYear', length: 4, label: `${t.period.to} ${t.period.part.year}` },
  { key: 'toMonth', length: 2, label: `${t.period.to} ${t.period.part.month}`, before: '-' },
  {
    key: 'toDay',
    length: 2,
    label: `${t.period.to} ${t.period.part.day}`,
    before: '-',
    last: true,
  },
];

const CELLS = [...FROM_CELLS, ...TO_CELLS];

export const PeriodDialog = ({
  initial,
  onCancel,
  onConfirm,
}: {
  initial: Period;
  onCancel: () => void;
  onConfirm: (period: Period) => void;
}) => {
  const pad = usePuDigitCells<CellKey>(
    CELLS,
    {
      fromYear: initial.from.slice(0, 4),
      fromMonth: initial.from.slice(5, 7),
      fromDay: initial.from.slice(8, 10),
      toYear: initial.to.slice(0, 4),
      toMonth: initial.to.slice(5, 7),
      toDay: initial.to.slice(8, 10),
    },
    'fromDay',
  );
  const { fromYear, fromMonth, fromDay, toYear, toMonth, toDay } = pad.values;
  const draft: Period = {
    from: dateOfDigits(fromYear, fromMonth, fromDay),
    to: dateOfDigits(toYear, toMonth, toDay),
  };
  const problem = periodProblemOf(draft);

  return (
    <PuDialog
      title={t.period.dialogTitle}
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
            icon="search"
            disabled={problem !== null}
            onClick={() => {
              if (problem === null) onConfirm(draft);
            }}
          >
            {t.period.apply}
          </PuButton>
        </>
      }
    >
      <div className="pwh-period">
        {(
          [
            [t.period.from, FROM_CELLS],
            [t.period.to, TO_CELLS],
          ] as const
        ).map(([label, cells]) => (
          <div className="pu-field" key={label} role="group" aria-label={label}>
            <span className="pu-label">{label}</span>
            <PuDigitCells
              cells={cells}
              values={pad.values}
              targetKey={pad.targetKey}
              onSelect={pad.select}
            />
          </div>
        ))}
      </div>
      {problem === 'order' ? <PuNote tone="bad">{t.period.invalidOrder}</PuNote> : null}
      {problem === 'tooLong' ? (
        <PuNote tone="bad">{t.period.tooLong(MAX_PERIOD_DAYS)}</PuNote>
      ) : null}
    </PuDialog>
  );
};
