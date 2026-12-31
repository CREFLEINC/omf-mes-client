import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { lotTail } from '../../patterns/lot-short-no';
import { formatPackQty } from '../../patterns/package-qty';
import type { BagGroup, PickedLot } from './bags';
import { cartKeyOf, type IssueCart } from './cart';

const t = messages.materialPicking.bags;
const cartText = messages.materialPicking.cart;

const chipTextOf = (lot: PickedLot): string => {
  const parent = lot.splitFromLot?.lotNo;
  return parent !== undefined && lot.lotNo.startsWith(`${parent}-`)
    ? lot.lotNo.slice(parent.length + 1)
    : lotTail(lot.lotNo);
};

interface BagCheckProps {
  title: string;
  groups: readonly BagGroup[];
  carts: readonly IssueCart[];
  uomOf: (uomId: number) => string;
  scanned: ReadonlySet<string>;
  fixing: boolean;
  chosen: ReadonlySet<string>;
  onChoose: (key: string) => void;
}

const itemsOf = (groups: readonly BagGroup[]): BagGroup[] => {
  const items = new Map<number, BagGroup>();
  for (const { line, bags } of groups) {
    const found = items.get(line.itemId);
    items.set(line.itemId, {
      line: found?.line ?? line,
      bags: [...(found?.bags ?? []), ...bags],
    });
  }
  return [...items.values()];
};

const cartItemsOf = (carts: readonly IssueCart[]): IssueCart[][] => [
  ...carts
    .reduce(
      (items, cart) => items.set(cart.line.itemId, [...(items.get(cart.line.itemId) ?? []), cart]),
      new Map<number, IssueCart[]>(),
    )
    .values(),
];

export const BagCheck = ({
  title,
  groups,
  carts,
  uomOf,
  scanned,
  fixing,
  chosen,
  onChoose,
}: BagCheckProps) => {
  const section = useRef<HTMLElement>(null);
  const seen = useRef(scanned);
  const doneOf = (group: BagGroup): number =>
    group.bags.filter((bag) => scanned.has(bag.key)).length;

  useEffect(() => {
    const added = [...scanned].find((key) => !seen.current.has(key));
    seen.current = scanned;
    if (added === undefined) return;

    const itemId = groups.find((group) => group.bags.some((bag) => bag.key === added))?.line.itemId;
    section.current
      ?.querySelector<HTMLElement>(
        fixing || itemId === undefined
          ? `[data-bag="${added}"]`
          : `[data-item="${String(itemId)}"]`,
      )
      ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 새로 스캔한 것이 있을 때만 움직인다
  }, [scanned]);

  const cartsDone = carts.filter((cart) => scanned.has(cartKeyOf(cart.id))).length;
  const total = groups.reduce((sum, group) => sum + group.bags.length, carts.length);
  const done = groups.reduce((sum, group) => sum + doneOf(group), cartsDone);

  const bar = (
    <span className="bag-check__bar" aria-hidden="true">
      <span style={{ width: `${String(total === 0 ? 0 : (done / total) * 100)}%` }} />
    </span>
  );

  if (!fixing) {
    return (
      <section ref={section} className="bag-check" aria-label={t.legend}>
        <p className="bag-check__head">
          <strong>{title}</strong>
          <span className="bag-check__progress">{t.progress(done, total)}</span>
        </p>
        {bar}
        {carts.length === 0 ? null : (
          <>
            <p className="bag-check__caption">
              {groups.length === 0 ? cartText.scan : cartText.scanWithBags}
            </p>
            {cartItemsOf(carts).map(([first, ...rest]) =>
              first === undefined ? null : (
                <div
                  key={first.line.itemId}
                  className="list-box cart-check"
                  role="group"
                  aria-label={first.line.itemCode ?? ''}
                >
                  <p className="cart-check__item">
                    <strong>{first.line.itemCode ?? ''}</strong>
                    <span>{first.line.itemName ?? ''}</span>
                  </p>
                  <ul>
                    {[first, ...rest].map((cart) => {
                      const key = cartKeyOf(cart.id);
                      const isDone = scanned.has(key);

                      return (
                        <li key={key} data-bag={key} data-done={isDone ? 'true' : undefined}>
                          <strong>{cartText.name(cart.number)}</strong>
                          <strong>
                            {formatPackQty(cart.qty)} <small>{uomOf(cart.line.uomId)}</small>
                          </strong>
                          {isDone ? (
                            <Icon name="check" size={20} aria-label={cartText.checked} />
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ),
            )}
          </>
        )}
        <ul className="list-box list-box--rows bag-check__items">
          {itemsOf(groups).map((item) => (
            <li
              key={item.line.itemId}
              data-item={item.line.itemId}
              data-done={doneOf(item) === item.bags.length ? 'true' : undefined}
            >
              <span>
                <strong>{item.line.itemCode ?? ''}</strong>
                <small>{item.line.itemName ?? ''}</small>
              </span>
              <strong>{t.progress(doneOf(item), item.bags.length)}</strong>
            </li>
          ))}
        </ul>
      </section>
    );
  }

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
