import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { locationNameOrCode } from '../../patterns/location-label';
import { LOCATION_PATH_SEPARATOR, useLocationLineages } from '../../patterns/locations';
import type { PendingLotLookup } from './direct';
import type { TerminalWarehouse } from './queries';
import '../../patterns/list-box.css';

const d = messages.putaway.direct;

type Designated = NonNullable<PendingLotLookup['designated']>;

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
  lineageOf: (locationId: number) => string[] | undefined,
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
      const names = location.locationPath.split(LOCATION_PATH_SEPARATOR);
      const steps = names[0] === warehouse.warehouseName ? names.slice(1) : names;
      const leafName = steps.at(-1) ?? location.locationCode;
      const lineage = lineageOf(location.locationId);
      const shownSteps = lineage?.length === steps.length ? lineage : steps;
      let parent = root;

      for (const [depth, name] of steps.slice(0, -1).entries()) {
        const key = `${parent.key}/${name}`;
        let next = parent.children.find((child) => child.key === key && !child.leaf);
        if (next === undefined) {
          next = {
            key,
            code: null,
            name: shownSteps[depth] ?? name,
            leaf: false,
            children: [],
          };
          parent.children.push(next);
        }
        parent = next;
      }

      parent.children.push({
        key: `l${String(location.locationId)}`,
        code: null,
        name: locationNameOrCode({ ...location, locationName: leafName }),
        leaf: true,
        children: [],
      });
    }

    return root;
  });
};

const foldableOf = (nodes: readonly TreeNode[]): string[] =>
  nodes.flatMap((node) => [
    ...(node.children.some((child) => child.leaf && child.note !== true) ? [node.key] : []),
    ...foldableOf(node.children),
  ]);

const flatten = (
  nodes: readonly TreeNode[],
  folded: ReadonlySet<string>,
  depth = 0,
  rails: boolean[] = [],
): TreeRow[] =>
  nodes.flatMap((node, index) => {
    const isLast = index === nodes.length - 1;

    return [
      { node, depth, rails, isLast },
      ...(folded.has(node.key)
        ? []
        : flatten(node.children, folded, depth + 1, depth === 0 ? [] : [...rails, !isLast])),
    ];
  });

export const DesignatedTree = ({
  designated,
  terminalWarehouse,
  codeOf,
  title,
}: {
  title: string;
  designated: Designated;
  terminalWarehouse: TerminalWarehouse | null | undefined;
  codeOf: (warehouseId: number) => string | undefined;
}) => {
  const lineageOf = useLocationLineages(
    designated.flatMap((warehouse) => warehouse.locations.map((location) => location.locationId)),
  );
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const tree = treeOf(designated, terminalWarehouse, codeOf, lineageOf);
  const rows = flatten(tree, folded);
  const branches = foldableOf(tree);
  const allFolded = branches.length > 0 && branches.every((key) => folded.has(key));
  const toggle = (key: string) => {
    setFolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  return (
    <>
      <div className="putaway-lots__head">
        <h3 className="putaway__candidates-title">{title}</h3>
        {branches.length === 0 ? null : (
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              setFolded(new Set(allFolded ? [] : branches));
            }}
          >
            {allFolded ? d.unfoldAll : d.foldAll}
          </Button>
        )}
      </div>
      <ul className="list-box loc-tree" role="tree" aria-label={d.designatedLabel}>
        {rows.map(({ node, depth, rails, isLast }) => (
          <li
            key={node.key}
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={node.leaf ? undefined : !folded.has(node.key)}
            tabIndex={node.leaf ? undefined : 0}
            onClick={
              node.leaf
                ? undefined
                : () => {
                    toggle(node.key);
                  }
            }
            onKeyDown={
              node.leaf
                ? undefined
                : (event) => {
                    if (event.key === 'Enter' || event.key === ' ') toggle(node.key);
                  }
            }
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
                <Icon name={folded.has(node.key) ? 'chevron_right' : 'expand_more'} size={18} />
              </span>
            )}
            <span className="loc-tree__label">
              {node.name === '' ? null : (
                <span
                  className={
                    node.note === true ? 'loc-tree__name loc-tree__note' : 'loc-tree__name'
                  }
                >
                  {node.name}
                </span>
              )}
              {node.code === null ? null : (
                <span className="loc-tree__code" title={node.code}>
                  {node.code}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
};
