import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';

const t = messages.stockStatus;

export interface Figure {
  key: string;
  label: string;
  value: number | null;
  tone?: 'short' | 'main';
  text?: string;
}

export const StockFigures = ({
  figures,
  uom,
}: {
  figures: readonly Figure[];
  uom: string | null;
}) => (
  <dl className="material-stock-figures" aria-label={t.material.figures.label}>
    {figures.map((figure) => (
      <div key={figure.key} data-tone={figure.tone}>
        <dt>{figure.label}</dt>
        <dd>
          {figure.value === null ? (
            t.values.empty
          ) : figure.text !== undefined ? (
            figure.text
          ) : (
            <>
              {formatQty(figure.value)} {uom !== null && <span>{uom}</span>}
            </>
          )}
        </dd>
      </div>
    ))}
  </dl>
);
