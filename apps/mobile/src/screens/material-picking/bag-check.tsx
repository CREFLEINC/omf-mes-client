import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { locationNameOrCode } from '../../patterns/location-label';
import { lotTail } from '../../patterns/lot-short-no';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { formatPackQty } from '../../patterns/package-qty';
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
  fixing: boolean;
  chosen: ReadonlySet<string>;
  uomOf: (uomId: number) => string;
  onChoose: (key: string) => void;
}

export const BagCheck = ({ groups, scanned, fixing, chosen, uomOf, onChoose }: BagCheckProps) => {
  const section = useRef<HTMLElement>(null);
  const seen = useRef(scanned);

  useEffect(() => {
    const added = [...scanned].find((key) => !seen.current.has(key));
    seen.current = scanned;
    if (added === undefined) return;

    const chips = section.current?.querySelectorAll<HTMLElement>('[data-bag]') ?? [];
    [...chips]
      .find((chip) => chip.dataset.bag === added)
      ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [scanned]);

  const total = groups.reduce((sum, group) => sum + group.bags.length, 0);
  const done = groups.reduce(
    (sum, group) => sum + group.bags.filter((bag) => scanned.has(bag.key)).length,
    0,
  );

  const unitOf = useLotUnits(
    groups.flatMap((group) =>
      group.bags.map((bag) => ({
        lotNo: bag.lot.splitFromLot?.lotNo ?? bag.lot.lotNo,
        itemId: group.line.itemId,
      })),
    ),
  );

  return (
    <section ref={section} className="bag-check" aria-label={t.legend}>
      <p className="bag-check__head">
        <strong>{t.title}</strong>
        <span className="bag-check__progress">{t.progress(done, total)}</span>
      </p>
      {fixing ? <p className="bag-check__hint">{t.fixHint}</p> : null}
      {groups.map((group) => {
        const first = group.bags[0];
        const box = first?.lot.splitFromLot?.lotNo ?? first?.lot.lotNo ?? '';
        const boxUnit = unitOf({ lotNo: box, itemId: group.line.itemId });
        const groupDone = group.bags.filter((bag) => scanned.has(bag.key)).length;

        return (
          <div key={group.line.pickingLineId} className="bag-check__group">
            <p className="bag-check__group-head">
              <strong>
                {first === undefined
                  ? ''
                  : locationNameOrCode({
                      locationCode: first.lot.locationCode,
                      aliasName: first.lot.locationAliasName,
                    })}
              </strong>
              <span className="bag-check__box" data-full-lot={box}>
                {lotTail(box)}
              </span>
              <LotUnit unit={boxUnit} />
              <span
                className="bag-check__count"
                data-done={groupDone === group.bags.length ? 'true' : undefined}
              >
                {t.progress(groupDone, group.bags.length)}
              </span>
            </p>
            <p className="bag-check__item">
              <span>{group.line.itemCode ?? ''}</span>
              {group.line.lotRemainingQty === undefined ? null : (
                <span>
                  {t.leftIn(
                    messages.materialUnit.source[boxUnit ?? 'lot'],
                    `${formatPackQty(group.line.lotRemainingQty)} ${uomOf(group.line.uomId)}`,
                  )}
                </span>
              )}
            </p>
            <div className="bag-check__chips">
              {group.bags.map((bag) => {
                const isScanned = scanned.has(bag.key);
                const isChosen = chosen.has(bag.key);
                const tail = lotTail(bag.lot.lotNo);

                return (
                  <button
                    key={bag.key}
                    type="button"
                    className="bag-chip"
                    data-bag={bag.key}
                    data-state={isScanned ? 'scanned' : isChosen ? 'chosen' : 'waiting'}
                    data-full-lot={bag.lot.lotNo}
                    aria-label={t.chip(tail, isScanned)}
                    aria-pressed={fixing ? isChosen : undefined}
                    disabled={!fixing || isScanned}
                    onClick={() => {
                      onChoose(bag.key);
                    }}
                  >
                    {chipTextOf(bag.lot)}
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
