import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { vibrateHold } from '../../patterns/scan-feedback';
import { useRangeSelect } from './use-range-select';
import { type Zone } from './zones';
import './zone-picker.css';

const t = messages.materialPicking.zones;

const namesOf = (zones: ReadonlySet<string>): string => [...zones].join(', ');

const sortedNames = (all: readonly Zone[], chosen: ReadonlySet<string>): Set<string> =>
  new Set([
    ...all.map((zone) => zone.name).filter((name) => chosen.has(name)),
    ...[...chosen].filter((name) => !all.some((zone) => zone.name === name)),
  ]);

interface ZoneDialogProps {
  zones: readonly Zone[];
  chosen: ReadonlySet<string>;
  others: ReadonlySet<string>;
  leftIn: (zones: ReadonlySet<string>) => number;
  onChoose: (zones: ReadonlySet<string>) => void;
  onClose: () => void;
}

const ZoneDialog = ({ zones, chosen, others, leftIn, onChoose, onClose }: ZoneDialogProps) => {
  const [draft, setDraft] = useState(chosen);
  const grid = useRef<HTMLDivElement>(null);
  useRangeSelect(grid, {
    names: zones.map((zone) => zone.name),
    chosen: draft,
    onChange: setDraft,
    onHold: vibrateHold,
  });
  const takenId = useId();
  const isTaken = ({ name, left }: Zone) => left > 0 && others.has(name);
  const toggle = (name: string) => {
    setDraft((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);

      return next;
    });
  };

  return (
    <ConfirmDialog
      open
      title={t.title}
      cancelLabel={t.cancel}
      proceedLabel={draft.size === 0 ? t.showAll : t.show}
      proceedNote={draft.size === 0 ? undefined : t.shown(draft.size, leftIn(draft))}
      onCancel={onClose}
      onProceed={() => {
        onChoose(sortedNames(zones, draft));
        onClose();
      }}
    >
      <div ref={grid} className="zone-picker__grid">
        <button
          type="button"
          className="zone-picker__zone zone-picker__zone--all"
          aria-pressed={draft.size === 0}
          onClick={() => {
            setDraft(new Set());
          }}
        >
          <strong>{t.all}</strong>
          <span>{leftIn(new Set())}</span>
        </button>
        {zones.map(({ name, left }) => (
          <button
            key={name}
            type="button"
            className="zone-picker__zone"
            data-zone={name}
            aria-pressed={draft.has(name)}
            data-done={left === 0}
            data-taken={isTaken({ name, left })}
            aria-describedby={isTaken({ name, left }) ? takenId : undefined}
            onClick={() => {
              toggle(name);
            }}
          >
            <strong>{name}</strong>
            {left === 0 ? <Icon name="check" size={16} label={t.done} /> : <span>{left}</span>}
          </button>
        ))}
      </div>
      {zones.some(isTaken) ? (
        <p id={takenId} className="zone-picker__taken">
          {t.taken}
        </p>
      ) : null}
    </ConfirmDialog>
  );
};

interface ZoneChoiceProps {
  zones: readonly Zone[];
  chosen: ReadonlySet<string>;
  others: ReadonlySet<string>;
  leftIn: (zones: ReadonlySet<string>) => number;
  onChoose: (zones: ReadonlySet<string>) => void;
}

export const ZonePicker = ({ zones, chosen, others, leftIn, onChoose }: ZoneChoiceProps) => {
  const [open, setOpen] = useState(false);
  const left = leftIn(chosen);

  return (
    <>
      <button
        type="button"
        className="zone-picker__open"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span>{t.label}</span>
        <strong>{chosen.size === 0 ? t.all : namesOf(chosen)}</strong>
        <span className="zone-picker__left">{left === 0 ? t.done : t.left(left)}</span>
        <Icon name="expand_more" size={20} />
      </button>
      {open ? (
        <ZoneDialog
          zones={zones}
          chosen={chosen}
          others={others}
          leftIn={leftIn}
          onChoose={onChoose}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
};

export const FinishedZones = ({
  zones,
  toHelp,
  chosen,
  others,
  leftIn,
  onChoose,
}: ZoneChoiceProps & { toHelp: readonly Zone[] }) => {
  const [open, setOpen] = useState(false);

  return (
    <section className="zone-picker__finished" aria-label={t.busiest}>
      <p role="status">
        <Icon name="check_circle" size={20} />
        {t.finished(namesOf(chosen))}
      </p>
      <p className="zone-picker__busiest">{t.busiest}</p>
      {toHelp.map((zone) => (
        <button
          key={zone.name}
          type="button"
          className="zone-picker__help"
          onClick={() => {
            onChoose(new Set([zone.name]));
          }}
        >
          <strong>{zone.name}</strong>
          <span>{t.left(zone.left)}</span>
          <Icon name="chevron_right" size={20} />
        </button>
      ))}
      <button
        type="button"
        className="zone-picker__other"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t.other}
      </button>
      {open ? (
        <ZoneDialog
          zones={zones}
          chosen={chosen}
          others={others}
          leftIn={leftIn}
          onChoose={onChoose}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </section>
  );
};
