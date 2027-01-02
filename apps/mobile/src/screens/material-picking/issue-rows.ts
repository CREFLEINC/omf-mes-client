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
  doneQty: number;
  totalQty: number;
}

const qtySumOf = (bags: readonly Bag[]): number =>
  Number(bags.reduce((sum, bag) => sum + bag.qty, 0).toFixed(6));

const orderOf = ({ done, mine, total }: IssueRow): number =>
  done === total ? 2 : mine > 0 ? 0 : 1;

export const issueRowsOf = (
  carts: readonly IssueCart[],
  looseBags: readonly Bag[],
  scanned: ReadonlySet<string>,
  scannedElsewhere: ReadonlySet<string>,
): IssueRow[] => {
  const items = new Map<string, { line: PickingLine; bags: Bag[] }>();

  for (const bag of looseBags) {
    const key = `item:${String(bag.line.itemId)}:${String(bag.line.uomId)}`;
    const found = items.get(key);
    if (found === undefined) items.set(key, { line: bag.line, bags: [bag] });
    else found.bags.push(bag);
  }

  const isDone = (key: string): boolean => scanned.has(key) || scannedElsewhere.has(key);

  const rowOf = (
    key: string,
    line: PickingLine,
    cart: IssueCart | null,
    keys: string[],
    doneQty: number,
    totalQty: number,
  ): IssueRow => ({
    key,
    line,
    cart,
    keys,
    done: keys.filter(isDone).length,
    mine: keys.filter((each) => scanned.has(each)).length,
    total: keys.length,
    doneQty,
    totalQty,
  });

  return [
    ...carts.map((cart) => {
      const key = cartKeyOf(cart.id);
      return rowOf(key, cart.line, cart, [key], isDone(key) ? cart.qty : 0, cart.qty);
    }),
    ...[...items].map(([key, { line, bags }]) =>
      rowOf(
        key,
        line,
        null,
        bags.map((bag) => bag.key),
        qtySumOf(bags.filter((bag) => isDone(bag.key))),
        qtySumOf(bags),
      ),
    ),
  ].sort((left, right) => orderOf(left) - orderOf(right));
};
