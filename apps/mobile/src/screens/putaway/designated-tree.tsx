import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import type { PendingLotLookup } from './direct';
import type { TerminalWarehouse } from './queries';

const d = messages.putaway.direct;

type Designated = NonNullable<PendingLotLookup['designated']>;

const PATH_SEPARATOR = ' › ';

interface TreeNode {
  key: string;
  code: string | null;
  name: string;
  leaf: boolean;
  note?: boolean;
  children: TreeNode[];
}

interface TreeRow {
  node: TreeNode;
  depth: number;
  rails: boolean[];
  isLast: boolean;
}

const treeOf = (
  designated: Designated,
  terminalWarehouse: TerminalWarehouse | null | undefined,
  codeOf: (warehouseId: number) => string | undefined,
): TreeNode[] => {
  if (designated.length === 0) {
    return terminalWarehouse === null || terminalWarehouse === undefined
      ? []
      : [
          {
            key: `w${String(terminalWarehouse.warehouseId)}`,
            code: codeOf(terminalWarehouse.warehouseId) ?? null,
            name: terminalWarehouse.warehouseName,
            leaf: false,
            children: [
              {
                key: `w${String(terminalWarehouse.warehouseId)}/none`,
                code: null,
                name: d.designatedAnywhere,
                leaf: true,
                note: true,
                children: [],
              },
            ],
          },
        ];
  }

  return designated.map((warehouse) => {
    const root: TreeNode = {
      key: `w${String(warehouse.warehouseId)}`,
      code: codeOf(warehouse.warehouseId) ?? null,
      name: warehouse.warehouseName,
      leaf: false,
      children: [],
    };

    for (const location of warehouse.locations) {
      const names = location.locationPath.split(PATH_SEPARATOR);
      const steps = names[0] === warehouse.warehouseName ? names.slice(1) : names;
      const leafName = steps.at(-1) ?? location.locationCode;
      let parent = root;

      for (const name of steps.slice(0, -1)) {
        const key = `${parent.key}/${name}`;
        let next = parent.children.find((child) => child.key === key && !child.leaf);
        if (next === undefined) {
          next = { key, code: null, name, leaf: false, children: [] };
          parent.children.push(next);
        }
        parent = next;
      }

      parent.children.push({
        key: `l${String(location.locationId)}`,
        code: location.locationCode,
        name: location.aliasName ?? (leafName === location.locationCode ? '' : leafName),
        leaf: true,
        children: [],
      });
    }

    return root;
  });
};

const flatten = (nodes: readonly TreeNode[], depth = 0, rails: boolean[] = []): TreeRow[] =>
  nodes.flatMap((node, index) => {
    const isLast = index === nodes.length - 1;

    return [
      { node, depth, rails, isLast },
      ...flatten(node.children, depth + 1, depth === 0 ? [] : [...rails, !isLast]),
    ];
  });

export const DesignatedTree = ({
  designated,
  terminalWarehouse,
  codeOf,
}: {
  designated: Designated;
  terminalWarehouse: TerminalWarehouse | null | undefined;
  codeOf: (warehouseId: number) => string | undefined;
}) => {
  const rows = flatten(treeOf(designated, terminalWarehouse, codeOf));

  return (
    <ul className="loc-tree" role="tree" aria-label={d.designatedLabel}>
      {rows.map(({ node, depth, rails, isLast }) => (
        <li
          key={node.key}
          role="treeitem"
          aria-level={depth + 1}
          aria-expanded={node.leaf ? undefined : true}
          className="loc-tree__row"
          data-depth={depth}
          data-leaf={node.leaf}
        >
          {rails.map((pass, level) => (
            <span
              key={level}
              className="loc-tree__rail"
              data-line={pass ? 'pass' : 'none'}
              aria-hidden="true"
            />
          ))}
          {depth > 0 ? (
            <span
              className="loc-tree__rail"
              data-line={isLast ? 'elbow' : 'tee'}
              aria-hidden="true"
            />
          ) : null}
          {node.leaf ? (
            <span className="loc-tree__spacer" data-branch={depth > 0} aria-hidden="true" />
          ) : (
            <span className="loc-tree__marker" aria-hidden="true">
              <Icon name="expand_more" size={18} />
            </span>
          )}
          <span className="loc-tree__label">
            {node.code === null ? null : (
              <FitName className="loc-tree__code" text={node.code} min={10} lines={1} whole />
            )}
            {node.name === '' ? null : (
              <span
                className={node.note === true ? 'loc-tree__name loc-tree__note' : 'loc-tree__name'}
              >
                {node.name}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
};
