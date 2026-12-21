import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import type { ItemBrief } from './batch-queries';
import {
  defaultsIssues,
  defaultsPatchOf,
  draftOf,
  lacksLotSize,
  lacksPackage,
  type DefaultsDraft,
  type DefaultsField,
  type DefaultsPatch,
  type UomIdOf,
} from './item-defaults';

const d = messages.stockDirectRegistration.batch.defaults;

export interface ItemDefaultsPanelProps {
  items: readonly ItemBrief[];
  uomIdOf: UomIdOf;
  uomCodeOf: (uomId: number) => string | null;
  failures: ReadonlyMap<number, string>;
  saving: boolean;
  onApply: (patches: DefaultsPatch[]) => void;
}

const cellClass = (error: boolean): string =>
  error ? 'sdr-batch-cell sdr-batch-cell-error' : 'sdr-batch-cell';

export const ItemDefaultsPanel = ({
  items,
  uomIdOf,
  uomCodeOf,
  failures,
  saving,
  onApply,
}: ItemDefaultsPanelProps) => {
  const [drafts, setDrafts] = useState<ReadonlyMap<number, DefaultsDraft>>(new Map());
  const draftFor = (item: ItemBrief): DefaultsDraft => drafts.get(item.itemId) ?? draftOf(item);
  const edit = (item: ItemBrief, field: DefaultsField, value: string): void =>
    setDrafts((current) =>
      new Map(current).set(item.itemId, { ...draftFor(item), [field]: value }),
    );

  const patches = items.flatMap((item) => {
    const patch = defaultsPatchOf(item, draftFor(item), uomIdOf);
    return patch === null ? [] : [patch];
  });
  const lotUomOf = (item: ItemBrief): string =>
    uomCodeOf(item.defaultLotStorageUomId ?? item.baseUomId) ?? '—';

  return (
    <div className="sdr-batch-defaults" role="region" aria-label={d.title(items.length)}>
      <div className="sdr-batch-defaults-head">
        <p className="sdr-batch-defaults-title">{d.title(items.length)}</p>
        <Button
          size="sm"
          variant="outlined"
          disabled={patches.length === 0 || saving}
          onClick={() => onApply(patches)}
        >
          {d.apply}
        </Button>
      </div>
      <div className="sdr-batch-defaults-scroll">
        <table className="sdr-batch-grid">
          <colgroup>
            <col style={{ width: '130px' }} />
            <col style={{ width: '170px' }} />
            <col style={{ width: '56px' }} />
            <col style={{ width: '104px' }} />
            <col style={{ width: '84px' }} />
            <col style={{ width: '96px' }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{d.columns.itemCode}</th>
              <th scope="col">{d.columns.itemName}</th>
              <th scope="col">{d.columns.uom}</th>
              <th scope="col">{d.columns.lotSize}</th>
              <th scope="col">{d.columns.packageUom}</th>
              <th scope="col">{d.columns.packageCount}</th>
              <th scope="col">{d.columns.message}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const draft = draftFor(item);
              const issues = defaultsIssues(item, draft, uomIdOf);
              const issue = Object.values(issues)[0];
              const message =
                failures.get(item.itemId) ?? (issue === undefined ? '' : d.issues[issue]);
              const inputCell = (field: DefaultsField, label: string, kind: 'number' | 'text') => (
                <td className={cellClass(issues[field] !== undefined)} data-kind={kind}>
                  <input
                    className="sdr-batch-input"
                    aria-label={d.cellLabel(item.itemCode, label)}
                    aria-invalid={issues[field] !== undefined || undefined}
                    inputMode={kind === 'number' ? 'decimal' : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    value={draft[field]}
                    onChange={(event) => edit(item, field, event.target.value)}
                  />
                </td>
              );
              return (
                <tr key={item.itemId}>
                  <td className="sdr-batch-ro">{item.itemCode}</td>
                  <td className="sdr-batch-ro">{item.itemName}</td>
                  <td className="sdr-batch-ro">{lotUomOf(item)}</td>
                  {lacksLotSize(item) ? (
                    inputCell('lotSize', d.columns.lotSize, 'number')
                  ) : (
                    <td className="sdr-batch-ro" data-align="end">
                      {formatQty(item.defaultLotSize ?? 0)}
                    </td>
                  )}
                  {lacksPackage(item) ? (
                    inputCell('packageUomCode', d.columns.packageUom, 'text')
                  ) : (
                    <td className="sdr-batch-ro">
                      {uomCodeOf(item.defaultPackageUomId ?? 0) ?? '—'}
                    </td>
                  )}
                  {lacksPackage(item) ? (
                    inputCell('packageCount', d.columns.packageCount, 'number')
                  ) : (
                    <td className="sdr-batch-ro" data-align="end">
                      {formatQty(item.defaultPackageCount ?? 0)}
                    </td>
                  )}
                  <td className="sdr-batch-ro sdr-batch-result-error">{message}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
