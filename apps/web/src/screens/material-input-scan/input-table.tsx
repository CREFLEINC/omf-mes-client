import type { MaterialUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

import { PopLotNo } from '../../patterns/pop-lot-no';
import { PuButton, PuChip, PuScrollList, puCx, type PuChipTone } from '../../patterns/pop-uniform';
import { ItemCell } from './item-cell';

const t = messages.materialInputScan;
const e = t.entered;

export interface InputEntry {
  key: string;
  lotId: number;
  lotNo: string;
  unit: MaterialUnit | null;
  itemCode: string;
  itemName: string;
  state: 'pending' | 'sent';
  qtyText: string | null;
  notes: readonly { text: string; tone: PuChipTone }[];
  cancelLabel: string | null;
}

export const InputTable = ({
  entries,
  selectedLotId,
  revealKey,
  onSelect,
  onCancel,
}: {
  entries: readonly InputEntry[];
  selectedLotId: number | null;
  revealKey: string | null;
  onSelect: (lotId: number) => void;
  onCancel: (entry: InputEntry) => void;
}) => {
  const pendingCount = entries.filter((entry) => entry.state === 'pending').length;

  const heading = (
    <div className="mi-part-head">
      <h2>{e.title}</h2>
      <span>{e.pendingCount(pendingCount)}</span>
      <span>{e.sentCount(entries.length - pendingCount)}</span>
    </div>
  );

  return (
    <section className="mi-entered" aria-label={e.title}>
      {entries.length === 0 ? (
        <>
          {heading}
          <p className="mi-none">{e.empty}</p>
        </>
      ) : (
        <PuScrollList label={e.title} className="table" heading={heading} revealKey={revealKey}>
          <table className="pu-table lg" aria-label={e.title}>
            <colgroup className="mi-entered-cols">
              <col />
              <col />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{e.state}</th>
                <th scope="col">{t.groups.itemLabel}</th>
                <th scope="col">{t.groups.lotsLabel}</th>
                <th scope="col">{e.qty}</th>
                <th scope="col">{t.scanned.undo}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const isPending = entry.state === 'pending';
                const isSelected = isPending && entry.lotId === selectedLotId;

                return (
                  <tr
                    key={entry.key}
                    data-scroll-row={entry.key}
                    data-lot-id={entry.lotId}
                    className={puCx(isPending && 'mi-pending', isSelected && 'mi-now')}
                    aria-current={isSelected || undefined}
                    onClick={
                      isPending && !isSelected
                        ? () => {
                            onSelect(entry.lotId);
                          }
                        : undefined
                    }
                  >
                    <td className="mid">
                      <PuChip tone={isPending ? 'warn' : 'ok'}>
                        {isPending ? e.pending : e.sent}
                      </PuChip>
                    </td>
                    <td>
                      <ItemCell code={entry.itemCode} name={entry.itemName}>
                        {entry.notes.length === 0
                          ? undefined
                          : entry.notes.map((note) => (
                              <PuChip key={note.text} tone={note.tone}>
                                {note.text}
                              </PuChip>
                            ))}
                      </ItemCell>
                    </td>
                    <td className="mi-lot">
                      <PopLotNo lotNo={entry.lotNo} unit={entry.unit} />
                    </td>
                    <td className="num mi-qty-cell">{entry.qtyText ?? '-'}</td>
                    <td className="mid">
                      {entry.cancelLabel !== null && (
                        <PuButton
                          className="mi-cancel"
                          aria-label={entry.cancelLabel}
                          onClick={(event) => {
                            event.stopPropagation();
                            onCancel(entry);
                          }}
                        >
                          {t.scanned.undo}
                        </PuButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </PuScrollList>
      )}
    </section>
  );
};
