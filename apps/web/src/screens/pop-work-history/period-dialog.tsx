import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';
import { MAX_PERIOD_DAYS, periodProblemOf, type Period } from './period';

const t = messages.popWorkHistory;

/** 기간 선택 창 — 시작일 · 종료일을 달력 칸으로 고른다. 거꾸로 됐거나 3개월을 넘으면 [조회]가 꺼진다. */
export const PeriodDialog = ({
  initial,
  onCancel,
  onConfirm,
}: {
  initial: Period;
  onCancel: () => void;
  onConfirm: (period: Period) => void;
}) => {
  const [draft, setDraft] = useState<Period>(initial);
  const problem = periodProblemOf(draft);

  return (
    <PuDialog
      title={t.period.dialogTitle}
      onClose={onCancel}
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
        <label className="pu-field">
          <span className="pu-label">{t.period.from}</span>
          <input
            className="pu-input"
            type="date"
            value={draft.from}
            max={draft.to === '' ? undefined : draft.to}
            onChange={(event) => {
              setDraft({ ...draft, from: event.target.value });
            }}
          />
        </label>
        <label className="pu-field">
          <span className="pu-label">{t.period.to}</span>
          <input
            className="pu-input"
            type="date"
            value={draft.to}
            min={draft.from === '' ? undefined : draft.from}
            onChange={(event) => {
              setDraft({ ...draft, to: event.target.value });
            }}
          />
        </label>
      </div>
      {problem === 'order' ? <PuNote tone="bad">{t.period.invalidOrder}</PuNote> : null}
      {problem === 'tooLong' ? (
        <PuNote tone="bad">{t.period.tooLong(MAX_PERIOD_DAYS)}</PuNote>
      ) : null}
    </PuDialog>
  );
};
