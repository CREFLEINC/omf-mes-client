import type { Bag } from './bags';
import { cartKeyOf, type IssueCart } from './cart';
import type { PickingLine } from './picking';

export interface IssueRow {
  key: string;
  line: PickingLine;
  cart: IssueCart | null;
  keys: string[];
  done: number;
  mine: number;
  total: number;
}

const orderOf = ({ done, mine, total }: IssueRow): number =>
  done === total ? 2 : mine > 0 ? 0 : 1;

export const issueRowsOf = (
  carts: readonly IssueCart[],
  looseBags: readonly Bag[],
  scanned: ReadonlySet<string>,
  scannedElsewhere: ReadonlySet<string>,
): IssueRow[] => {
  const items = new Map<number, { line: PickingLine; keys: string[] }>();

  for (const { key, line } of looseBags) {
    const found = items.get(line.itemId);
    if (found === undefined) items.set(line.itemId, { line, keys: [key] });
    else found.keys.push(key);
  }

  const rowOf = (
    key: string,
    line: PickingLine,
    cart: IssueCart | null,
    keys: string[],
  ): IssueRow => ({
    key,
    line,
    cart,
    keys,
    done: keys.filter((each) => scanned.has(each) || scannedElsewhere.has(each)).length,
    mine: keys.filter((each) => scanned.has(each)).length,
    total: keys.length,
  });

  return [
    ...carts.map((cart) => {
      const key = cartKeyOf(cart.id);
      return rowOf(key, cart.line, cart, [key]);
    }),
    ...[...items].map(([itemId, { line, keys }]) =>
      rowOf(`item:${String(itemId)}`, line, null, keys),
    ),
  ].sort((left, right) => orderOf(left) - orderOf(right));
};
