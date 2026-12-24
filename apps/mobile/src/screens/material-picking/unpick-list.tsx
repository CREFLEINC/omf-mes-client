import { messages } from '@omf-mes/i18n';

import { formatPackQty } from '../../patterns/package-qty';
import type { Bag } from './bags';

const t = messages.materialPicking.unpick;

interface UnpickListProps {
  bags: readonly Bag[];
  chosen: ReadonlySet<string>;
  disabled: boolean;
  uomOf: (uomId: number) => string;
  onChoose: (key: string) => void;
}

export const UnpickList = ({ bags, chosen, disabled, uomOf, onChoose }: UnpickListProps) => (
  <section className="unpick-list" aria-label={t.legend}>
    <p className="unpick-list__hint">{t.hint}</p>
    <ul className="unpick-list__rows">
      {bags.map((bag) => (
        <li key={bag.key}>
          <button
            type="button"
            className="unpick-list__row"
            aria-pressed={chosen.has(bag.key)}
            disabled={disabled}
            onClick={() => {
              onChoose(bag.key);
            }}
          >
            <span className="unpick-list__item">{bag.line.itemCode ?? ''}</span>
            <strong className="unpick-list__qty">
              {`${formatPackQty(bag.qty)} ${uomOf(bag.line.uomId)}`}
            </strong>
            <span className="unpick-list__lot" data-full-lot={bag.lot.lotNo}>
              {bag.lot.lotNo}
            </span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);
