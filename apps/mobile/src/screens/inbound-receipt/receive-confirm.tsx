import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { QtyPanel } from '../../patterns/qty-panel';
import { TaskHeader, type TaskHeaderField } from '../../patterns/task-header';
import { qtyNumber, qtyText } from './lot-format';
import {
  countsBoxes,
  entryOf,
  initialModeOf,
  initialTextOf,
  labelBoxesOf,
  switchedTextOf,
  type EntryMode,
  type ReceiveCandidate,
  type ReceiveEntry,
  type ReceiveGap,
} from './receive-entry';

const t = messages.inboundReceipt.confirm;

const fieldIdOf = (mode: EntryMode): string => `receive-confirm-${mode.toLowerCase()}`;

export const gapText = (gap: ReceiveGap, uomCode: string): string =>
  gap.boxes === null
    ? qtyText(gap.qty, uomCode)
    : `${t.boxCount(qtyNumber(gap.boxes))} ${qtyText(gap.qty, uomCode)}`;

const fieldsOf = (candidate: ReceiveCandidate): TaskHeaderField[] => [
  ...(candidate.itemCode === null
    ? []
    : [{ label: t.item, value: candidate.itemCode, strong: true }]),
  ...(candidate.itemName === null
    ? []
    : [{ label: t.itemName, value: candidate.itemName, caption: true }]),
  { label: t.labelQty, value: qtyText(candidate.labelQty, candidate.uomCode) },
  ...(candidate.qtyPerBox === null
    ? []
    : [{ label: t.qtyPerBox, value: qtyText(candidate.qtyPerBox, candidate.uomCode) }]),
];

export interface ReceiveConfirmProps {
  candidate: ReceiveCandidate;
  busy: boolean;
  warning: string | null;
  onPadOpen: (open: boolean) => void;
  onRegister: (entry: ReceiveEntry) => void;
  onCancel: () => void;
}

export const ReceiveConfirm = ({
  candidate,
  busy,
  warning,
  onPadOpen,
  onRegister,
  onCancel,
}: ReceiveConfirmProps) => {
  const [mode, setMode] = useState<EntryMode>(() => initialModeOf(candidate));
  const [text, setText] = useState(() => initialTextOf(candidate, initialModeOf(candidate)));
  const [padOpen, setPadOpen] = useState(false);

  const entry = entryOf(candidate, mode, text);
  const labelBoxes = labelBoxesOf(candidate);
  const byBox = mode === 'BOX';
  const label = byBox ? t.boxes : t.qty;
  const total = byBox ? (labelBoxes ?? 0) : candidate.labelQty;
  const now = !entry.valid ? 0 : byBox ? (entry.boxCount ?? 0) : entry.receivedQty;

  const showPad = (open: boolean): void => {
    setPadOpen(open);
    onPadOpen(open);
  };

  const legend: [string, string][] = !entry.valid
    ? []
    : [
        byBox
          ? [t.legendQty, qtyText(entry.receivedQty, candidate.uomCode)]
          : entry.boxCount === null
            ? null
            : [t.legendBoxes, t.boxCount(qtyNumber(entry.boxCount))],
        entry.short === null ? null : [t.short, gapText(entry.short, candidate.uomCode)],
        entry.over === null ? null : [t.more, gapText(entry.over, candidate.uomCode)],
      ].flatMap((each) => (each === null ? [] : [each as [string, string]]));

  return (
    <>
      <section className="task-header-wrap" aria-label={t.label}>
        <TaskHeader fields={fieldsOf(candidate)} />
      </section>
      {warning === null ? null : <AlertBanner variant="warning" title={warning} />}
      <QtyPanel
        id={fieldIdOf(mode)}
        label={label}
        value={text}
        unit={byBox ? t.boxUnit : candidate.uomCode}
        of={`/ ${qtyNumber(total)}`}
        status={
          countsBoxes(candidate) ? (
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                setText(switchedTextOf(candidate, mode, text));
                setMode(byBox ? 'QTY' : 'BOX');
              }}
            >
              {byBox ? t.byQty : t.byBox}
            </Button>
          ) : undefined
        }
        meter={{ before: 0, now, total }}
        legend={
          legend.length === 0 ? undefined : (
            <>
              {legend.map(([name, value]) => (
                <span key={name}>
                  {name} <b>{value}</b>
                </span>
              ))}
            </>
          )
        }
        error={
          entry.valid || text.trim() === '' ? undefined : byBox ? t.invalidBoxes : t.invalidQty
        }
        onChange={setText}
        onFocus={() => {
          showPad(true);
        }}
      />
      <BottomActionBar
        primary={{
          label: t.register,
          disabled: !entry.valid,
          busy,
          onClick: () => {
            if (entry.valid) onRegister(entry);
          },
        }}
        secondary={{ label: t.cancel, disabled: busy, onClick: onCancel }}
      />
      {padOpen ? (
        <DockedNumberPad
          head={label}
          fieldId={fieldIdOf(mode)}
          value={text}
          onChange={setText}
          onClose={() => {
            showPad(false);
          }}
          allowDecimal={!byBox}
          replaceOnFirstKey
        />
      ) : null}
    </>
  );
};
