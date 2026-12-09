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

/**
 * 날짜 · 시각을 숫자 판으로 넣는 창(사용자 결정 2026-12-09) — 지난 시각을 맞추는 보정 경로다. 평소에는 [지금]이다.
 *
 * 날짜가 비어 있으면 오늘(공장 날짜)을 채워 두고 연다 — 지난 시각은 대개 오늘이라 시 · 분 네 자리만 누르면 된다.
 * 날짜만 또는 시각만 넣고 [확인]할 수 있다. 그때 「마저 입력해 주세요」는 종전처럼 화면이 말한다.
 * 없는 날(2월 31일) · 없는 시각(24시 · 60분)이면 [확인]이 꺼진다.
 */
export const TimePadDialog = ({
  title,
  initial,
  first,
  onCancel,
  onConfirm,
}: {
  title: string;
  initial: TimeFieldDraft;
  /** 처음 숫자가 들어갈 칸 — 날짜 칸을 눌러 열었으면 일, 시각 칸이면 시. */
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
  /* 다 채웠는데 읽히지 않으면 없는 날 · 없는 시각이다. 덜 채운 것은 말하지 않고 [확인]만 끈다. */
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
