import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { useItemLabels } from '../../patterns/masters';
import { plantShortDateTime } from '../../patterns/plant-time';
import type { UnfinishedTransfer } from './queries';
import type { StockTransfer } from './transfer';

const t = messages.stockTransfer;
const moreItems = messages.materialPicking.orders.moreItems;

interface MoveListProps {
  title: string;
  none: string;
  moves: readonly UnfinishedTransfer[];
  whereOf: (transfer: StockTransfer, at: string) => string;
  action: string;
  actionOf: (transferNo: string) => string;
  onChoose: (found: UnfinishedTransfer) => void;
}

export const MoveList = ({
  title,
  none,
  moves,
  whereOf,
  action,
  actionOf,
  onChoose,
}: MoveListProps) => {
  const items = useItemLabels(moves.flatMap((each) => each.lines.map((line) => line.itemId)));

  if (moves.length === 0) return <EmptyList text={none} />;

  return (
    <section className="transfer-tally" aria-label={title}>
      <h2 className="transfer-tally__title">
        {title} <span className="transfer-tally__total">{t.tally.total(moves.length)}</span>
      </h2>
      <ul className="list-box list-box--rows">
        {moves.map((found) => {
          const { transfer, lines } = found;
          const itemIds = [...new Set(lines.map((line) => line.itemId))];

          return (
            <li key={transfer.stockTransferId} className="stock-transfer__move">
              <div>
                <span>
                  {items.get(itemIds[0] ?? 0)?.itemCode ?? transfer.stockTransferNo}
                  {itemIds.length > 1 ? <small> {moreItems(itemIds.length - 1)}</small> : null}
                </span>
                <small>
                  {whereOf(
                    transfer,
                    plantShortDateTime(transfer.shippedAt ?? transfer.requestedAt),
                  )}
                </small>
              </div>
              <Button
                variant="outlined"
                size="md"
                aria-label={actionOf(transfer.stockTransferNo)}
                onClick={() => {
                  onChoose(found);
                }}
              >
                {action}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
