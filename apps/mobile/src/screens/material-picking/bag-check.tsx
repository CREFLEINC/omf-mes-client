import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { lotTail } from '../../patterns/lot-short-no';
import type { BagGroup, PickedLot } from './bags';

const t = messages.materialPicking.bags;

const chipTextOf = (lot: PickedLot): string => {
  const parent = lot.splitFromLot?.lotNo;
  return parent !== undefined && lot.lotNo.startsWith(`${parent}-`)
    ? lot.lotNo.slice(parent.length + 1)
    : lotTail(lot.lotNo);
};

interface BagCheckProps {
  groups: readonly BagGroup[];
  scanned: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  onChoose: (key: string) => void;
}

export const BagCheck = ({ groups, scanned, chosen, onChoose }: BagCheckProps) => {
  const section = useRef<HTMLElement>(null);
  const seen = useRef(scanned);
  const doneOf = (group: BagGroup): number =>
    group.bags.filter((bag) => scanned.has(bag.key)).length;

  useEffect(() => {
    const added = [...scanned].find((key) => !seen.current.has(key));
    seen.current = scanned;
    if (added === undefined) return;

    section.current
      ?.querySelector<HTMLElement>(`[data-bag="${added}"]`)
      ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 새로 스캔한 것이 있을 때만 움직인다
  }, [scanned]);

  const total = groups.reduce((sum, group) => sum + group.bags.length, 0);
  const done = groups.reduce((sum, group) => sum + doneOf(group), 0);

  const bar = (
    <span className="bag-check__bar" aria-hidden="true">
      <span style={{ width: `${String(total === 0 ? 0 : (done / total) * 100)}%` }} />
    </span>
  );

  return (
    <section ref={section} className="bag-check" aria-label={t.legend} data-fixing="true">
      <p className="bag-check__head">
        {bar}
        <span>{t.progress(done, total)}</span>
      </p>
      <p className="bag-check__head">
        <strong>{t.fixHint}</strong>
        <span className="bag-check__legend">{t.fixLegend}</span>
      </p>
      {groups.map((group) => {
        const first = group.bags[0];
        const box = first?.lot.splitFromLot?.lotNo ?? first?.lot.lotNo ?? '';

        return (
          <div key={group.line.pickingLineId} className="bag-check__group">
            <p className="bag-check__label">
              <strong>{group.line.itemName ?? ''}</strong>
              <span data-full-lot={box}>{lotTail(box)}</span>
            </p>
            <button
              type="button"
              className="bag-check__all"
              aria-label={t.fixAllOf(group.line.itemName ?? '', lotTail(box))}
              onClick={() => {
                const every = group.bags.every((bag) => chosen.has(bag.key));
                group.bags
                  .filter((bag) => chosen.has(bag.key) === every)
                  .forEach((bag) => {
                    onChoose(bag.key);
                  });
              }}
            >
              {t.fixAll}
            </button>
            <div className="bag-check__chips">
              {group.bags.map((bag) => {
                const isScanned = scanned.has(bag.key);
                const isChosen = chosen.has(bag.key);
                const text = chipTextOf(bag.lot);

                return (
                  <button
                    key={bag.key}
                    type="button"
                    className="bag-chip"
                    data-bag={bag.key}
                    data-state={isChosen ? 'chosen' : isScanned ? 'scanned' : 'waiting'}
                    data-full-lot={bag.lot.lotNo}
                    data-wide={text.length > 3 ? 'true' : undefined}
                    aria-label={t.chip(lotTail(bag.lot.lotNo), isScanned)}
                    aria-pressed={isChosen}
                    onClick={() => {
                      onChoose(bag.key);
                    }}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
};
